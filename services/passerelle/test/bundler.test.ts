import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { encodeAbiParameters, encodeErrorResult, encodeEventTopics, encodeFunctionData, type Hex, keccak256, pad, parseAbi, parseAbiParameters, type TransactionReceipt, zeroAddress } from "viem";
import { hashOperation } from "../../sponsoring/src/regles.ts";
import { Bundler } from "../src/bundler.ts";
import { Compteurs } from "../src/compteurs.ts";
import { Emetteur } from "../src/emetteur.ts";
import { donneesLot, preVerificationRequise } from "../src/gaz.ts";
import { ABI_EVENEMENTS_POINT_ENTREE, ERREURS, PLAFONDS_PAR_DEFAUT, versRpc } from "../src/operations.ts";
import { CLE_DEPENSE, relayer } from "../src/relayeur.ts";
import { MODULES_RECUPERATION_PAR_DEFAUT, FABRIQUE_SIGNATAIRES_021 } from "../src/relais.ts";
import { ChaineFactice, COMPTE, maintenantFixe, operationType, PAYMASTER, POINT_ENTREE, signataireJetable } from "./outils.ts";

let chaine: ChaineFactice;
let emetteur: Emetteur;
let journal: Record<string, unknown>[];
let bundler: Bundler;
const relais = signataireJetable();

beforeEach(() => {
  chaine = new ChaineFactice();
  emetteur = new Emetteur(chaine, relais);
  journal = [];
  bundler = new Bundler({
    chaine,
    emetteur,
    pointEntree: POINT_ENTREE,
    paymaster: PAYMASTER,
    plafonds: PLAFONDS_PAR_DEFAUT,
    compteurs: new Compteurs(),
    quotaParCompteParJour: 2,
    journal: (e) => journal.push(e as unknown as Record<string, unknown>),
    maintenant: maintenantFixe,
  });
});

const envoyer = (op = operationType(), pointEntree: string = POINT_ENTREE) => bundler.traiter("eth_sendUserOperation", [versRpc(op), pointEntree]);

describe("émetteur de l'adresse de relais", () => {
  it("signe par le « coffre » : la transaction est bien de l'adresse de relais", async () => {
    await emetteur.enSerie(() => emetteur.envoyer({ vers: POINT_ENTREE, donnees: "0x1234", gaz: 100_000n, prixMax: 40_000_000n }));
    assert.equal(chaine.diffusees[0]!.de, relais.adresse);
    assert.equal(chaine.diffusees[0]!.prixMax, 40_000_000n);
  });

  it("deux envois simultanés : nonces distincts et successifs, même si le nœud est en retard", async () => {
    const envoi = () => emetteur.enSerie(() => emetteur.envoyer({ vers: POINT_ENTREE, donnees: "0x", gaz: 21_000n, prixMax: 1n }));
    await Promise.all([envoi(), envoi(), envoi()]);
    assert.deepEqual(chaine.diffusees.map((d) => d.nonce), [7, 8, 9]);
  });

  it("une erreur de nonce remet le nonce local à zéro et retente une fois", async () => {
    chaine.refusDiffusion = "nonce too low";
    await emetteur.enSerie(() => emetteur.envoyer({ vers: POINT_ENTREE, donnees: "0x", gaz: 21_000n, prixMax: 1n }));
    assert.equal(chaine.diffusees.length, 1);
  });
});

