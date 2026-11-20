/**
 * Scénario de bout en bout du jalon 1 → 2 sur Arbitrum Sepolia (décision 0014).
 *
 *   1. acteurs jetables : revendeur, vendeur et acquéreur (comptes Safe + passkeys simulées) ;
 *   2. l'éditeur autorise le revendeur et lui délivre un jeton d'API ;
 *   3. le revendeur obtient le HMAC de l'IMEI auprès du service (jeton d'API + rôle) ;
 *   4. il émet le jeton vers le compte du vendeur, pas encore déployé ;
 *   5. CU2 — l'acquéreur consulte l'IMEI : statut et concordance du jeton présenté ;
 *   6. le compte du vendeur est déployé ;
 *   7. CU1 — le vendeur prouve sa possession, l'acquéreur la vérifie (ERC-1271) ;
 *   8. CU2 — cession sponsorisée vers le compte de l'acquéreur ; l'ancienne preuve ne vaut plus ;
 *   9. CU3 — l'acquéreur déclare le vol (sa première opération déploie son compte) ;
 *      la consultation affiche « volé » ;
 *  10. révocation du revendeur : le service refuse son jeton d'API.
 *
 * Chaque étape lit l'état réel de la chaîne. Données fictives (art. 7 règle 7) ; clés
 * jetables en mémoire seulement ; l'adresse de l'éditeur signe par `cast` et son keystore.
 * Prérequis : service de consultation démarré (services/consultation, docker compose up).
 */
