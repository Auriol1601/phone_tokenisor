/**
 * Scénario de bout en bout du jalon 1 → 2 sur Arbitrum Sepolia (décision 0014).
 *
 *   1. acteurs jetables : revendeur, vendeur et acquéreur (comptes Safe + passkeys simulées),
 *      gardiens (un proche, un appareil de secours, le service de récupération de l'éditeur) ;
 *   2. l'éditeur autorise le revendeur et lui délivre un jeton d'API ;
 *   3. le revendeur obtient le HMAC de l'IMEI auprès du service (jeton d'API + rôle) ;
 *   4. il établit l'attestation d'achat (SD-JWT signé), la chiffre pour le vendeur et pour
 *      lui-même et la dépose sur IPFS (décision 0006) ;
 *   5. il émet le jeton, avec le CID de l'attestation, vers le compte du vendeur, pas encore déployé ;
 *   6. CU2 — l'acquéreur consulte l'IMEI : statut et concordance du jeton présenté ;
 *   7. le compte du vendeur est déployé, avec ses gardiens (décision 0015) ;
 *   8. le vendeur déchiffre son attestation ; un tiers ne le peut pas ;
 *   9. il sauvegarde la clé de son attestation auprès de ses gardiens (partage 2 sur 3) ;
 *  10. une demande de récupération frauduleuse, confirmée par deux gardiens trompés, est annulée
 *      par le vendeur pendant le délai de garde ;
 *  11. le vendeur perd son téléphone : un gardien seul est refusé ; deux gardiens lui rendent le
 *      contrôle du compte avec une nouvelle passkey, après le délai de garde ;
 *  12. il récupère la clé de son attestation auprès de deux gardiens ;
 *  13. CU1 — avec sa nouvelle passkey, le vendeur prouve sa possession et révèle les seuls
 *      champs demandés ; l'acquéreur vérifie la preuve (ERC-1271) et la présentation ;
 *  14. CU2 — cession sponsorisée vers le compte de l'acquéreur ; l'ancienne preuve ne vaut plus ;
 *  15. CU3 — l'acquéreur déclare le vol (sa première opération déploie son compte et inscrit
 *      ses gardiens) ; la consultation affiche « volé » ; sans le propriétaire, le revendeur
 *      transmet IMEI et numéro de série par divulgation sélective ;
 *  16. révocation du revendeur : le service refuse son jeton d'API ; l'attestation reste vérifiable.
 *
 * Chaque étape lit l'état réel de la chaîne. Données fictives (art. 7 règle 7) ; clés
 * jetables en mémoire seulement.
 * Gouvernance (décision 0005) : les revendeurs sont autorisés et révoqués par la Safe de
 * l'éditeur (2 signatures sur 3, keystores de test), dont l'adresse de testnet de l'éditeur
 * relaie les transactions (`cast` et son keystore) ; elle approvisionne aussi le revendeur
 * jetable. Le sponsoring est signé par le service de sponsoring, dont la clé secp256k1 est
 * dans un coffre (décision 0021).
 * Passerelle de l'éditeur (décision 0024) : dépôt signé des attestations sur IPFS et
 * lecture ; bundler (`handleOps`) et relais de la récupération, payés par l'adresse de
 * relais, clé en coffre, sans aucun rôle.
 * Prérequis : service de consultation, service de sponsoring, nœud IPFS et passerelle
 * démarrés (`docker compose up -d` dans services/…).
 */
import { createHmac, randomInt } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import {
  concat,
  createPublicClient,
  decodeFunctionResult,
  createWalletClient,
  decodeEventLog,
  encodeFunctionData,
  http,
  isAddressEqual,
  hexToBigInt,
  keccak256,
  parseAbi,
  parseEther,
  size,
  toHex,
  type Address,
  type Hex,
  zeroHash,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { arbitrumSepolia } from "viem/chains";
import {
  champsReveles,
  clePubliqueSignature,
  condensatPresentation,
  emettre,
  nouvelleCleSignature,
  presenter,
  type Champ,
} from "../../attestation/src/attestation.ts";
import { cidBrut } from "../../attestation/src/cid.ts";
import {
  chiffrer,
  clePubliqueChiffrement,
  dechiffrer,
  nouvelleCleChiffrement,
  type CleChiffrement,
} from "../../attestation/src/enveloppe.ts";
import { attestationFictive } from "../../attestation/src/fictif.ts";
import { NoeudIpfs, PasserelleEditeur } from "../../attestation/src/ipfs.ts";
import {
  cleDepuisGraine,
  clePubliqueBase64,
  nouvelleGraine,
  partager,
  reconstituer,
  remettrePart,
} from "../../attestation/src/sauvegarde.ts";
import { verifierPresentationJeton } from "../../attestation/src/verification.ts";
import { chiffreLuhn } from "../../services/consultation/src/imei.ts";
import { ABI_NODE_INTERFACE, estimerPreVerification, NODE_INTERFACE } from "../../services/passerelle/src/gaz.ts";
import { Administrateur } from "./administrateur.ts";
import { MultisigEditeur } from "./multisig.ts";
import { ClientPasserelle } from "./passerelle.ts";
import { condensat, tirerDefi, verifier } from "./preuve.ts";
import {
  ABI_MODULE_RECUPERATION,
  ABI_SAFE,
  condensatRecuperation,
  condensatRemise,
  condensatTransaction,
  donneesConfirmer,
  donneesCreerSignataire,
  donneesFinaliser,
  donneesTransactionRelayee,
  DONNEES_ANNULER,
  FABRIQUE_SIGNATAIRES_021,
  MODULE_RECUPERATION_3_MINUTES,
  remiseAutorisee,
  signataire,
  type Confirmation,
  type DemandeDeRemise,
} from "./recuperation.ts";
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
  signatureContrat,
  signatureWebAuthn,
  signerMessage,
  signerOperation,
  SAFE_L2_141,
  WEBAUTHN_SHARED_SIGNER_021,
  type Passkey,
  type Recuperation,
} from "./safe-passkey.ts";
import { creerJetonApi, revoquerJetonApi, ServiceConsultation } from "./service.ts";
import { ServiceSponsoring } from "./sponsoring.ts";

const CHAINE = arbitrumSepolia.id;
const RPC = process.env.ARBITRUM_SEPOLIA_RPC_URL ?? "https://sepolia-rollup.arbitrum.io/rpc";
const deploiements = JSON.parse(
  readFileSync(new URL(`../../contracts/deployments/${CHAINE}.json`, import.meta.url), "utf8"),
) as {
  registre: Address;
  paymaster: Address;
  paymasterPrecedent?: Address;
  multisig?: Address;
  timelock?: Address;
  deployeur?: Address;
  relais?: Address;
  signataires?: Address[];
};
const REGISTRE = deploiements.registre;
const PAYMASTER = deploiements.paymaster;
const SERVICE = process.env.URL_SERVICE ?? "http://localhost:8080";
const SPONSORING = process.env.URL_SPONSORING ?? "http://localhost:8090";
const PASSERELLE = process.env.URL_PASSERELLE ?? "http://localhost:8070";
const VERIFICATEUR = "https://acquereur.phonetok.test";
/** Champs que l'acquéreur demande (CU2), puis ceux que le revendeur transmet aux forces de l'ordre (CU3). */
const CHAMPS_ACQUEREUR: Champ[] = ["modele", "date_vente", "facture"];
const CHAMPS_ENQUETE: Champ[] = ["imei", "numero_serie", "facture"];
/** Pepper de test public (ImeiFictif.sol), pour le seul contrôle de phase 1. */
const PEPPER_TEST = "pepper-de-test-phase-1-NE-PAS-UTILISER-EN-PRODUCTION";
/** Module de récupération (décision 0015) : variante à 3 minutes, réservée aux essais. */
const MODULE = MODULE_RECUPERATION_3_MINUTES;
const SEUIL_GARDIENS = 2;

