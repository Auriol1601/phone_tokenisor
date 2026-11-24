/**
 * Récupération par gardiens d'un compte Safe protégé par passkey (décision 0015) — portage en
 * TypeScript de contracts/test/utils/RecuperationGardiens.sol.
 *
 * - Module de récupération sociale de Candide v0.2.0 (audité par Ackee, Nethermind et
 *   Certora), activé à la création du compte avec ses gardiens (voir `initialiseur` dans
 *   safe-passkey.ts). Les gardiens signent hors chaîne un message EIP-712 ; n'importe qui
 *   soumet leurs confirmations, puis finalise après le délai de garde.
 * - La nouvelle passkey devient propriétaire sous la forme d'un signataire WebAuthn qui lui
 *   est propre (fabrique Safe v0.2.1), que n'importe qui peut déployer.
 * - Les opérations du propriétaire sur le module (annulation, gestion des gardiens) passent
 *   par une transaction Safe signée par sa passkey et relayée : le paymaster reste limité au
 *   registre (décision 0007).
 * - Remise de la clé de chiffrement (attestation/src/sauvegarde.ts) : le nouvel appareil fait
 *   signer sa clé temporaire par le compte ; un gardien ne remet sa part que si cette
 *   signature est valide (ERC-1271), c'est-à-dire une fois la récupération finalisée.
 */
