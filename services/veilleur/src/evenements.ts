/**
 * Événements surveillés et décodage des appels (décision 0022).
 *
 * Contrats lus : timelock (OpenZeppelin TimelockController), Safe L2 v1.4.1 de l'éditeur,
 * registre (proxy UUPS), paymaster (Ownable) et son prédécesseur, point d'entrée ERC-4337
 * v0.7 (seulement les événements qui concernent nos paymasters).
 */
import { type Address, decodeEventLog, decodeFunctionData, type Hex, keccak256, parseAbi, toEventSelector, toHex } from "viem";

export const ABI_EVENEMENTS = parseAbi([
  // Timelock
  "event CallScheduled(bytes32 indexed id, uint256 indexed index, address target, uint256 value, bytes data, bytes32 predecessor, uint256 delay)",
  "event CallExecuted(bytes32 indexed id, uint256 indexed index, address target, uint256 value, bytes data)",
  "event Cancelled(bytes32 indexed id)",
  "event MinDelayChange(uint256 oldDuration, uint256 newDuration)",
  // Rôles (timelock et registre)
  "event RoleGranted(bytes32 indexed role, address indexed account, address indexed sender)",
  "event RoleRevoked(bytes32 indexed role, address indexed account, address indexed sender)",
  "event RoleAdminChanged(bytes32 indexed role, bytes32 indexed previousAdminRole, bytes32 indexed newAdminRole)",
  // Registre
  "event Upgraded(address indexed implementation)",
  "event RevendeurAutorise(address indexed revendeur, bytes clePublique)",
  "event RevendeurRevoque(address indexed revendeur)",
  // Safe v1.4.1 (SafeL2)
  "event AddedOwner(address indexed owner)",
  "event RemovedOwner(address indexed owner)",
  "event ChangedThreshold(uint256 threshold)",
  "event EnabledModule(address indexed module)",
  "event DisabledModule(address indexed module)",
  "event ChangedGuard(address indexed guard)",
  "event ChangedFallbackHandler(address indexed handler)",
  "event ExecutionSuccess(bytes32 indexed txHash, uint256 payment)",
  "event ExecutionFailure(bytes32 indexed txHash, uint256 payment)",
  "event ExecutionFromModuleSuccess(address indexed module)",
  "event ExecutionFromModuleFailure(address indexed module)",
  "event SafeReceived(address indexed sender, uint256 value)",
  "event SafeMultiSigTransaction(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, bytes signatures, bytes additionalInfo)",
  "event SafeModuleTransaction(address module, address to, uint256 value, bytes data, uint8 operation)",
  // Paymaster
  "event OwnershipTransferred(address indexed previousOwner, address indexed newOwner)",
  // Point d'entrée v0.7
  "event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)",
  "event Deposited(address indexed account, uint256 totalDeposit)",
  "event Withdrawn(address indexed account, address withdrawAddress, uint256 amount)",
]);

const POINT_ENTREE = new Set(["UserOperationEvent", "Deposited", "Withdrawn"]);

/** Sélecteurs des événements lus sur nos contrats (filtre `topics[0]`). */
export const SUJETS_CONTRATS: Hex[] = ABI_EVENEMENTS.filter((e) => !POINT_ENTREE.has(e.name)).map((e) => toEventSelector(e));
export const SUJET_OPERATION: Hex = toEventSelector(ABI_EVENEMENTS.find((e) => e.name === "UserOperationEvent")!);
export const SUJETS_DEPOT: Hex[] = ABI_EVENEMENTS.filter((e) => e.name === "Deposited" || e.name === "Withdrawn").map((e) => toEventSelector(e));

export interface JournalBrut {
  address: Address;
  topics: Hex[];
  data: Hex;
  blockNumber: Hex | bigint;
  transactionHash: Hex;
  logIndex: Hex | number;
}

export interface Evenement {
  nom: string;
  contrat: Address;
  args: Record<string, unknown>;
  bloc: bigint;
  horodatage: number;
  transaction: Hex;
  index: number;
}

