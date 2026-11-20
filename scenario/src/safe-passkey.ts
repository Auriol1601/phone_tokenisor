/**
 * Compte Safe protégé par une passkey (décision 0007), passkey simulée — portage en
 * TypeScript de contracts/test/utils/CompteSafePasskey.sol.
 *
 * Contrats Safe audités, déjà déployés aux mêmes adresses sur toutes les chaînes :
 * Safe v1.4.1 (SafeL2), module Safe 4337 v0.3.0 (point d'entrée v0.7), contrats passkey
 * Safe v0.2.1 (signataire partagé WebAuthn, vérificateur P-256 FCL).
 *
 * La passkey est simulée par une clé P-256 (@noble/curves, bibliothèque auditée) qui signe
 * exactement ce que signerait un authentificateur WebAuthn.
 */
import { p256 } from "@noble/curves/p256";
import {
  bytesToBigInt,
  concat,
  encodeAbiParameters,
  encodeFunctionData,
  encodePacked,
  getContractAddress,
  hashTypedData,
  hexToBytes,
  keccak256,
  pad,
  parseAbi,
  sha256,
  size,
  stringToHex,
  toHex,
  zeroAddress,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";

export const ENTRY_POINT_V07: Address = "0x0000000071727De22E5E9d8BAf0edAc6f37da032";
export const SAFE_L2_141: Address = "0x29fcB43b46531BcA003ddC8FCB67FFE91900C762";
export const SAFE_PROXY_FACTORY_141: Address = "0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67";
export const MULTI_SEND_141: Address = "0x38869bf66a61cF6bDB996A6aE40D5853Fd43B526";
export const SAFE_4337_MODULE_030: Address = "0x75cf11467937ce3F2f357CE24ffc3DBF8fD5c226";
export const SAFE_MODULE_SETUP_030: Address = "0x2dd68b007B46fBe91B9A7c3EDa5A7a1063cB5b47";
export const WEBAUTHN_SHARED_SIGNER_021: Address = "0x94a4F6affBd8975951142c3999aEAB7ecee555c2";
export const FCL_P256_VERIFIER_021: Address = "0xA86e0054C51E4894D88762a017ECc5E5235f5DBA";
/** Précompilé P-256 de RIP-7212, actif sur Arbitrum. */
const PRECOMPILE_P256 = 0x0100n;

/** Données d'authentificateur simulées : rpIdHash ‖ drapeaux (UP | UV) ‖ compteur. */
const RP_ID = "phonetok.test";
/** Champs du JSON des données client qui suivent `type` et `challenge`. */
const CHAMPS_CLIENT = '"origin":"https://phonetok.test","crossOrigin":false';

const TUPLE_OP =
  "(address sender, uint256 nonce, bytes initCode, bytes callData, bytes32 accountGasLimits, uint256 preVerificationGas, bytes32 gasFees, bytes paymasterAndData, bytes signature)";

export const ABI_POINT_ENTREE = parseAbi([
  `function handleOps(${TUPLE_OP}[] ops, address beneficiary)`,
  "function getNonce(address sender, uint192 key) view returns (uint256)",
  "event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)",
]);
export const ABI_PAYMASTER = parseAbi([
  `function condensatASigner(${TUPLE_OP} userOp, uint48 validAfter, uint48 validUntil) view returns (bytes32)`,
  "function SIGNATAIRE() view returns (address)",
  "function solde() view returns (uint256)",
]);
const ABI_MODULE = parseAbi([
  `function getOperationHash(${TUPLE_OP} userOp) view returns (bytes32)`,
  "function executeUserOp(address to, uint256 value, bytes data, uint8 operation)",
]);
export const ABI_FABRIQUE = parseAbi([
  "function proxyCreationCode() pure returns (bytes)",
  "function createProxyWithNonce(address singleton, bytes initializer, uint256 saltNonce) returns (address proxy)",
]);
export const ABI_SIGNATAIRE_PARTAGE = parseAbi([
  "function configure((uint256 x, uint256 y, uint176 verifiers) signer)",
  "function getConfiguration(address account) view returns ((uint256 x, uint256 y, uint176 verifiers))",
]);
const ABI_SAFE = parseAbi([
  "function setup(address[] owners, uint256 threshold, address to, bytes data, address fallbackHandler, address paymentToken, uint256 payment, address paymentReceiver)",
]);
const ABI_MODULE_SETUP = parseAbi(["function enableModules(address[] modules)"]);
const ABI_MULTISEND = parseAbi(["function multiSend(bytes transactions)"]);
const ABI_GARDIENS = parseAbi(["function addGuardianWithThreshold(address guardian, uint256 threshold)"]);

export interface ClePublique {
  x: bigint;
  y: bigint;
}

export interface Passkey extends ClePublique {
  /** Clé privée P-256 simulée : en mémoire seulement, jamais écrite. */
  cle: Uint8Array;
}

export interface OperationUtilisateur {
  sender: Address;
  nonce: bigint;
  initCode: Hex;
  callData: Hex;
  accountGasLimits: Hex;
  preVerificationGas: bigint;
  gasFees: Hex;
  paymasterAndData: Hex;
  signature: Hex;
}

// --- Passkey et compte ---

export function nouvellePasskey(): Passkey {
  const cle = p256.utils.randomPrivateKey();
  const publique = p256.getPublicKey(cle, false); // 04 ‖ x ‖ y
  return { cle, x: bytesToBigInt(publique.slice(1, 33)), y: bytesToBigInt(publique.slice(33, 65)) };
}

/** Précompilé RIP-7212 d'abord, vérificateur Solidity FCL en secours. */
export function verificateurs(): bigint {
  return (PRECOMPILE_P256 << 160n) | BigInt(FCL_P256_VERIFIER_021);
}

/**
 * Récupération par gardiens (décision 0015) : module de récupération à activer, gardiens et
 * seuil inscrits dès la création du compte.
 */
export interface Recuperation {
  module: Address;
  gardiens: Address[];
  seuil: number;
}

/**
 * Données d'initialisation du Safe : propriétaire unique = signataire partagé WebAuthn
 * configuré avec la passkey, module 4337 activé et gestionnaire de repli ; en option, module
 * de récupération activé et gardiens inscrits.
 */
export function initialiseur(p: ClePublique, recuperation?: Recuperation): Hex {
  const activerModule = encodeFunctionData({
    abi: ABI_MODULE_SETUP,
    functionName: "enableModules",
    args: [recuperation ? [SAFE_4337_MODULE_030, recuperation.module] : [SAFE_4337_MODULE_030]],
  });
  const configurerPasskey = encodeFunctionData({
    abi: ABI_SIGNATAIRE_PARTAGE,
    functionName: "configure",
    args: [{ x: p.x, y: p.y, verifiers: verificateurs() }],
  });
  // MultiSend : opération (1 = appel délégué) ‖ cible ‖ valeur ‖ longueur ‖ données.
  let transactions = encodePacked(
    ["uint8", "address", "uint256", "uint256", "bytes", "uint8", "address", "uint256", "uint256", "bytes"],
    [
      1, SAFE_MODULE_SETUP_030, 0n, BigInt(size(activerModule)), activerModule,
      1, WEBAUTHN_SHARED_SIGNER_021, 0n, BigInt(size(configurerPasskey)), configurerPasskey,
    ],
  );
  // Gardiens (décision 0015) : appels simples du module, que le MultiSend, exécuté par appel
  // délégué, fait au nom du compte. Le seuil croît avec le nombre de gardiens inscrits.
  for (const [i, gardien] of (recuperation?.gardiens ?? []).entries()) {
    const ajout = encodeFunctionData({
      abi: ABI_GARDIENS,
      functionName: "addGuardianWithThreshold",
      args: [gardien, BigInt(Math.min(i + 1, recuperation!.seuil))],
    });
    transactions = concat([
      transactions,
      encodePacked(["uint8", "address", "uint256", "uint256", "bytes"], [0, recuperation!.module, 0n, BigInt(size(ajout)), ajout]),
    ]);
  }
  return encodeFunctionData({
    abi: ABI_SAFE,
    functionName: "setup",
    args: [
      [WEBAUTHN_SHARED_SIGNER_021],
      1n,
      MULTI_SEND_141,
      encodeFunctionData({ abi: ABI_MULTISEND, functionName: "multiSend", args: [transactions] }),
      SAFE_4337_MODULE_030,
      zeroAddress,
      0n,
      zeroAddress,
    ],
  });
}

/** Adresse du compte, connue avant son déploiement (CREATE2). */
export function adresse(p: ClePublique, sel: bigint, codeProxy: Hex, recuperation?: Recuperation): Address {
  const salt = keccak256(encodePacked(["bytes32", "uint256"], [keccak256(initialiseur(p, recuperation)), sel]));
  return getContractAddress({
    opcode: "CREATE2",
    from: SAFE_PROXY_FACTORY_141,
    salt,
    bytecode: concat([codeProxy, pad(SAFE_L2_141)]),
  });
}

/** Code de création du proxy Safe, lu auprès de la fabrique. */
export async function codeProxy(client: PublicClient): Promise<Hex> {
  return client.readContract({ address: SAFE_PROXY_FACTORY_141, abi: ABI_FABRIQUE, functionName: "proxyCreationCode" });
}

/** Appel de la fabrique qui déploie le compte. */
export function donneesDeploiement(p: ClePublique, sel: bigint, recuperation?: Recuperation): Hex {
  return encodeFunctionData({
    abi: ABI_FABRIQUE,
    functionName: "createProxyWithNonce",
    args: [SAFE_L2_141, initialiseur(p, recuperation), sel],
  });
}

/** `initCode` ERC-4337 : la première opération déploie le compte. */
export function initCode(p: ClePublique, sel: bigint, recuperation?: Recuperation): Hex {
  return concat([SAFE_PROXY_FACTORY_141, donneesDeploiement(p, sel, recuperation)]);
}

// --- Opérations ---

/** Opération non signée : appel simple de `cible` par le compte. */
export function operation(params: {
  compte: Address;
  nonce: bigint;
  codeInit: Hex;
  cible: Address;
  donnees: Hex;
  gazVerification: bigint;
  gazAppel: bigint;
  gazPreVerification: bigint;
  prixMax: bigint;
}): OperationUtilisateur {
  return {
    sender: params.compte,
    nonce: params.nonce,
    initCode: params.codeInit,
    callData: encodeFunctionData({
      abi: ABI_MODULE,
      functionName: "executeUserOp",
      args: [params.cible, 0n, params.donnees, 0],
    }),
    accountGasLimits: pad(toHex((params.gazVerification << 128n) | params.gazAppel), { size: 32 }),
    preVerificationGas: params.gazPreVerification,
    // Pas de pourboire : Arbitrum ne les utilise pas.
    gasFees: pad(toHex(params.prixMax), { size: 32 }),
    paymasterAndData: "0x",
    signature: "0x",
  };
}

/** En-tête de `paymasterAndData` : adresse et limites de gaz du paymaster. */
export function entetePaymaster(paymaster: Address, gazVerification: bigint, gazPostOp: bigint): Hex {
  return encodePacked(["address", "uint128", "uint128"], [paymaster, gazVerification, gazPostOp]);
}

/**
 * Signe l'opération avec la passkey, au format du module Safe 4337 et du signataire
 * WebAuthn propriétaire du compte : le signataire partagé par défaut, le signataire propre à
 * la passkey après une récupération (décision 0015). À appeler en dernier : le condensat
 * couvre `paymasterAndData`.
 */
export async function signerOperation(
  client: PublicClient,
  op: OperationUtilisateur,
  p: Passkey,
  signataire: Address = WEBAUTHN_SHARED_SIGNER_021,
): Promise<Hex> {
  // Le module lit validAfter et validUntil dans les 12 premiers octets de la signature.
  const defi = await client.readContract({
    address: SAFE_4337_MODULE_030,
    abi: ABI_MODULE,
    functionName: "getOperationHash",
    args: [{ ...op, signature: toHex(new Uint8Array(12)) }],
  });
  // validAfter = validUntil = 0 : sans limite de validité.
  return concat([toHex(0, { size: 6 }), toHex(0, { size: 6 }), signatureContrat(signatureWebAuthn(defi, p), signataire)]);
}

/** Assertion WebAuthn simulée sur `defi`, encodée pour la bibliothèque WebAuthn de Safe. */
export function signatureWebAuthn(defi: Hex, p: Passkey): Hex {
  const donneesAuthentificateur = concat([sha256(stringToHex(RP_ID)), "0x05", "0x00000000"]);
  const defiBase64Url = Buffer.from(hexToBytes(defi)).toString("base64url");
  const jsonClient = `{"type":"webauthn.get","challenge":"${defiBase64Url}",${CHAMPS_CLIENT}}`;
  const message = sha256(concat([donneesAuthentificateur, sha256(stringToHex(jsonClient))]));
  // Le condensat est signé tel quel ; s en forme basse (exigée par le vérificateur).
  const sig = p256.sign(hexToBytes(message), p.cle, { lowS: true });
  return encodeAbiParameters(
    [{ type: "bytes" }, { type: "string" }, { type: "uint256" }, { type: "uint256" }],
    [donneesAuthentificateur, CHAMPS_CLIENT, sig.r, sig.s],
  );
}

/** Signature de contrat Safe (v = 0) : r = signataire, s = position, puis l'assertion. */
export function signatureContrat(assertion: Hex, signataire: Address = WEBAUTHN_SHARED_SIGNER_021): Hex {
  return encodePacked(
    ["bytes32", "uint256", "uint8", "uint256", "bytes"],
    [pad(signataire), 65n, 0, BigInt(size(assertion)), assertion],
  );
}

// --- Messages hors chaîne (ERC-1271) ---

/**
 * Condensat que signe réellement la passkey quand le compte signe `condensat` : le
 * gestionnaire de repli du Safe l'enveloppe dans un `SafeMessage` EIP-712 dont le domaine
 * est le compte et la chaîne (décision 0012).
 */
export function messageSafe(condensat: Hex, compte: Address, chaine: number): Hex {
  return hashTypedData({
    domain: { chainId: chaine, verifyingContract: compte },
    types: { SafeMessage: [{ name: "message", type: "bytes" }] },
    primaryType: "SafeMessage",
    message: { message: condensat },
  });
}

/** Signature ERC-1271 du compte sur `condensat`, produite par la passkey. */
export function signerMessage(
  condensat: Hex,
  compte: Address,
  chaine: number,
  p: Passkey,
  signataire: Address = WEBAUTHN_SHARED_SIGNER_021,
): Hex {
  return signatureContrat(signatureWebAuthn(messageSafe(condensat, compte, chaine), p), signataire);
}