/**
 * Limites de gaz des opérations, mesurées sur Arbitrum Sepolia (décision 0007) :
 * validation (déploiement compris), exécution, paymaster, pré-vérification.
 */
const GAZ = {
  // Déploiement avec inscription des gardiens (décision 0015).
  validationDeploiement: 900_000n,
  validation: 300_000n,
  paymaster: 30_000n,
  statut: 60_000n,
  transfert: 100_000n,
  /** Demandes refusées par le sponsoring seulement (jamais soumises) ; sinon, estimé (0024). */
  preVerification: 60_000n,
};
/** Longueur de `paymasterAndData` signé : en-tête (52) ‖ validAfter (6) ‖ validUntil (6) ‖ signature (65). */
const LONGUEUR_PAYMASTER_SIGNE = 129;

const ABI_REGISTRE = parseAbi([
  "function autoriserRevendeur(address revendeur, bytes clePublique)",
  "function revoquerRevendeur(address revendeur)",
  "function emettre(address destinataire, bytes32 hmacImei, string cid) returns (uint256)",
  "function modifierStatut(uint256 idJeton, uint8 nouveau)",
  "function transferFrom(address de, address vers, uint256 idJeton)",
  "function ownerOf(uint256 idJeton) view returns (address)",
  "function jetonParHmac(bytes32 hmacImei) view returns (uint256)",
  "function cleRevendeur(address revendeur) view returns (bytes)",
  "function tokenURI(uint256 idJeton) view returns (string)",
  "function hasRole(bytes32 role, address compte) view returns (bool)",
]);
/** Rôles du registre (décision 0005). */
const ROLE_ADMINISTRATEUR = zeroHash;
const ROLE_METTEUR_A_JOUR = keccak256(toHex("METTEUR_A_JOUR"));
const ROLE_GESTIONNAIRE = keccak256(toHex("GESTIONNAIRE_REVENDEURS"));
const ROLE_REVENDEUR = keccak256(toHex("REVENDEUR"));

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
/** Dépôt et lecture des attestations : par la passerelle (0024). */
const ipfs = new PasserelleEditeur(PASSERELLE);
/** Nœud de l'éditeur : contrôle de l'épinglage par l'exploitant seulement (API RPC jamais exposée). */
const noeud = new NoeudIpfs();
const passerelle = new ClientPasserelle(PASSERELLE);
/** Dépense de l'adresse de relais pour chaque handleOps, et remboursement du point d'entrée. */
const bilanRelais: { hash: Hex; depense: bigint; remboursement: bigint }[] = [];

etape("Préparation : réseau, service, IPFS, éditeur, acteurs jetables");
exiger((await client.getChainId()) === 421614, "nœud sur Arbitrum Sepolia (jamais Arbitrum One)");
exiger(await service.sante(), `service de consultation joignable (${SERVICE})`);
exiger(await noeud.sante(), `nœud IPFS de l'éditeur joignable par l'exploitant (${noeud.api})`);
const editeur = await Administrateur.ouvrir(RPC);
const sponsoring = new ServiceSponsoring(SPONSORING);
const santeSponsoring = await sponsoring.sante();
exiger(santeSponsoring?.ok === true && isAddressEqual(santeSponsoring.paymaster, PAYMASTER), `service de sponsoring joignable (${SPONSORING}), pour le paymaster consigné`);
const signatairePaymaster = await client.readContract({ address: PAYMASTER, abi: ABI_PAYMASTER, functionName: "SIGNATAIRE" });
exiger(isAddressEqual(signatairePaymaster, santeSponsoring!.signataire), "la clé du coffre du service est le signataire immuable du paymaster (décision 0021)");
exiger(!isAddressEqual(signatairePaymaster, editeur.adresse), "la clé de sponsoring n'est pas l'adresse de testnet de l'éditeur");
const santePasserelle = await passerelle.sante();
exiger(
  santePasserelle?.ok === true && isAddressEqual(santePasserelle.paymaster, PAYMASTER) && isAddressEqual(santePasserelle.registre, REGISTRE),
  `passerelle de l'éditeur joignable (${PASSERELLE}), pour ce paymaster et ce registre, nœud IPFS joint`,
);
const RELAIS = santePasserelle!.relais;
exiger(deploiements.relais && isAddressEqual(RELAIS, deploiements.relais), `adresse de relais de la passerelle consignée (${RELAIS}), clé en coffre`);
exiger(
  ![signatairePaymaster, editeur.adresse, deploiements.deployeur, deploiements.multisig, ...(deploiements.signataires ?? [])].some((a) => a && isAddressEqual(a, RELAIS)),
  "adresse de relais distincte : ni clé de sponsoring, ni adresse de déploiement, ni Safe, ni signataire",
);
const soldeRelaisAvant = await client.getBalance({ address: RELAIS });
exiger(soldeRelaisAvant > 0n, `adresse de relais approvisionnée par la Safe : ${soldeRelaisAvant} wei`);
const { multisig: adresseMultisig, timelock: TIMELOCK } = deploiements;
exiger(adresseMultisig && TIMELOCK, "gouvernance du registre consignée : Safe de l'éditeur et timelock (décision 0005)");
const multisig = await MultisigEditeur.ouvrir(client, RPC, adresseMultisig!, editeur);
const aLeRole = (role: Hex, compte: Address) =>
  client.readContract({ address: REGISTRE, abi: ABI_REGISTRE, functionName: "hasRole", args: [role, compte] });
const rolesEditeur = await Promise.all([ROLE_ADMINISTRATEUR, ROLE_METTEUR_A_JOUR, ROLE_GESTIONNAIRE].map((r) => aLeRole(r, editeur.adresse)));
exiger(!rolesEditeur.some(Boolean), "l'adresse de testnet de l'éditeur n'a aucun rôle dans le registre");
const rolesRelais = await Promise.all([ROLE_ADMINISTRATEUR, ROLE_METTEUR_A_JOUR, ROLE_GESTIONNAIRE, ROLE_REVENDEUR].map((r) => aLeRole(r, RELAIS)));
exiger(!rolesRelais.some(Boolean), "l'adresse de relais n'a aucun rôle dans le registre (art. 7 règle 4)");
exiger(
  (await aLeRole(ROLE_ADMINISTRATEUR, TIMELOCK!)) && (await aLeRole(ROLE_METTEUR_A_JOUR, TIMELOCK!)) && (await aLeRole(ROLE_GESTIONNAIRE, multisig.adresse)),
  `administration et mises à jour par le timelock, revendeurs gérés par la Safe (${multisig.seuil} signatures)`,
);