/** Décode un journal brut ; `null` si l'événement est inconnu (signalé par l'appelant). */
export function decoder(j: JournalBrut, horodatage: number): Evenement | null {
  try {
    const d = decodeEventLog({ abi: ABI_EVENEMENTS, topics: j.topics as [Hex, ...Hex[]], data: j.data });
    return {
      nom: d.eventName,
      contrat: j.address,
      args: (d.args ?? {}) as Record<string, unknown>,
      bloc: BigInt(j.blockNumber),
      horodatage,
      transaction: j.transactionHash,
      index: Number(j.logIndex),
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Appels connus (mêmes libellés que operation_safe.py)
// ---------------------------------------------------------------------------

const ABI_APPELS = parseAbi([
  "function autoriserRevendeur(address revendeur, bytes clePublique)",
  "function revoquerRevendeur(address revendeur)",
  "function schedule(address target, uint256 value, bytes data, bytes32 predecessor, bytes32 salt, uint256 delay)",
  "function cancel(bytes32 id)",
  "function execute(address target, uint256 value, bytes payload, bytes32 predecessor, bytes32 salt)",
  "function retirer(address vers, uint256 montant)",
  "function deposer()",
  "function ajouterMise(uint32 delaiDeRetrait)",
  "function debloquerMise()",
  "function retirerMise(address vers)",
  "function swapOwner(address prevOwner, address oldOwner, address newOwner)",
  "function addOwnerWithThreshold(address owner, uint256 threshold)",
  "function removeOwner(address prevOwner, address owner, uint256 threshold)",
  "function changeThreshold(uint256 threshold)",
  "function enableModule(address module)",
  "function disableModule(address prevModule, address module)",
  "function setGuard(address guard)",
  "function setFallbackHandler(address handler)",
  "function upgradeToAndCall(address newImplementation, bytes data)",
  "function grantRole(bytes32 role, address account)",
  "function revokeRole(bytes32 role, address account)",
  "function renounceRole(bytes32 role, address callerConfirmation)",
  "function updateDelay(uint256 newDelay)",
]);

const LIBELLES: Record<string, string> = {
  autoriserRevendeur: "autoriser un revendeur",
  revoquerRevendeur: "révoquer un revendeur",
  schedule: "programmer une opération dans le timelock",
  cancel: "annuler une opération du timelock",
  execute: "exécuter une opération du timelock",
  retirer: "retirer des fonds du paymaster",
  deposer: "alimenter le dépôt du paymaster",
  ajouterMise: "mettre en jeu (paymaster)",
  debloquerMise: "débloquer la mise (paymaster)",
  retirerMise: "retirer la mise (paymaster)",
  swapOwner: "remplacer un signataire de la Safe",
  addOwnerWithThreshold: "ajouter un signataire",
  removeOwner: "retirer un signataire",
  changeThreshold: "changer le seuil de la Safe",
  enableModule: "ACTIVER UN MODULE sur la Safe",
  disableModule: "désactiver un module",
  setGuard: "INSTALLER UNE GARDE sur la Safe",
  setFallbackHandler: "changer le gestionnaire de repli de la Safe",
  upgradeToAndCall: "MISE À JOUR du code du registre",
  grantRole: "attribuer un rôle",
  revokeRole: "retirer un rôle",
  renounceRole: "renoncer à un rôle (le gel si METTEUR_A_JOUR)",
  updateDelay: "changer le délai du timelock",
};

/** Appels qu'une transaction de la Safe peut faire selon la procédure (0020 § 4 et 0022). */
export const APPELS_PREVUS_SAFE = new Set([
  "autoriserRevendeur",
  "revoquerRevendeur",
  "schedule",
  "cancel",
  "retirer",
  "deposer",
  "ajouterMise",
  "debloquerMise",
  "retirerMise",
  "swapOwner",
]);

export interface AppelDecode {
  fonction: string | null;
  libelle: string;
  texte: string;
}

const court = (v: unknown): string => {
  if (typeof v === "bigint") return v.toString();
  if (typeof v === "string" && v.length > 74) return `${v.slice(0, 18)}…${v.slice(-8)} (${(v.length - 2) / 2} octets)`;
  return String(v);
};

export function decoderAppel(donnees: Hex): AppelDecode {
  if (donnees === "0x" || donnees.length < 10) return { fonction: null, libelle: "envoi d'ETH sans appel", texte: "aucun appel" };
  try {
    const d = decodeFunctionData({ abi: ABI_APPELS, data: donnees });
    const args = (d.args ?? []) as readonly unknown[];
    return { fonction: d.functionName, libelle: LIBELLES[d.functionName] ?? d.functionName, texte: `${d.functionName}(${args.map(court).join(", ")})` };
  } catch {
    return { fonction: null, libelle: "APPEL INCONNU", texte: `sélecteur ${donnees.slice(0, 10)}` };
  }
}

/** Rôles connus, par leur condensat. */
export const ROLES: Record<string, string> = Object.fromEntries(
  [
    "METTEUR_A_JOUR",
    "GESTIONNAIRE_REVENDEURS",
    "REVENDEUR",
    "PROPOSER_ROLE",
    "EXECUTOR_ROLE",
    "CANCELLER_ROLE",
  ].map((n) => [keccak256(toHex(n)), n]),
);
ROLES[`0x${"00".repeat(32)}`] = "DEFAULT_ADMIN_ROLE";

export const ethTexte = (wei: bigint): string => {
  const s = wei.toString().padStart(19, "0");
  const entier = s.slice(0, -18);
  const frac = s.slice(-18).replace(/0+$/, "").slice(0, 8);
  return `${entier}${frac ? `,${frac}` : ""} ETH`;
};