describe("bundler : eth_sendUserOperation", () => {
  it("méthodes de base", async () => {
    assert.deepEqual(await bundler.traiter("eth_chainId", []), { ok: true, resultat: "0x66eee" });
    assert.deepEqual(await bundler.traiter("eth_supportedEntryPoints", []), { ok: true, resultat: [POINT_ENTREE] });
    const inconnue = await bundler.traiter("eth_estimateUserOperationGas", []);
    assert.ok(!inconnue.ok && inconnue.code === ERREURS.methode);
  });

  it("simule puis soumet handleOps([op], relais), une opération par lot, et rend le userOpHash", async () => {
    const op = operationType();
    const r = await envoyer(op);
    assert.deepEqual(r, { ok: true, resultat: hashOperation(op, op.paymasterAndData, POINT_ENTREE, 421614) });
    const d = chaine.diffusees[0]!;
    assert.equal(d.vers?.toLowerCase(), POINT_ENTREE.toLowerCase());
    assert.equal(d.donnees?.toLowerCase(), donneesLot(op, relais.adresse).toLowerCase());
    assert.equal(d.gaz, 250_000n, "estimation + 25 %");
    assert.equal(d.prixMax, 60_000_000n, "le maxFeePerGas de l'opération : jamais plus que le remboursement");
    assert.equal(journal.at(-1)!.decision, "soumise");
    assert.equal(journal.at(-1)!.mode, "sponsorisee");
  });

  it("idempotent : la même opération n'est pas soumise deux fois", async () => {
    await envoyer();
    await envoyer();
    assert.equal(chaine.diffusees.length, 1);
  });

  it("refuse un autre point d'entrée, un autre paymaster", async () => {
    const autre = await envoyer(operationType(), "0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789");
    assert.ok(!autre.ok && autre.code === ERREURS.parametres);
    const pm = await envoyer(operationType({ paymaster: COMPTE }));
    assert.ok(!pm.ok && pm.code === ERREURS.paymasterRefuse);
    assert.equal(chaine.diffusees.length, 0);
  });

  it("refuse un preVerificationGas qui ne couvre pas le lot (L1 comprise), en donnant le minimum", async () => {
    chaine.l1 = 100_000n;
    const op = operationType();
    const r = await envoyer(op);
    const requise = preVerificationRequise(donneesLot(op, relais.adresse), 100_000n);
    assert.ok(!r.ok && r.code === ERREURS.parametres && r.message.includes(`au moins ${requise}`));
  });

  it("refuse une opération que la simulation de handleOps rejette, avec le motif du point d'entrée", async () => {
    const abi = parseAbi(["error FailedOp(uint256 opIndex, string reason)"]);
    chaine.simulation = () => ({ ok: false, donnees: encodeErrorResult({ abi, errorName: "FailedOp", args: [0n, "AA33 reverted"] }), message: "revert" });
    const r = await envoyer();
    assert.ok(!r.ok && r.code === ERREURS.paymaster && /AA33/.test(r.message));
    assert.equal(chaine.diffusees.length, 0);
  });

  it("quota par compte", async () => {
    await envoyer(operationType({ prixMax: 60_000_000n }));
    await envoyer(operationType({ prixMax: 60_000_001n }));
    const r = await envoyer(operationType({ prixMax: 60_000_002n }));
    assert.ok(!r.ok && r.code === ERREURS.limite && r.http === 429);
  });
});

describe("bundler : eth_getUserOperationReceipt", () => {
  it("null avant l'inclusion, puis le reçu standard", async () => {
    const op = operationType();
    const r = await envoyer(op);
    assert.ok(r.ok);
    const userOpHash = r.resultat as Hex;
    assert.deepEqual(await bundler.traiter("eth_getUserOperationReceipt", [userOpHash]), { ok: true, resultat: null });
    const transaction = keccak256(chaine.diffusees[0]!.brute);
    const topics = encodeEventTopics({ abi: ABI_EVENEMENTS_POINT_ENTREE, eventName: "UserOperationEvent", args: { userOpHash, sender: COMPTE, paymaster: PAYMASTER } });
    const data = encodeAbiParameters(parseAbiParameters("uint256, bool, uint256, uint256"), [3n, true, 4_000_000_000_000n, 200_000n]);
    chaine.recus.set(transaction, {
      transactionHash: transaction,
      transactionIndex: 1,
      blockHash: pad("0x01", { size: 32 }),
      blockNumber: 100n,
      from: relais.adresse,
      to: POINT_ENTREE,
      cumulativeGasUsed: 190_000n,
      gasUsed: 190_000n,
      effectiveGasPrice: 20_000_000n,
      status: "success",
      logs: [{ address: POINT_ENTREE, topics: topics as [Hex, ...Hex[]], data, blockNumber: 100n, logIndex: 0, transactionIndex: 1, transactionHash: transaction, blockHash: pad("0x01", { size: 32 }), removed: false, blockTimestamp: 1_795_000_000n }],
    } as unknown as TransactionReceipt);
    const recu = await bundler.traiter("eth_getUserOperationReceipt", [userOpHash]);
    assert.ok(recu.ok);
    const v = recu.resultat as Record<string, unknown>;
    assert.equal(v.success, true);
    assert.equal(v.actualGasCost, "0x3a352944000");
    assert.equal((v.receipt as Record<string, unknown>).transactionHash, transaction);
    assert.equal((v.sender as string).toLowerCase(), COMPTE.toLowerCase());
    assert.doesNotThrow(() => JSON.stringify(v), "reçu sérialisable en JSON (aucun bigint)");
  });
});