exiger(
  (await client.readContract({ address: MODULE, abi: ABI_MODULE_RECUPERATION, functionName: "VERSION" })) === "0.2.0",
  "module de récupération de Candide v0.2.0 présent (variante de test : délai de garde de 3 minutes)",
);
const revendeur = privateKeyToAccount(generatePrivateKey());
const passkeyVendeur = nouvellePasskey();
const passkeyAcquereur = nouvellePasskey();
const passkeyIntrus = nouvellePasskey();
const proxy = await codeProxy(client);
// Gardiens du vendeur (décision 0015) : le compte Safe d'un proche (sa passkey), un appareil de
// secours (signataire WebAuthn) et le service de récupération de l'éditeur (clé ECDSA, jetable ici).
const passkeyProche = nouvellePasskey();
const compteProche = adresse(passkeyProche, 0n, proxy);
const secours = await signataire(client, nouvellePasskey());
const serviceRecuperation = privateKeyToAccount(generatePrivateKey());
const recuperationVendeur: Recuperation = {
  module: MODULE,
  gardiens: [compteProche, secours, serviceRecuperation.address],
  seuil: SEUIL_GARDIENS,
};
// Ceux de l'acquéreur : d'autres proche et appareil, le même service.
const recuperationAcquereur: Recuperation = {
  module: MODULE,
  gardiens: [adresse(nouvellePasskey(), 0n, proxy), await signataire(client, nouvellePasskey()), serviceRecuperation.address],
  seuil: SEUIL_GARDIENS,
};
const compteVendeur = adresse(passkeyVendeur, 0n, proxy, recuperationVendeur);
const compteAcquereur = adresse(passkeyAcquereur, 0n, proxy, recuperationAcquereur);
const imei = imeiFictif();
// Clés de l'attestation (décisions 0006 et 0017) : signature ES256 du revendeur, chiffrement MLKEM768-X25519 du
// revendeur et du vendeur ; clés privées non extractibles, en mémoire seulement. La clé du
// vendeur dérive d'une graine, sauvegardée auprès de ses gardiens (décision 0015).
const cleSignatureRevendeur = await nouvelleCleSignature();
const clePubliqueRevendeur = await clePubliqueSignature(cleSignatureRevendeur);
const cleChiffrementRevendeur = await nouvelleCleChiffrement();
const graineVendeur = nouvelleGraine();
const cleChiffrementVendeur: CleChiffrement = await cleDepuisGraine(graineVendeur);
const cleChiffrementIntrus = await nouvelleCleChiffrement();
const cleChiffrementProche = await nouvelleCleChiffrement();
const cleChiffrementSecours = await nouvelleCleChiffrement();
const cleChiffrementService = await nouvelleCleChiffrement();
console.log(
  `  revendeur ${revendeur.address}\n  vendeur   ${compteVendeur} (Safe)\n  acquéreur ${compteAcquereur} (Safe)\n` +
    `  gardiens du vendeur : proche ${compteProche}, secours ${secours}, service ${serviceRecuperation.address}\n  IMEI fictif ${imei}`,
);

/**
 * Relais par la passerelle (0024) : l'adresse de relais soumet la transaction et paie le gaz,
 * sans remboursement ; n'importe qui pourrait le faire.
 */
async function relayer(vers: Address, donnees: Hex, fonction: string): Promise<void> {
  const r = await passerelle.relayer(vers, donnees);
  if (!r.ok) throw new Error(`relais refusé par la passerelle (${r.code}) : ${r.erreur}`);
  if (!r.succes) throw new Error(`transaction relayée échouée : ${r.transaction}`);
  consigner(r.transaction, vers, donnees, fonction);
}

/** Simulation sur le nœud (rien n'est écrit) : renvoie le motif du refus, vide si l'appel passe. */
async function refus(vers: Address, donnees: Hex): Promise<string> {
  try {
    await client.call({ account: editeur.adresse, to: vers, data: donnees });
    return "";
  } catch (e) {
    return (e as Error).message;
  }
}

function lireDemande(compte: Address) {
  return client.readContract({ address: MODULE, abi: ABI_MODULE_RECUPERATION, functionName: "getRecoveryRequest", args: [compte] });
}

function lireProprietaires(compte: Address) {
  return client.readContract({ address: compte, abi: ABI_SAFE, functionName: "getOwners" });
}

async function confirmationProche(h: Hex): Promise<Confirmation> {
  return { signer: compteProche, signature: signerMessage(h, compteProche, CHAINE, passkeyProche) };
}

async function confirmationService(h: Hex): Promise<Confirmation> {
  return { signer: serviceRecuperation.address, signature: await serviceRecuperation.sign({ hash: h }) };
}

/** Attend que la chaîne ait dépassé l'instant `t` (horodatage des blocs). */
async function attendreInstant(t: bigint): Promise<void> {
  for (;;) {
    const { timestamp } = await client.getBlock();
    if (timestamp >= t) return;
    const reste = Number(t - timestamp);
    console.log(`  … délai de garde : encore ${reste} s`);
    await new Promise((r) => setTimeout(r, Math.min(reste, 30) * 1000 + 1000));
  }
}

/** Nettoyage en cas d'échec : un revendeur jetable ne doit pas rester autorisé. */
const nettoyages: { libelle: string; action: () => Promise<unknown> }[] = [];
const resume: Record<string, string> = {};
let echec: string | null = null;
/** Vecteur public (données fictives, aucune clé) : présentation vérifiable par un tiers. */
let vecteur: Record<string, unknown> | null = null;
const depotAvant = await client.readContract({ address: PAYMASTER, abi: ABI_PAYMASTER, functionName: "solde" });