import {
  encodeFunctionData,
  hashTypedData,
  parseAbi,
  zeroAddress,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { domaine } from "./preuve.ts";
import { verificateurs, type ClePublique } from "./safe-passkey.ts";

/** Module v0.2.0, délai de garde de 3 minutes : essais sur testnet uniquement. */
export const MODULE_RECUPERATION_3_MINUTES: Address = "0x4dF6081A82E07A7cD99aEf91C72d12a5138e468B";
/** Variantes de production (mêmes adresses sur Arbitrum Sepolia et Arbitrum One). */
export const MODULE_RECUPERATION_3_JOURS: Address = "0x00480F5ecC008995469fA7e12c70Ef3DC9FEe7fD";
export const MODULE_RECUPERATION_7_JOURS: Address = "0xEaC444E2F28469E641215F129874Aff8294cAfE0";
export const FABRIQUE_SIGNATAIRES_021: Address = "0x1d31F259eE307358a26dFb23EB365939E8641195";

export const ABI_MODULE_RECUPERATION = parseAbi([
  "function VERSION() view returns (string)",
  "function multiConfirmRecovery(address wallet, address[] newOwners, uint256 newThreshold, uint256 nonce, (address signer, bytes signature)[] signatures, bool execute)",
  "function executeRecovery(address wallet, address[] newOwners, uint256 newThreshold)",
  "function finalizeRecovery(address wallet)",
  "function cancelRecovery()",
  "function getRecoveryRequest(address wallet) view returns ((uint256 guardiansApprovalCount, uint256 newThreshold, uint256 nonce, uint64 executableAt, address[] newOwners))",
  "function getRecoveryHash(address wallet, address[] newOwners, uint256 newThreshold, uint256 nonce) view returns (bytes32)",
  "function nonce(address wallet) view returns (uint256)",
  "function isGuardian(address wallet, address guardian) view returns (bool)",
  "function threshold(address wallet) view returns (uint256)",
  "function getGuardians(address wallet) view returns (address[])",
  "event RecoveryExecuted(address indexed wallet, bytes32 indexed recoveryHash, address[] newOwners, uint256 newThreshold, uint256 nonce, uint64 executableAt, uint256 guardiansApprovalCount)",
]);
export const ABI_FABRIQUE_SIGNATAIRES = parseAbi([
  "function getSigner(uint256 x, uint256 y, uint176 verifiers) view returns (address)",
  "function createSigner(uint256 x, uint256 y, uint176 verifiers) returns (address)",
]);
export const ABI_SAFE = parseAbi([
  "function getOwners() view returns (address[])",
  "function getThreshold() view returns (uint256)",
  "function isModuleEnabled(address module) view returns (bool)",
  "function nonce() view returns (uint256)",
  "function getTransactionHash(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, uint256 nonce) view returns (bytes32)",
  "function execTransaction(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, bytes signatures) payable returns (bool)",
]);

/** Confirmation d'un gardien : ECDSA (clé du service de l'éditeur) ou ERC-1271 (compte, passkey). */
export type Confirmation = { signer: Address; signature: Hex };

// --- Gardiens ---

/**
 * Condensat EIP-712 que signent les gardiens, calculé hors chaîne (domaine du module, type
 * `ExecuteRecovery`). Le seuil du compte après récupération est toujours 1 : une passkey.
 */
export function condensatRecuperation(p: {
  module: Address;
  chaine: number;
  compte: Address;
  nouveaux: Address[];
  nonce: bigint;
}): Hex {
  return hashTypedData({
    domain: { name: "Social Recovery Module", version: "0.2.0", chainId: p.chaine, verifyingContract: p.module },
    types: {
      ExecuteRecovery: [
        { name: "wallet", type: "address" },
        { name: "newOwners", type: "address[]" },
        { name: "newThreshold", type: "uint256" },
        { name: "nonce", type: "uint256" },
      ],
    },
    primaryType: "ExecuteRecovery",
    message: { wallet: p.compte, newOwners: p.nouveaux, newThreshold: 1n, nonce: p.nonce },
  });
}

/** Le module exige les confirmations triées par adresse croissante. */
export function trier(confirmations: Confirmation[]): Confirmation[] {
  return [...confirmations].sort((a, b) => (BigInt(a.signer) < BigInt(b.signer) ? -1 : 1));
}

/** Soumission des confirmations ; avec `executer`, lance le délai de garde si le seuil est atteint. */
export function donneesConfirmer(compte: Address, nouveaux: Address[], nonce: bigint, confirmations: Confirmation[], executer: boolean): Hex {
  return encodeFunctionData({
    abi: ABI_MODULE_RECUPERATION,
    functionName: "multiConfirmRecovery",
    args: [compte, nouveaux, 1n, nonce, trier(confirmations), executer],
  });
}

export function donneesFinaliser(compte: Address): Hex {
  return encodeFunctionData({ abi: ABI_MODULE_RECUPERATION, functionName: "finalizeRecovery", args: [compte] });
}

export const DONNEES_ANNULER: Hex = encodeFunctionData({ abi: ABI_MODULE_RECUPERATION, functionName: "cancelRecovery" });

// --- Signataire propre à une passkey ---

/** Adresse déterministe du signataire WebAuthn de la passkey (lecture de la fabrique). */
export function signataire(client: PublicClient, p: ClePublique): Promise<Address> {
  return client.readContract({
    address: FABRIQUE_SIGNATAIRES_021,
    abi: ABI_FABRIQUE_SIGNATAIRES,
    functionName: "getSigner",
    args: [p.x, p.y, verificateurs()],
  });
}

export function donneesCreerSignataire(p: ClePublique): Hex {
  return encodeFunctionData({ abi: ABI_FABRIQUE_SIGNATAIRES, functionName: "createSigner", args: [p.x, p.y, verificateurs()] });
}

// --- Transactions Safe relayées ---

/**
 * Condensat d'une transaction Safe d'appel simple, sans remboursement (le relais paie le
 * gaz), au nonce courant du compte. C'est ce condensat que signe la passkey.
 */
export async function condensatTransaction(client: PublicClient, compte: Address, cible: Address, donnees: Hex): Promise<Hex> {
  const nonce = await client.readContract({ address: compte, abi: ABI_SAFE, functionName: "nonce" });
  return client.readContract({
    address: compte,
    abi: ABI_SAFE,
    functionName: "getTransactionHash",
    args: [cible, 0n, donnees, 0, 0n, 0n, 0n, zeroAddress, zeroAddress, nonce],
  });
}

/** Appel `execTransaction` que soumet le relais, avec la signature de contrat de la passkey. */
export function donneesTransactionRelayee(cible: Address, donnees: Hex, signature: Hex): Hex {
  return encodeFunctionData({
    abi: ABI_SAFE,
    functionName: "execTransaction",
    args: [cible, 0n, donnees, 0, 0n, 0n, 0n, zeroAddress, zeroAddress, signature],
  });
}

// --- Remise de la clé de chiffrement ---

export const TYPES_REMISE = {
  RemiseDePart: [
    { name: "compte", type: "address" },
    { name: "cle", type: "bytes" },
    { name: "echeance", type: "uint64" },
  ],
} as const;

export type DemandeDeRemise = { compte: Address; cle: Hex; echeance: bigint };

/**
 * Condensat EIP-712 de la demande de remise des parts : le compte atteste que `cle` (clé publique
 * MLKEM768-X25519 temporaire du nouvel appareil, 1 216 octets, hachée par EIP-712) est la sienne.
 * Même domaine que la preuve de possession (0012).
 */
export function condensatRemise(d: DemandeDeRemise, registre: Address, chaine: number): Hex {
  return hashTypedData({ domain: domaine(registre, chaine), types: TYPES_REMISE, primaryType: "RemiseDePart", message: d });
}

/**
 * Contrôle du gardien avant de remettre sa part : échéance, puis signature du compte (ERC-1271,
 * en lecture seule). Tant que la récupération n'est pas finalisée, la nouvelle passkey n'est pas
 * propriétaire et la signature est refusée.
 */
export async function remiseAutorisee(
  client: PublicClient,
  registre: Address,
  d: DemandeDeRemise,
  signature: Hex,
): Promise<boolean> {
  if (BigInt(Math.floor(Date.now() / 1000)) > d.echeance) return false;
  return client.verifyTypedData({
    address: d.compte,
    domain: domaine(registre, await client.getChainId()),
    types: TYPES_REMISE,
    primaryType: "RemiseDePart",
    message: d,
    signature,
  });
}