import { createHmac, randomInt } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import {
  concat,
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  encodeFunctionData,
  http,
  isAddressEqual,
  parseAbi,
  parseEther,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { arbitrumSepolia } from "viem/chains";
import { chiffreLuhn } from "../../services/consultation/src/imei.ts";
import { Administrateur } from "./administrateur.ts";
import { condensat, tirerDefi, verifier } from "./preuve.ts";
import {
  ABI_PAYMASTER,
  ABI_POINT_ENTREE,
  adresse,
  codeProxy,
  donneesDeploiement,
  ENTRY_POINT_V07,
  entetePaymaster,
  initCode,
  nouvellePasskey,
  operation,
  SAFE_PROXY_FACTORY_141,
  signerMessage,
  signerOperation,
  type Passkey,
} from "./safe-passkey.ts";
import { creerJetonApi, revoquerJetonApi, ServiceConsultation } from "./service.ts";

const CHAINE = arbitrumSepolia.id;
const RPC = process.env.ARBITRUM_SEPOLIA_RPC_URL ?? "https://sepolia-rollup.arbitrum.io/rpc";
const deploiements = JSON.parse(
  readFileSync(new URL(`../../contracts/deployments/${CHAINE}.json`, import.meta.url), "utf8"),
) as { registre: Address; paymaster: Address };
const REGISTRE = deploiements.registre;
const PAYMASTER = deploiements.paymaster;
const SERVICE = process.env.URL_SERVICE ?? "http://localhost:8080";
const VERIFICATEUR = "https://acquereur.phonetok.test";
const CID_FICTIF = "bafkreifictifattestationchiffreephase1";
const CLE_PUBLIQUE_FICTIVE: Hex = "0x04f1c71f";
/** Pepper de test public (ImeiFictif.sol), pour le seul contrôle de phase 1. */
const PEPPER_TEST = "pepper-de-test-phase-1-NE-PAS-UTILISER-EN-PRODUCTION";

/**
 * Limites de gaz des opérations, mesurées sur Arbitrum Sepolia (décision 0007) :
 * validation (déploiement compris), exécution, paymaster, pré-vérification.
 */
const GAZ = {
  validationDeploiement: 700_000n,
  validation: 300_000n,
  paymaster: 30_000n,
  statut: 60_000n,
  transfert: 100_000n,
  preVerification: 60_000n,
};

const ABI_REGISTRE = parseAbi([
  "function autoriserRevendeur(address revendeur, bytes clePublique)",
  "function revoquerRevendeur(address revendeur)",
  "function emettre(address destinataire, bytes32 hmacImei, string cid) returns (uint256)",
  "function modifierStatut(uint256 idJeton, uint8 nouveau)",
  "function transferFrom(address de, address vers, uint256 idJeton)",
  "function ownerOf(uint256 idJeton) view returns (address)",
  "function jetonParHmac(bytes32 hmacImei) view returns (uint256)",
]);

// --- Journal (format lu par contracts/script/mesurer_couts.py) et contrôles ---

interface TransactionJournal {
  hash: Hex;
  transactionType: "CALL";
  function: string | null;
  contractName: null;
  transaction: { to: Address; input: Hex };
}
const transactions: TransactionJournal[] = [];
const etapes: { numero: number; titre: string; controles: string[] }[] = [];

function consigner(hash: Hex, vers: Address, donnees: Hex, fonction: string | null): void {
  transactions.push({ hash, transactionType: "CALL", function: fonction, contractName: null, transaction: { to: vers, input: donnees } });
  console.log(`  · transaction ${hash}`);
}

function etape(titre: string): void {
  etapes.push({ numero: etapes.length + 1, titre, controles: [] });
  console.log(`\n${etapes.length}. ${titre}`);
}

function exiger(condition: unknown, controle: string): void {
  if (!condition) throw new Error(`ÉCHEC — ${controle}`);
  etapes.at(-1)?.controles.push(controle);
  console.log(`  ✓ ${controle}`);
}

/** Relit jusqu'à ce que la condition soit vraie : les nœuds publics peuvent avoir un bloc de retard. */
async function attendre<T>(lire: () => Promise<T>, accepter: (v: T) => boolean, essais = 20): Promise<T> {
  let valeur = await lire();
  for (let i = 1; i < essais && !accepter(valeur); i++) {
    await new Promise((r) => setTimeout(r, 1500));
    valeur = await lire();
  }
  return valeur;
}

function imeiFictif(): string {
  let corps = "00";
  for (let i = 0; i < 12; i++) corps += String(randomInt(10));
  return corps + chiffreLuhn(corps);
}

// --- Scénario ---

const client = createPublicClient({ chain: arbitrumSepolia, transport: http(RPC) });
const service = new ServiceConsultation(SERVICE);

etape("Préparation : réseau, service, éditeur, acteurs jetables");
exiger((await client.getChainId()) === 421614, "nœud sur Arbitrum Sepolia (jamais Arbitrum One)");
exiger(await service.sante(), `service de consultation joignable (${SERVICE})`);
const editeur = await Administrateur.ouvrir(RPC);
const signatairePaymaster = await client.readContract({ address: PAYMASTER, abi: ABI_PAYMASTER, functionName: "SIGNATAIRE" });
exiger(isAddressEqual(signatairePaymaster, editeur.adresse), "l'adresse de l'éditeur est le signataire du paymaster");

const revendeur = privateKeyToAccount(generatePrivateKey());
const passkeyVendeur = nouvellePasskey();
const passkeyAcquereur = nouvellePasskey();
const passkeyIntrus = nouvellePasskey();
const proxy = await codeProxy(client);
const compteVendeur = adresse(passkeyVendeur, 0n, proxy);
const compteAcquereur = adresse(passkeyAcquereur, 0n, proxy);
const imei = imeiFictif();
console.log(`  revendeur ${revendeur.address}\n  vendeur   ${compteVendeur} (Safe)\n  acquéreur ${compteAcquereur} (Safe)\n  IMEI fictif ${imei}`);

/** Nettoyage en cas d'échec : un revendeur jetable ne doit pas rester autorisé. */
const nettoyages: { libelle: string; action: () => Promise<unknown> }[] = [];
const resume: Record<string, string> = {};
let echec: string | null = null;
const depotAvant = await client.readContract({ address: PAYMASTER, abi: ABI_PAYMASTER, functionName: "solde" });

try {
etape("L'éditeur autorise le revendeur et lui délivre un jeton d'API");
const appro = await editeur.envoyer(revendeur.address, null, parseEther("0.00005"));
consigner(appro, revendeur.address, "0x", null);
const donneesAutorisation = encodeFunctionData({
  abi: ABI_REGISTRE,
  functionName: "autoriserRevendeur",
  args: [revendeur.address, CLE_PUBLIQUE_FICTIVE],
});
consigner(await editeur.envoyer(REGISTRE, donneesAutorisation), REGISTRE, donneesAutorisation, "autoriserRevendeur(address,bytes)");
nettoyages.push({
  libelle: "révocation du revendeur dans le registre",
  action: () =>
    editeur.envoyer(REGISTRE, encodeFunctionData({ abi: ABI_REGISTRE, functionName: "revoquerRevendeur", args: [revendeur.address] })),
});
const jetonApi = await creerJetonApi(revendeur.address, "scenario-bout-en-bout");
nettoyages.push({ libelle: "révocation du jeton d'API", action: () => revoquerJetonApi(revendeur.address) });
exiger(/^ptk_[A-Za-z0-9_-]{43}$/.test(jetonApi), "jeton d'API délivré (en mémoire seulement)");

etape("Le revendeur obtient le HMAC de l'IMEI auprès du service");
exiger((await service.hmac(undefined, imei)).code === 401, "sans jeton d'API : 401");
const reponseHmac = await attendre(() => service.hmac(jetonApi, imei), (r) => r.code === 200);
exiger(reponseHmac.code === 200 && reponseHmac.corps.hmac, "jeton d'API + rôle REVENDEUR lu sur la chaîne : HMAC obtenu");
const hmac = reponseHmac.corps.hmac as Hex;
resume.hmac = hmac;
const attendu = `0x${createHmac("sha256", PEPPER_TEST).update(imei, "ascii").digest("hex")}`;
exiger(hmac === attendu, "HMAC du coffre = HMAC du pepper de test public (contrôle de phase 1)");
const dejaEmis = await client.readContract({ address: REGISTRE, abi: ABI_REGISTRE, functionName: "jetonParHmac", args: [hmac] });
exiger(dejaEmis === 0n, "IMEI pas encore tokénisé");

etape("Émission du jeton vers le compte du vendeur, pas encore déployé");
const portefeuilleRevendeur = createWalletClient({ account: revendeur, chain: arbitrumSepolia, transport: http(RPC) });
const donneesEmission = encodeFunctionData({ abi: ABI_REGISTRE, functionName: "emettre", args: [compteVendeur, hmac, CID_FICTIF] });
const hashEmission = await portefeuilleRevendeur.sendTransaction({ to: REGISTRE, data: donneesEmission });
consigner(hashEmission, REGISTRE, donneesEmission, "emettre(address,bytes32,string)");
exiger((await client.waitForTransactionReceipt({ hash: hashEmission })).status === "success", "émission réussie");
const idJeton = await attendre(
  () => client.readContract({ address: REGISTRE, abi: ABI_REGISTRE, functionName: "jetonParHmac", args: [hmac] }),
  (id) => id > 0n,
);
exiger(idJeton > 0n, `jeton n° ${idJeton}`);
resume.idJeton = idJeton.toString();
exiger(!(await client.getCode({ address: compteVendeur })), "le compte du vendeur n'existe pas encore sur la chaîne");

etape("CU2 — l'acquéreur consulte l'IMEI et contrôle le jeton présenté");
const consultation = await attendre(() => service.statut(imei, idJeton), (r) => r.corps.statut === "actif");
exiger(consultation.corps.statut === "actif" && consultation.corps.concordant === true, "statut « actif », jeton présenté concordant");
const autreJeton = await service.statut(imei, idJeton + 1000n);
exiger(autreJeton.corps.concordant === false, "un autre identifiant ne concorde pas");
const sansJeton = await service.statut(imei);
exiger(JSON.stringify(sansJeton.corps) === '{"statut":"actif"}', "sans identifiant fourni, la réponse ne contient que le statut");

etape("Déploiement du compte du vendeur par la fabrique Safe");
const donneesFabrique = donneesDeploiement(passkeyVendeur, 0n);
consigner(
  await editeur.envoyer(SAFE_PROXY_FACTORY_141, donneesFabrique),
  SAFE_PROXY_FACTORY_141,
  donneesFabrique,
  "createProxyWithNonce(address,bytes,uint256)",
);
exiger(await attendre(() => client.getCode({ address: compteVendeur }), (c) => !!c), "compte du vendeur déployé à l'adresse prévue");

etape("CU1 — le vendeur prouve sa possession, l'acquéreur la vérifie");
const defi = await tirerDefi(client, REGISTRE, idJeton, VERIFICATEUR);
exiger(isAddressEqual(defi.detenteur, compteVendeur), "défi tiré pour le détenteur lu sur la chaîne");
const preuveVendeur = signerMessage(condensat(defi, REGISTRE, CHAINE), compteVendeur, CHAINE, passkeyVendeur);
exiger((await verifier(client, REGISTRE, defi, preuveVendeur)) === "valide", "preuve du vendeur valide (ERC-1271, viem)");
const preuveIntrus = signerMessage(condensat(defi, REGISTRE, CHAINE), compteVendeur, CHAINE, passkeyIntrus);
exiger((await verifier(client, REGISTRE, defi, preuveIntrus)) === "signature_invalide", "preuve d'une autre passkey refusée");

/** Construit, fait sponsoriser, signe avec la passkey et soumet une opération ; exige son succès. */
async function executer(p: Passkey, compte: Address, donnees: Hex, gazAppel: bigint): Promise<void> {
  const deploiement = !(await client.getCode({ address: compte }));
  const nonce = await client.readContract({ address: ENTRY_POINT_V07, abi: ABI_POINT_ENTREE, functionName: "getNonce", args: [compte, 0n] });
  const { baseFeePerGas } = await client.getBlock();
  const op = operation({
    compte,
    nonce,
    codeInit: deploiement ? initCode(p, 0n) : "0x",
    cible: REGISTRE,
    donnees,
    gazVerification: deploiement ? GAZ.validationDeploiement : GAZ.validation,
    gazAppel,
    gazPreVerification: GAZ.preVerification,
    prixMax: (baseFeePerGas ?? 0n) * 3n,
  });
  op.paymasterAndData = entetePaymaster(PAYMASTER, GAZ.paymaster, 0n);
  const aSigner = await client.readContract({ address: PAYMASTER, abi: ABI_PAYMASTER, functionName: "condensatASigner", args: [op, 0, 0] });
  op.paymasterAndData = concat([op.paymasterAndData, toHex(0, { size: 6 }), toHex(0, { size: 6 }), await editeur.signerCondensat(aSigner)]);
  op.signature = await signerOperation(client, op, p);

  const donneesLot = encodeFunctionData({ abi: ABI_POINT_ENTREE, functionName: "handleOps", args: [[op], editeur.adresse] });
  const hash = await editeur.envoyer(ENTRY_POINT_V07, donneesLot);
  consigner(hash, ENTRY_POINT_V07, donneesLot, null);
  const recu = await client.waitForTransactionReceipt({ hash });
  const evenement = recu.logs
    .filter((l) => isAddressEqual(l.address, ENTRY_POINT_V07))
    .map((l) => {
      try {
        return decodeEventLog({ abi: ABI_POINT_ENTREE, data: l.data, topics: l.topics });
      } catch {
        return null;
      }
    })
    .find((e) => e?.eventName === "UserOperationEvent");
  // Un échec de l'appel n'annule pas handleOps : il faut lire l'événement.
  exiger(evenement?.eventName === "UserOperationEvent" && evenement.args.success, `opération ERC-4337${deploiement ? " (avec déploiement du compte)" : ""} réussie, payée par le paymaster`);
}

etape("CU2 — cession sponsorisée du vendeur vers l'acquéreur");
await executer(
  passkeyVendeur,
  compteVendeur,
  encodeFunctionData({ abi: ABI_REGISTRE, functionName: "transferFrom", args: [compteVendeur, compteAcquereur, idJeton] }),
  GAZ.transfert,
);
const nouveauDetenteur = await attendre(
  () => client.readContract({ address: REGISTRE, abi: ABI_REGISTRE, functionName: "ownerOf", args: [idJeton] }),
  (d) => isAddressEqual(d, compteAcquereur),
);
exiger(isAddressEqual(nouveauDetenteur, compteAcquereur), "l'acquéreur détient le jeton");
exiger((await client.getBalance({ address: compteVendeur })) === 0n, "le vendeur n'a jamais détenu d'ETH");
exiger((await verifier(client, REGISTRE, defi, preuveVendeur)) === "autre_detenteur", "l'ancienne preuve du vendeur ne vaut plus");
const apresCession = await service.statut(imei, idJeton);
exiger(apresCession.corps.statut === "actif" && apresCession.corps.concordant === true, "consultation : toujours « actif », même jeton");

etape("CU3 — l'acquéreur déclare le vol, la consultation l'affiche");
exiger(!(await client.getCode({ address: compteAcquereur })), "le compte de l'acquéreur n'est pas encore déployé");
await executer(
  passkeyAcquereur,
  compteAcquereur,
  encodeFunctionData({ abi: ABI_REGISTRE, functionName: "modifierStatut", args: [idJeton, 1] }),
  GAZ.statut,
);
const apresVol = await attendre(() => service.statut(imei), (r) => r.corps.statut === "vole");
exiger(apresVol.corps.statut === "vole", "consultation par IMEI : « volé »");
const defiAcquereur = await tirerDefi(client, REGISTRE, idJeton, VERIFICATEUR);
const preuveAcquereur = signerMessage(condensat(defiAcquereur, REGISTRE, CHAINE), compteAcquereur, CHAINE, passkeyAcquereur);
exiger((await verifier(client, REGISTRE, defiAcquereur, preuveAcquereur)) === "jeton_vole", "preuve de l'acquéreur : signature valide, mais alerte « jeton volé »");
exiger((await client.getBalance({ address: compteAcquereur })) === 0n, "l'acquéreur n'a jamais détenu d'ETH");

etape("Révocation du revendeur : le service refuse son jeton d'API");
nettoyages.length = 0; // la révocation fait désormais partie du scénario
const donneesRevocation = encodeFunctionData({ abi: ABI_REGISTRE, functionName: "revoquerRevendeur", args: [revendeur.address] });
consigner(await editeur.envoyer(REGISTRE, donneesRevocation), REGISTRE, donneesRevocation, "revoquerRevendeur(address)");
const apresRevocation = await attendre(() => service.hmac(jetonApi, imei), (r) => r.code === 403);
exiger(apresRevocation.code === 403, "rôle retiré dans le registre : jeton d'API encore valide mais refusé (403)");
await revoquerJetonApi(revendeur.address);
exiger((await service.hmac(jetonApi, imei)).code === 401, "jeton d'API révoqué : 401");

} catch (e) {
  echec = (e as Error).message.split("\n")[0] ?? "erreur";
  console.error(`\n${echec}`);
  for (const n of nettoyages.reverse()) {
    try {
      await n.action();
      console.log(`  nettoyage : ${n.libelle}`);
    } catch {
      console.error(`  nettoyage impossible : ${n.libelle} — à faire à la main`);
    }
  }
}

const depotApres = await client.readContract({ address: PAYMASTER, abi: ABI_PAYMASTER, functionName: "solde" });
console.log(`\n${echec ? "Scénario ÉCHOUÉ" : "Scénario réussi"}. Dépense du paymaster : ${depotAvant - depotApres} wei.`);

const sortie = new URL(`../resultats/bout-en-bout-${CHAINE}.json`, import.meta.url);
mkdirSync(new URL(".", sortie), { recursive: true });
writeFileSync(
  sortie,
  `${JSON.stringify(
    {
      chainId: CHAINE,
      date: new Date().toISOString(),
      registre: REGISTRE,
      paymaster: PAYMASTER,
      revendeur: revendeur.address,
      compteVendeur,
      compteAcquereur,
      imeiFictif: imei,
      ...resume,
      reussi: echec === null,
      ...(echec ? { echec } : {}),
      depensePaymasterWei: (depotAvant - depotApres).toString(),
      etapes,
      transactions,
    },
    null,
    2,
  )}\n`,
);
console.log(`Journal : scenario/resultats/bout-en-bout-${CHAINE}.json`);
console.log(`Coût : python -I contracts/script/mesurer_couts.py scenario/resultats/bout-en-bout-${CHAINE}.json`);
if (echec) process.exit(1);