describe("relais de la récupération", () => {
  const MODULE = MODULES_RECUPERATION_PAR_DEFAUT[2]!;
  const finaliser = encodeFunctionData({ abi: parseAbi(["function finalizeRecovery(address wallet)"]), functionName: "finalizeRecovery", args: [COMPTE] });
  let compteurs: Compteurs;
  const ctx = () => ({
    chaine,
    emetteur,
    compteurs,
    modules: MODULES_RECUPERATION_PAR_DEFAUT,
    quotaParCompteParJour: 2,
    gazMax: 1_000_000n,
    budgetJournalier: 10n ** 15n,
    journal: (e: object) => journal.push(e as Record<string, unknown>),
    maintenant: maintenantFixe,
    delaiRecu: 1,
  });
  const recuDe = (transaction: Hex, status: "success" | "reverted" = "success") =>
    ({ transactionHash: transaction, gasUsed: 100_000n, effectiveGasPrice: 20_000_000n, status, logs: [] }) as unknown as TransactionReceipt;

  beforeEach(() => {
    compteurs = new Compteurs();
    const diffuser = chaine.diffuser.bind(chaine);
    chaine.diffuser = async (brute: Hex) => {
      const h = await diffuser(brute);
      chaine.recus.set(h, recuDe(h));
      return h;
    };
  });

  it("relaie un appel de la liste, simulé, au prix de base × 2, et décompte la dépense", async () => {
    const r = await relayer({ vers: MODULE, donnees: finaliser }, ctx());
    assert.ok(r.ok && r.reponse.succes && r.reponse.cout === "2000000000000");
    assert.equal(chaine.diffusees[0]!.prixMax, 40_000_000n);
    assert.equal(chaine.diffusees[0]!.gaz, 240_000n, "estimation + 20 %");
    assert.equal(compteurs.total(CLE_DEPENSE, 86_400, maintenantFixe()), 2_000_000_000_000n);
    assert.equal(journal.at(-1)!.decision, "relayee");
  });

  it("refuse ce qui échouerait (simulation), un champ « valeur », un appel hors liste", async () => {
    chaine.simulation = () => ({ ok: false, message: "execution reverted: SM: no ongoing recovery" });
    const vouee = await relayer({ vers: MODULE, donnees: finaliser }, ctx());
    assert.ok(!vouee.ok && vouee.code === 422 && /no ongoing recovery/.test(vouee.erreur));
    const valeur = await relayer({ vers: MODULE, donnees: finaliser, valeur: "1" }, ctx());
    assert.ok(!valeur.ok && valeur.code === 400);
    const horsListe = await relayer({ vers: PAYMASTER, donnees: "0xd0e30db0" }, ctx());
    assert.ok(!horsListe.ok && horsListe.code === 422);
    assert.equal(chaine.diffusees.length, 0);
  });

  it("quota par compte, y compris pour le compte créé par une fabrique (lu en simulation)", async () => {
    const creer = encodeFunctionData({ abi: parseAbi(["function createSigner(uint256 x, uint256 y, uint176 verifiers)"]), functionName: "createSigner", args: [1n, 2n, 3n] });
    chaine.simulation = () => ({ ok: true, retour: pad(COMPTE) });
    assert.ok((await relayer({ vers: FABRIQUE_SIGNATAIRES_021, donnees: creer }, ctx())).ok);
    assert.equal(journal.at(-1)!.compte, COMPTE);
    assert.ok((await relayer({ vers: MODULE, donnees: finaliser }, ctx())).ok);
    const r = await relayer({ vers: MODULE, donnees: finaliser }, ctx());
    assert.ok(!r.ok && r.code === 429);
  });

  it("plafond de gaz et budget journalier", async () => {
    chaine.estimation = 900_000n;
    const gaz = await relayer({ vers: MODULE, donnees: finaliser }, ctx());
    assert.ok(!gaz.ok && /plafond/.test(gaz.erreur));
    chaine.estimation = 200_000n;
    compteurs.ajouter(CLE_DEPENSE, 10n ** 15n - 1n, maintenantFixe());
    const budget = await relayer({ vers: MODULE, donnees: finaliser }, ctx());
    assert.ok(!budget.ok && budget.code === 503);
    assert.equal(zeroAddress.length, 42);
  });
});