try {
etape("L'éditeur autorise le revendeur par sa Safe (2 sur 3) et lui délivre un jeton d'API");
const appro = await editeur.envoyer(revendeur.address, null, parseEther("0.00005"));
consigner(appro, revendeur.address, "0x", null);
const donneesAutorisation = encodeFunctionData({
  abi: ABI_REGISTRE,
  functionName: "autoriserRevendeur",
  args: [revendeur.address, clePubliqueRevendeur],
});
exiger((await refus(REGISTRE, donneesAutorisation)) !== "", "l'adresse de l'éditeur seule ne peut pas autoriser un revendeur");
exiger(
  (await refus(multisig.adresse, await multisig.preparer(REGISTRE, donneesAutorisation, multisig.unSignataire))) !== "",
  "une seule signature de la Safe ne suffit pas",
);
const autorisation = await multisig.executer(REGISTRE, donneesAutorisation);
consigner(autorisation.hash, multisig.adresse, autorisation.donnees, "execTransaction→autoriserRevendeur(address,bytes)");
const cleInscrite = await attendre(
  () => client.readContract({ address: REGISTRE, abi: ABI_REGISTRE, functionName: "cleRevendeur", args: [revendeur.address] }),
  (c) => c === clePubliqueRevendeur,
);
exiger(cleInscrite === clePubliqueRevendeur, "clé publique ES256 du revendeur (P-256, 65 octets) inscrite avec son rôle, par la Safe (sans délai)");
nettoyages.push({
  libelle: "révocation du revendeur dans le registre",
  action: () =>
    multisig.executer(REGISTRE, encodeFunctionData({ abi: ABI_REGISTRE, functionName: "revoquerRevendeur", args: [revendeur.address] })),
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

etape("Le revendeur établit l'attestation, la chiffre et la dépose sur IPFS");
const attestation = attestationFictive(imei);
const sdJwt = await emettre(attestation, { chaine: CHAINE, adresse: revendeur.address, cle: cleSignatureRevendeur });
exiger(sdJwt.split("~").length === 10, "attestation SD-JWT signée ES256 : 8 champs divulgables séparément");
const enveloppe = await chiffrer(sdJwt, [
  await clePubliqueChiffrement(cleChiffrementVendeur),
  await clePubliqueChiffrement(cleChiffrementRevendeur),
]);
const texteEnveloppe = new TextDecoder().decode(enveloppe);
exiger(
  [imei, attestation.acheteur.nom, attestation.numero_serie, attestation.facture.numero].every((s) => !texteEnveloppe.includes(s)),
  `chiffrée pour le vendeur et le revendeur, KEM hybride post-quantique HPKE-9-KE (${enveloppe.length} octets, un bloc IPFS) : ni IMEI, ni nom, ni numéro en clair`,
);
const identiteRevendeur = { chaine: CHAINE, registre: REGISTRE, adresse: revendeur.address, cle: cleSignatureRevendeur.privateKey };
const sansSignature = await ipfs.envoyer(enveloppe, {});
exiger(!sansSignature.ok && sansSignature.code === 401, "passerelle : dépôt non signé refusé (401)");
const parIntrus = await ipfs.deposer(enveloppe, { ...identiteRevendeur, adresse: privateKeyToAccount(generatePrivateKey()).address });
exiger(!parIntrus.ok && parIntrus.code === 403, "passerelle : dépôt signé par une adresse sans clé inscrite dans le registre refusé (403)");
const tropLong = await ipfs.deposer(new Uint8Array(40_000).fill(0x7b), identiteRevendeur);
exiger(!tropLong.ok && tropLong.code === 413, "passerelle : dépôt de plus de 32 Kio refusé (413)");
const depot = await ipfs.deposer(enveloppe, identiteRevendeur);
if (!depot.ok) throw new Error(`dépôt refusé par la passerelle (${depot.code}) : ${depot.erreur}`);
const cid = depot.cid;
exiger(cid === cidBrut(enveloppe), `déposée par la passerelle, signée ES256 par la clé inscrite du revendeur ; CID recalculé localement : ${cid}`);
exiger(await noeud.epingle(cid), "épinglée par le nœud de l'éditeur, dont l'API RPC n'est pas exposée");
resume.cid = cid;

etape("Émission du jeton, avec le CID de l'attestation, vers le compte du vendeur, pas encore déployé");
const portefeuilleRevendeur = createWalletClient({ account: revendeur, chain: arbitrumSepolia, transport: http(RPC) });
const donneesEmission = encodeFunctionData({ abi: ABI_REGISTRE, functionName: "emettre", args: [compteVendeur, hmac, cid] });
const hashEmission = await portefeuilleRevendeur.sendTransaction({ to: REGISTRE, data: donneesEmission });
consigner(hashEmission, REGISTRE, donneesEmission, "emettre(address,bytes32,string)");
const recuEmission = await client.waitForTransactionReceipt({ hash: hashEmission });
exiger(recuEmission.status === "success", "émission réussie");
const blocEmission = recuEmission.blockNumber;
const idJeton = await attendre(
  () => client.readContract({ address: REGISTRE, abi: ABI_REGISTRE, functionName: "jetonParHmac", args: [hmac] }),
  (id) => id > 0n,
);
exiger(idJeton > 0n, `jeton n° ${idJeton}`);
resume.idJeton = idJeton.toString();
resume.blocEmission = blocEmission.toString();
const uri = await client.readContract({ address: REGISTRE, abi: ABI_REGISTRE, functionName: "tokenURI", args: [idJeton] });
exiger(uri === `ipfs://${cid}`, "le jeton pointe vers l'attestation chiffrée (tokenURI = ipfs://CID)");
exiger(!(await client.getCode({ address: compteVendeur })), "le compte du vendeur n'existe pas encore sur la chaîne");

etape("CU2 — l'acquéreur consulte l'IMEI et contrôle le jeton présenté");
const consultation = await attendre(() => service.statut(imei, idJeton), (r) => r.corps.statut === "actif");
exiger(consultation.corps.statut === "actif" && consultation.corps.concordant === true, "statut « actif », jeton présenté concordant");
const autreJeton = await service.statut(imei, idJeton + 1000n);
exiger(autreJeton.corps.concordant === false, "un autre identifiant ne concorde pas");
const sansJeton = await service.statut(imei);
exiger(JSON.stringify(sansJeton.corps) === '{"statut":"actif"}', "sans identifiant fourni, la réponse ne contient que le statut");

etape("Déploiement du compte du vendeur par la fabrique Safe, avec ses gardiens");
const donneesFabrique = donneesDeploiement(passkeyVendeur, 0n, recuperationVendeur);
await relayer(SAFE_PROXY_FACTORY_141, donneesFabrique, "createProxyWithNonce(address,bytes,uint256)");
exiger(await attendre(() => client.getCode({ address: compteVendeur }), (c) => !!c), "compte du vendeur déployé à l'adresse prévue, par le relais de la passerelle");
const gardiensInscrits = await attendre(
  () => client.readContract({ address: MODULE, abi: ABI_MODULE_RECUPERATION, functionName: "getGuardians", args: [compteVendeur] }),
  (g) => g.length === 3,
);
const seuilInscrit = await client.readContract({ address: MODULE, abi: ABI_MODULE_RECUPERATION, functionName: "threshold", args: [compteVendeur] });
exiger(
  (await client.readContract({ address: compteVendeur, abi: ABI_SAFE, functionName: "isModuleEnabled", args: [MODULE] })) &&
    recuperationVendeur.gardiens.every((g) => gardiensInscrits.some((i) => isAddressEqual(i, g))) &&
    seuilInscrit === 2n,
  "module de récupération activé ; gardiens inscrits : proche, appareil de secours, service de l'éditeur ; seuil 2",
);
const proprietairesInitiaux = await lireProprietaires(compteVendeur);
exiger(
  proprietairesInitiaux.length === 1 && isAddressEqual(proprietairesInitiaux[0]!, WEBAUTHN_SHARED_SIGNER_021),
  "seul propriétaire : la passkey du vendeur (signataire partagé WebAuthn)",
);

etape("Le vendeur lit son attestation sur IPFS et la déchiffre ; un tiers ne le peut pas");
const lue = await ipfs.lire(cid);
exiger(lue.length === enveloppe.length, "lue par la passerelle de l'éditeur, contrôlée contre le CID inscrit dans le jeton");
const sdJwtVendeur = await dechiffrer(lue, cleChiffrementVendeur);
exiger(sdJwtVendeur === sdJwt, "le vendeur (propriétaire) déchiffre l'attestation complète");
exiger((await dechiffrer(lue, cleChiffrementRevendeur)) === sdJwt, "le revendeur émetteur déchiffre sa copie");
let refusTiers = false;
try {
  await dechiffrer(lue, cleChiffrementIntrus);
} catch {
  refusTiers = true;
}
exiger(refusTiers, "un tiers (autre clé MLKEM768-X25519) ne déchiffre pas");

etape("Le vendeur sauvegarde la clé de son attestation auprès de ses gardiens");
const compteCaip = `eip155:${CHAINE}:${compteVendeur}`;
const parts = await partager({
  graine: graineVendeur,
  compte: compteCaip,
  gardiens: [
    await clePubliqueChiffrement(cleChiffrementProche),
    await clePubliqueChiffrement(cleChiffrementSecours),
    await clePubliqueChiffrement(cleChiffrementService),
  ],
  seuil: SEUIL_GARDIENS,
});
const texteParts = JSON.stringify(parts);
exiger(
  parts.length === 3 && parts.every((p) => p.seuil === 2 && p.compte === compteCaip) &&
    !texteParts.includes(Buffer.from(graineVendeur).toString("base64url")),
  "graine de la clé MLKEM768-X25519 partagée en 3 parts (seuil 2), chacune scellée pour son gardien, rien en clair",
);
graineVendeur.fill(0);
exiger(
  parts[0]!.clePublique === (await clePubliqueBase64(cleChiffrementVendeur)),
  "chaque part porte la clé publique attendue, pour contrôler la reconstitution",
);

etape("Demande de récupération frauduleuse : le vendeur l'annule pendant le délai de garde");
{
  const horsListe = await passerelle.relayer(REGISTRE, encodeFunctionData({ abi: ABI_REGISTRE, functionName: "transferFrom", args: [compteVendeur, compteVendeur, 1n] }));
  exiger(!horsListe.ok && horsListe.code === 422, "passerelle : appel au registre refusé, seul le relais de la récupération est ouvert (422)");
  const vouee = await passerelle.relayer(MODULE, donneesFinaliser(compteVendeur));
  exiger(!vouee.ok && vouee.code === 422 && /no ongoing recovery/.test(vouee.erreur), "passerelle : transaction vouée à l'échec refusée après simulation, rien n'est payé");
}
// Le proche n'a encore jamais utilisé son compte : le relais le déploie (fabrique, sans permission).
const donneesProche = donneesDeploiement(passkeyProche, 0n);
await relayer(SAFE_PROXY_FACTORY_141, donneesProche, "createProxyWithNonce(address,bytes,uint256)");
exiger(await attendre(() => client.getCode({ address: compteProche }), (c) => !!c), "compte du proche (gardien) déployé par le relais");
const imposteur = await signataire(client, nouvellePasskey());
const nonceFraude = await client.readContract({ address: MODULE, abi: ABI_MODULE_RECUPERATION, functionName: "nonce", args: [compteVendeur] });
const hFraude = condensatRecuperation({ module: MODULE, chaine: CHAINE, compte: compteVendeur, nouveaux: [imposteur], nonce: nonceFraude });
exiger(
  hFraude ===
    (await client.readContract({
      address: MODULE,
      abi: ABI_MODULE_RECUPERATION,
      functionName: "getRecoveryHash",
      args: [compteVendeur, [imposteur], 1n, nonceFraude],
    })),
  "condensat EIP-712 signé par les gardiens, calculé hors chaîne = celui du module",
);
const confirmationsFraude = [await confirmationProche(hFraude), await confirmationService(hFraude)];
await relayer(
  MODULE,
  donneesConfirmer(compteVendeur, [imposteur], nonceFraude, confirmationsFraude, true),
  "multiConfirmRecovery(address,address[],uint256,uint256,(address,bytes)[],bool)",
);
const demandeFraude = await attendre(() => lireDemande(compteVendeur), (d) => d.executableAt > 0n);
exiger(
  demandeFraude.executableAt > 0n && isAddressEqual(demandeFraude.newOwners[0]!, imposteur),
  `deux gardiens trompés (proche, service) : récupération vers l'imposteur lancée, finalisable à ${new Date(Number(demandeFraude.executableAt) * 1000).toISOString()}`,
);
// Alerté (événement RecoveryExecuted), le vendeur annule avec sa passkey : transaction Safe
// signée par lui, relayée par l'éditeur (le paymaster ne sponsorise que le registre).
const hAnnulation = await condensatTransaction(client, compteVendeur, MODULE, DONNEES_ANNULER);
await relayer(
  compteVendeur,
  donneesTransactionRelayee(MODULE, DONNEES_ANNULER, signatureContrat(signatureWebAuthn(hAnnulation, passkeyVendeur))),
  "execTransaction(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,bytes)",
);
const apresAnnulation = await attendre(() => lireDemande(compteVendeur), (d) => d.executableAt === 0n);
exiger(apresAnnulation.executableAt === 0n, "demande annulée par le vendeur (transaction Safe signée par sa passkey, relayée)");
exiger((await refus(MODULE, donneesFinaliser(compteVendeur))).includes("SM: no ongoing recovery"), "plus rien à finaliser (simulation)");
exiger(
  (await refus(MODULE, donneesConfirmer(compteVendeur, [imposteur], nonceFraude, confirmationsFraude, true))).includes("SM: invalid nonce"),
  "les confirmations recueillies ne se rejouent pas (nonce invalidé, simulation)",
);
const proprietairesApresFraude = await lireProprietaires(compteVendeur);
exiger(
  proprietairesApresFraude.length === 1 && isAddressEqual(proprietairesApresFraude[0]!, WEBAUTHN_SHARED_SIGNER_021),
  "le vendeur reste seul propriétaire de son compte",
);

etape("Le vendeur perd son téléphone : deux gardiens lui rendent le contrôle de son compte");
// La passkey et la clé de chiffrement du vendeur disparaissent avec le téléphone. Sur le nouveau, une
// nouvelle passkey ; son signataire WebAuthn propre deviendra propriétaire du compte.
const passkeyRecuperee = nouvellePasskey();
const signataireRecupere = await signataire(client, passkeyRecuperee);
const nonceRecuperation = await client.readContract({ address: MODULE, abi: ABI_MODULE_RECUPERATION, functionName: "nonce", args: [compteVendeur] });
const hRecuperation = condensatRecuperation({
  module: MODULE,
  chaine: CHAINE,
  compte: compteVendeur,
  nouveaux: [signataireRecupere],
  nonce: nonceRecuperation,
});
const parService = await confirmationService(hRecuperation);
exiger(
  (await refus(MODULE, donneesConfirmer(compteVendeur, [signataireRecupere], nonceRecuperation, [parService], true))).includes(
    "SM: confirmed signatures less than threshold",
  ),
  "un seul gardien, le service de l'éditeur, ne peut rien (simulation)",
);
await relayer(
  MODULE,
  donneesConfirmer(compteVendeur, [signataireRecupere], nonceRecuperation, [await confirmationProche(hRecuperation), parService], true),
  "multiConfirmRecovery(address,address[],uint256,uint256,(address,bytes)[],bool)",
);
const demande = await attendre(() => lireDemande(compteVendeur), (d) => d.executableAt > 0n);
exiger(
  demande.guardiansApprovalCount === 2n && isAddressEqual(demande.newOwners[0]!, signataireRecupere),
  "le proche et le service de l'éditeur confirment : délai de garde lancé",
);
exiger(
  (await refus(MODULE, donneesFinaliser(compteVendeur))).includes("SM: recovery period still pending"),
  "finalisation refusée avant la fin du délai de garde (simulation)",
);
// Le nouvel appareil demande les parts de sa clé : sa clé temporaire, signée par le compte.
const cleTemporaire = await nouvelleCleChiffrement();
const clePubliqueTemporaire = await clePubliqueChiffrement(cleTemporaire);
const demandeRemise: DemandeDeRemise = {
  compte: compteVendeur,
  cle: toHex(clePubliqueTemporaire),
  echeance: BigInt(Math.floor(Date.now() / 1000) + 1800),
};
const signatureRemise = signerMessage(condensatRemise(demandeRemise, REGISTRE, CHAINE), compteVendeur, CHAINE, passkeyRecuperee, signataireRecupere);
exiger(
  !(await remiseAutorisee(client, REGISTRE, demandeRemise, signatureRemise)),
  "avant la finalisation, les gardiens refusent de remettre leur part (la nouvelle passkey n'est pas propriétaire)",
);
await attendreInstant(demande.executableAt);
await relayer(MODULE, donneesFinaliser(compteVendeur), "finalizeRecovery(address)");
await relayer(FABRIQUE_SIGNATAIRES_021, donneesCreerSignataire(passkeyRecuperee), "createSigner(uint256,uint256,uint176)");
const proprietairesRecuperes = await attendre(
  () => lireProprietaires(compteVendeur),
  (p) => p.length === 1 && isAddressEqual(p[0]!, signataireRecupere),
);
exiger(
  proprietairesRecuperes.length === 1 && isAddressEqual(proprietairesRecuperes[0]!, signataireRecupere),
  "après le délai de garde, la nouvelle passkey est seule propriétaire du compte",
);
exiger(await attendre(() => client.getCode({ address: signataireRecupere }), (c) => !!c), "signataire WebAuthn de la nouvelle passkey déployé par le relais");
resume.signataireRecupere = signataireRecupere;
exiger((await client.getBalance({ address: compteVendeur })) === 0n, "le vendeur n'a jamais détenu d'ETH : le relais a tout payé");

etape("Le vendeur récupère la clé de son attestation auprès de deux gardiens");
exiger(
  await attendre(() => remiseAutorisee(client, REGISTRE, demandeRemise, signatureRemise), (ok) => ok),
  "la clé temporaire du nouvel appareil est signée par le compte (ERC-1271) : les gardiens remettent leur part",
);
const remiseProche = await remettrePart(parts[0]!, cleChiffrementProche, clePubliqueTemporaire);
const remiseService = await remettrePart(parts[2]!, cleChiffrementService, clePubliqueTemporaire);
const attenduCle = { compte: compteCaip, clePublique: parts[0]!.clePublique };
let refusPartSeule = false;
try {
  await reconstituer([remiseService], cleTemporaire, attenduCle);
} catch {
  refusPartSeule = true;
}
exiger(refusPartSeule, "la part du service de l'éditeur, seule, ne reconstitue rien");
const cleRecuperee = await reconstituer([remiseProche, remiseService], cleTemporaire, attenduCle);
exiger(
  (await clePubliqueBase64(cleRecuperee)) === (await clePubliqueBase64(cleChiffrementVendeur)),
  "parts du proche et du service : même clé MLKEM768-X25519 qu'avant la perte, clé privée non extractible",
);
const sdJwtRecupere = await dechiffrer(await ipfs.lire(cid), cleRecuperee);
exiger(sdJwtRecupere === sdJwt, "le vendeur déchiffre de nouveau son attestation, lue sur IPFS");

etape("CU1 — avec sa nouvelle passkey, le vendeur prouve sa possession et révèle les seuls champs demandés");
const defi = await tirerDefi(client, REGISTRE, idJeton, VERIFICATEUR);
exiger(isAddressEqual(defi.detenteur, compteVendeur), "défi tiré pour le détenteur lu sur la chaîne");
// Le vendeur choisit les champs demandés et lie la présentation au défi qu'il signe (0012).
const presentation = await presenter(sdJwtRecupere, CHAMPS_ACQUEREUR);
const defiVendeur = { ...defi, divulgation: condensatPresentation(presentation) };
const preuveVendeur = signerMessage(condensat(defiVendeur, REGISTRE, CHAINE), compteVendeur, CHAINE, passkeyRecuperee, signataireRecupere);
// L'acquéreur recalcule lui-même le condensat de la présentation reçue.
const defiRecu = { ...defi, divulgation: condensatPresentation(presentation) };
exiger((await verifier(client, REGISTRE, defiRecu, preuveVendeur)) === "valide", "preuve du vendeur valide, présentation liée au défi (ERC-1271, viem)");
const verifiee = await verifierPresentationJeton({ client, registre: REGISTRE, idJeton, presentation, ipfs, indiceBloc: blocEmission });
exiger(isAddressEqual(verifiee.emission.revendeur, revendeur.address), "signature ES256 du revendeur émetteur, clé lue sur la chaîne à l'émission");
exiger(verifiee.emission.cid === cid, "présentation issue de l'attestation inscrite (CID et empreinte concordants)");
exiger(
  JSON.stringify(champsReveles(verifiee.attestation).sort()) === JSON.stringify([...CHAMPS_ACQUEREUR].sort()) &&
    verifiee.attestation.imei === undefined &&
    verifiee.attestation.acheteur === undefined,
  `révélés : ${CHAMPS_ACQUEREUR.join(", ")} ; ni IMEI, ni acheteur, ni prix`,
);
exiger(verifiee.attestation.facture?.numero === attestation.facture.numero, "référence de la FNE révélée et signée par le revendeur (0009)");
const presentationElargie = await presenter(sdJwtRecupere, [...CHAMPS_ACQUEREUR, "prix"]);
exiger(
  (await verifier(client, REGISTRE, { ...defi, divulgation: condensatPresentation(presentationElargie) }, preuveVendeur)) === "signature_invalide",
  "une autre présentation ne vaut pas avec cette signature",
);
const preuveIntrus = signerMessage(condensat(defiVendeur, REGISTRE, CHAINE), compteVendeur, CHAINE, passkeyIntrus);
exiger((await verifier(client, REGISTRE, defiRecu, preuveIntrus)) === "signature_invalide", "preuve d'une autre passkey refusée");
const preuveAnciennePasskey = signerMessage(condensat(defiVendeur, REGISTRE, CHAINE), compteVendeur, CHAINE, passkeyVendeur);
exiger(
  (await verifier(client, REGISTRE, defiRecu, preuveAnciennePasskey)) === "signature_invalide",
  "l'ancienne passkey (téléphone perdu) ne prouve plus rien",
);

/**
 * Construit, fait sponsoriser, signe avec la passkey et soumet une opération ; exige son succès.
 * `signataire` : signataire WebAuthn propriétaire (le partagé par défaut, le propre à la passkey
 * après une récupération) ; `recuperation` : gardiens inscrits si l'opération déploie le compte.
 */
async function executer(
  p: Passkey,
  compte: Address,
  donnees: Hex,
  gazAppel: bigint,
  options: { signataire?: Address; recuperation?: Recuperation } = {},
): Promise<void> {
  const deploiement = !(await client.getCode({ address: compte }));
  const nonce = await client.readContract({ address: ENTRY_POINT_V07, abi: ABI_POINT_ENTREE, functionName: "getNonce", args: [compte, 0n] });
  const { baseFeePerGas } = await client.getBlock();
  const op = operation({
    compte,
    nonce,
    codeInit: deploiement ? initCode(p, 0n, options.recuperation) : "0x",
    cible: REGISTRE,
    donnees,
    gazVerification: deploiement ? GAZ.validationDeploiement : GAZ.validation,
    gazAppel,
    gazPreVerification: 0n,
    prixMax: (baseFeePerGas ?? 0n) * 3n,
  });
  op.paymasterAndData = entetePaymaster(PAYMASTER, GAZ.paymaster, 0n);
  // preVerificationGas : données du lot et composante L1 d'Arbitrum (0024), estimés avant les
  // signatures, avec leurs longueurs finales. La signature d'essai n'est jamais soumise.
  const essai = { ...op, paymasterAndData: `0x${"ff".repeat(LONGUEUR_PAYMASTER_SIGNE)}` as Hex };
  const longueurSignature = size(await signerOperation(client, essai, p, options.signataire));
  op.preVerificationGas = await estimerPreVerification(op, {
    pointEntree: ENTRY_POINT_V07,
    beneficiaire: RELAIS,
    longueurSignature,
    longueurPaymasterAndData: LONGUEUR_PAYMASTER_SIGNE,
    gazL1: lireGazL1,
  });
  const sponsorisee = await sponsoring.sponsoriser(op);
  if (!sponsorisee.ok) throw new Error(`sponsoring refusé (${sponsorisee.code}) : ${sponsorisee.erreur}`);
  exiger(isAddressEqual(sponsorisee.signataire, signatairePaymaster), "opération signée par le coffre du service de sponsoring");
  op.paymasterAndData = sponsorisee.paymasterAndData;
  op.signature = await signerOperation(client, op, p, options.signataire);

  // Soumission par le bundler de la passerelle (API JSON-RPC standard) : handleOps([op], relais).
  const envoi = await passerelle.envoyerOperation(op, ENTRY_POINT_V07);
  if (!envoi.ok) throw new Error(`bundler de la passerelle : refus (${envoi.code}) ${envoi.message}`);
  const recuOp = await passerelle.attendreRecu(envoi.resultat);
  const hash = recuOp.receipt.transactionHash;
  const transaction = await client.getTransaction({ hash });
  consigner(hash, ENTRY_POINT_V07, transaction.input, null);
  exiger(isAddressEqual(transaction.from, RELAIS) && isAddressEqual(transaction.to!, ENTRY_POINT_V07), "soumise par l'adresse de relais de la passerelle au point d'entrée v0.7 (eth_sendUserOperation)");
  const recu = await client.getTransactionReceipt({ hash });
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
  exiger(
    evenement?.eventName === "UserOperationEvent" && evenement.args.success && recuOp.success && isAddressEqual(recuOp.paymaster, PAYMASTER),
    `opération ERC-4337${deploiement ? " (avec déploiement du compte)" : ""} réussie, payée par le paymaster (reçu du bundler concordant)`,
  );
  const depenseRelais = recu.gasUsed * recu.effectiveGasPrice;
  const remboursement = hexToBigInt(recuOp.actualGasCost);
  exiger(
    remboursement >= depenseRelais,
    `le point d'entrée rembourse l'adresse de relais : ${remboursement} wei pour ${depenseRelais} wei dépensés (preVerificationGas ${op.preVerificationGas})`,
  );
  bilanRelais.push({ hash, depense: depenseRelais, remboursement });
}

/** Composante L1 d'Arbitrum, par NodeInterface (eth_call). */
async function lireGazL1(vers: Address, donnees: Hex): Promise<bigint> {
  const { data } = await client.call({
    to: NODE_INTERFACE,
    data: encodeFunctionData({ abi: ABI_NODE_INTERFACE, functionName: "gasEstimateL1Component", args: [vers, false, donnees] }),
  });
  return decodeFunctionResult({ abi: ABI_NODE_INTERFACE, functionName: "gasEstimateL1Component", data: data ?? "0x" })[0];
}

etape("CU2 — cession sponsorisée du vendeur vers l'acquéreur, signée par sa nouvelle passkey");
await executer(
  passkeyRecuperee,
  compteVendeur,
  encodeFunctionData({ abi: ABI_REGISTRE, functionName: "transferFrom", args: [compteVendeur, compteAcquereur, idJeton] }),
  GAZ.transfert,
  { signataire: signataireRecupere },
);
const nouveauDetenteur = await attendre(
  () => client.readContract({ address: REGISTRE, abi: ABI_REGISTRE, functionName: "ownerOf", args: [idJeton] }),
  (d) => isAddressEqual(d, compteAcquereur),
);
exiger(isAddressEqual(nouveauDetenteur, compteAcquereur), "l'acquéreur détient le jeton");
exiger((await client.getBalance({ address: compteVendeur })) === 0n, "le vendeur n'a jamais détenu d'ETH");
exiger((await verifier(client, REGISTRE, defiRecu, preuveVendeur)) === "autre_detenteur", "l'ancienne preuve du vendeur ne vaut plus");
const apresCession = await service.statut(imei, idJeton);
exiger(apresCession.corps.statut === "actif" && apresCession.corps.concordant === true, "consultation : toujours « actif », même jeton");

etape("Sponsoring : demandes refusées par le service, rien n'est signé (décision 0021)");
{
  const nonce = await client.readContract({ address: ENTRY_POINT_V07, abi: ABI_POINT_ENTREE, functionName: "getNonce", args: [compteVendeur, 0n] });
  const prixDeBase = (await client.getBlock()).baseFeePerGas ?? 0n;
  const demande = (cible: Address, donnees: Hex, prixMax = prixDeBase * 3n) => {
    const op = operation({
      compte: compteVendeur,
      nonce,
      codeInit: "0x",
      cible,
      donnees,
      gazVerification: GAZ.validation,
      gazAppel: GAZ.transfert,
      gazPreVerification: GAZ.preVerification,
      prixMax,
    });
    op.paymasterAndData = entetePaymaster(PAYMASTER, GAZ.paymaster, 0n);
    return sponsoring.sponsoriser(op);
  };
  const cessionRejouee = encodeFunctionData({ abi: ABI_REGISTRE, functionName: "transferFrom", args: [compteVendeur, compteVendeur, idJeton] });
  const horsRegistre = await demande(MODULE, cessionRejouee);
  exiger(!horsRegistre.ok && horsRegistre.code === 422 && /registre/.test(horsRegistre.erreur), "refusé : appel hors du registre (module de récupération)");
  const dejaCede = await demande(REGISTRE, cessionRejouee);
  exiger(!dejaCede.ok && dejaCede.code === 422 && /échouerait/.test(dejaCede.erreur), "refusé : cession d'un jeton que le compte ne détient plus (simulation sur la chaîne)");
  const prixExcessif = await demande(REGISTRE, cessionRejouee, prixDeBase * 100n + 1n);
  exiger(!prixExcessif.ok && prixExcessif.code === 422 && /maxFeePerGas/.test(prixExcessif.erreur), "refusé : prix du gaz au-delà du plafond");
  // Bundler de la passerelle : il ne soumet que pour notre paymaster, ou sans paymaster.
  const autrePaymaster = operation({
    compte: compteVendeur,
    nonce,
    codeInit: "0x",
    cible: REGISTRE,
    donnees: cessionRejouee,
    gazVerification: GAZ.validation,
    gazAppel: GAZ.transfert,
    gazPreVerification: 150_000n,
    prixMax: prixDeBase * 3n,
  });
  autrePaymaster.paymasterAndData = concat([entetePaymaster(deploiements.paymasterPrecedent ?? SAFE_L2_141, GAZ.paymaster, 0n), `0x${"00".repeat(77)}`]);
  autrePaymaster.signature = `0x${"00".repeat(65)}`;
  const refusBundler = await passerelle.envoyerOperation(autrePaymaster, ENTRY_POINT_V07);
  exiger(!refusBundler.ok && refusBundler.code === -32504, "bundler de la passerelle : opération d'un autre paymaster refusée (-32504)");
  const sansPaymaster = { ...autrePaymaster, paymasterAndData: "0x" as Hex };
  const refusSimulation = await passerelle.envoyerOperation(sansPaymaster, ENTRY_POINT_V07);
  exiger(
    !refusSimulation.ok && refusSimulation.code === -32500 && /AA/.test(refusSimulation.message),
    `bundler de la passerelle : opération sans paymaster ni fonds refusée en simulation de handleOps (${refusSimulation.ok ? "" : refusSimulation.message})`,
  );
}

etape("CU3 — l'acquéreur déclare le vol, la consultation l'affiche");
exiger(!(await client.getCode({ address: compteAcquereur })), "le compte de l'acquéreur n'est pas encore déployé");
await executer(
  passkeyAcquereur,
  compteAcquereur,
  encodeFunctionData({ abi: ABI_REGISTRE, functionName: "modifierStatut", args: [idJeton, 1] }),
  GAZ.statut,
  { recuperation: recuperationAcquereur },
);
const gardiensAcquereur = await attendre(
  () => client.readContract({ address: MODULE, abi: ABI_MODULE_RECUPERATION, functionName: "getGuardians", args: [compteAcquereur] }),
  (g) => g.length === 3,
);
exiger(
  gardiensAcquereur.length === 3 &&
    (await client.readContract({ address: MODULE, abi: ABI_MODULE_RECUPERATION, functionName: "threshold", args: [compteAcquereur] })) === 2n,
  "la première opération de l'acquéreur a aussi inscrit ses trois gardiens (seuil 2)",
);
const apresVol = await attendre(() => service.statut(imei), (r) => r.corps.statut === "vole");
exiger(apresVol.corps.statut === "vole", "consultation par IMEI : « volé »");
const defiAcquereur = await tirerDefi(client, REGISTRE, idJeton, VERIFICATEUR);
const preuveAcquereur = signerMessage(condensat(defiAcquereur, REGISTRE, CHAINE), compteAcquereur, CHAINE, passkeyAcquereur);
exiger((await verifier(client, REGISTRE, defiAcquereur, preuveAcquereur)) === "jeton_vole", "preuve de l'acquéreur : signature valide, mais alerte « jeton volé »");
exiger((await client.getBalance({ address: compteAcquereur })) === 0n, "l'acquéreur n'a jamais détenu d'ETH");
// Sans le propriétaire, la réquisition passe par le revendeur désigné par la chaîne (art. 5, CU3).
const copieRevendeur = await dechiffrer(await ipfs.lire(cid), cleChiffrementRevendeur);
const transmission = await presenter(copieRevendeur, CHAMPS_ENQUETE);
const enquete = await verifierPresentationJeton({ client, registre: REGISTRE, idJeton, presentation: transmission, ipfs, indiceBloc: blocEmission });
exiger(
  enquete.attestation.imei === imei && enquete.attestation.numero_serie === attestation.numero_serie && enquete.attestation.acheteur === undefined,
  "le revendeur transmet IMEI, numéro de série et FNE (signés), sans l'identité de l'acheteur",
);
const concordance = await service.statut(enquete.attestation.imei ?? "", idJeton);
exiger(concordance.corps.statut === "vole" && concordance.corps.concordant === true, "l'IMEI transmis concorde avec le jeton déclaré volé (consultation)");

etape("Révocation du revendeur par la Safe, sans délai : le service refuse son jeton d'API");
nettoyages.length = 0; // la révocation fait désormais partie du scénario
const donneesRevocation = encodeFunctionData({ abi: ABI_REGISTRE, functionName: "revoquerRevendeur", args: [revendeur.address] });
const revocation = await multisig.executer(REGISTRE, donneesRevocation);
consigner(revocation.hash, multisig.adresse, revocation.donnees, "execTransaction→revoquerRevendeur(address)");
const apresRevocation = await attendre(() => service.hmac(jetonApi, imei), (r) => r.code === 403);
exiger(apresRevocation.code === 403, "rôle retiré dans le registre : jeton d'API encore valide mais refusé (403)");
await revoquerJetonApi(revendeur.address);
exiger((await service.hmac(jetonApi, imei)).code === 401, "jeton d'API révoqué : 401");
// La passerelle garde la clé lue une minute au plus : la révocation y prend effet dans la minute.
const depotRevoque = await attendre(
  () => ipfs.deposer(enveloppe, identiteRevendeur),
  (r) => !r.ok && r.code === 403,
  50,
);
exiger(!depotRevoque.ok && depotRevoque.code === 403, "passerelle : le revendeur révoqué ne dépose plus (clé effacée du registre, 403)");
const cleApres = await attendre(
  () => client.readContract({ address: REGISTRE, abi: ABI_REGISTRE, functionName: "cleRevendeur", args: [revendeur.address] }),
  (c) => c === "0x",
);
const apresRevocationRevendeur = await verifierPresentationJeton({ client, registre: REGISTRE, idJeton, presentation, ipfs, indiceBloc: blocEmission });
exiger(
  cleApres === "0x" && champsReveles(apresRevocationRevendeur.attestation).length === CHAMPS_ACQUEREUR.length,
  "clé courante effacée, mais l'attestation reste vérifiable avec la clé en vigueur à l'émission (art. 7 règle 3)",
);
vecteur = {
  chainId: CHAINE,
  registre: REGISTRE,
  idJeton: idJeton.toString(),
  bloc: blocEmission.toString(),
  cid,
  champs: CHAMPS_ACQUEREUR,
  presentation,
  divulgation: condensatPresentation(presentation),
  enveloppe: Buffer.from(enveloppe).toString("base64"),
};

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
const soldeRelaisApres = await client.getBalance({ address: RELAIS });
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
      signataireSponsoring: signatairePaymaster,
      revendeur: revendeur.address,
      compteVendeur,
      compteAcquereur,
      moduleRecuperation: MODULE,
      gardiensVendeur: recuperationVendeur.gardiens,
      gardiensAcquereur: recuperationAcquereur.gardiens,
      imeiFictif: imei,
      ...resume,
      reussi: echec === null,
      ...(echec ? { echec } : {}),
      depensePaymasterWei: (depotAvant - depotApres).toString(),
      relais: RELAIS,
      depenseRelaisWei: (soldeRelaisAvant - soldeRelaisApres).toString(),
      handleOps: bilanRelais.map((b) => ({ transaction: b.hash, depenseRelaisWei: b.depense.toString(), remboursementWei: b.remboursement.toString() })),
      etapes,
      transactions,
    },
    null,
    2,
  )}\n`,
);
console.log(`Journal : scenario/resultats/bout-en-bout-${CHAINE}.json`);
if (vecteur) {
  writeFileSync(new URL(`../resultats/attestation-${CHAINE}.json`, import.meta.url), `${JSON.stringify(vecteur, null, 2)}\n`);
  console.log(`Vecteur d'attestation : scenario/resultats/attestation-${CHAINE}.json`);
}
console.log(`Coût : python -I contracts/script/mesurer_couts.py scenario/resultats/bout-en-bout-${CHAINE}.json`);
if (echec) process.exit(1);
