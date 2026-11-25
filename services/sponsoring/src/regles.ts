/**
 * Règles d'acceptation d'une opération ERC-4337 avant sa signature (décision 0021).
 *
 * Le paymaster vérifie déjà sur la chaîne l'appel autorisé (invariant P1) et la signature
 * (P2). Le service refait le contrôle P1 pour ne pas signer en vain, et ajoute ce que le
 * contrat ne peut pas vérifier sans état :
 *   - plafonds de gaz et de prix : le paymaster paie au plus
 *     (gaz total réservé) × maxFeePerGas ; sans plafond, une opération légitime pourrait
 *     réserver un coût démesuré ;
 *   - fabrique du compte : un compte déployé par l'opération doit l'être par la fabrique
 *     Safe v1.4.1 (décision 0007) ;
 *   - `paymasterAndData` limité à l'en-tête du paymaster attendu : la fenêtre et la
 *     signature sont ajoutées par le service.
 */
import {
  type Address,
  decodeAbiParameters,
  decodeFunctionData,
  encodeAbiParameters,
  getAddress,
  hashTypedData,
  type Hex,
  hexToBigInt,
  isAddressEqual,
  isHex,
  keccak256,
  parseAbi,
  parseAbiParameters,
  size,
  slice,
} from "viem";

/** Fabrique de proxys Safe v1.4.1, mêmes adresses sur toutes les chaînes (décision 0007). */
export const FABRIQUE_SAFE_141: Address = "0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67";

/** `executeUserOp` et sa variante, module Safe 4337 v0.3.0 (comme `PaymasterRegistre`). */
const EXECUTE_USER_OP = "0x7bb37428";
const EXECUTE_USER_OP_WITH_ERROR_STRING = "0x541d63c8";

export const ABI_REGISTRE_SPONSORISE = parseAbi([
  "function emettre(address destinataire, bytes32 hmacImei, string cid) returns (uint256)",
  "function transferFrom(address from, address to, uint256 tokenId)",
  "function modifierStatut(uint256 idJeton, uint8 nouveau)",
  "function detruire(uint256 idJeton)",
]);

export const STATUT = { actif: 0, vole: 1, perdu: 2 } as const;

/** Opération ERC-4337 v0.7 au format « packed », telle que la reçoit le point d'entrée. */
export interface OperationPackee {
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

export interface Plafonds {
  /** Gaz de validation du compte, sans et avec déploiement. */
  validation: bigint;
  validationDeploiement: bigint;
  appel: bigint;
  preVerification: bigint;
  /** Gaz de validation du paymaster (≈ 19 000 mesurés, décision 0007). */
  paymaster: bigint;
  /** `maxFeePerGas` ≤ facteur × prix de base courant. */
  facteurPrix: bigint;
  /** Coût maximal réservé par opération, en wei. */
  coutOperation: bigint;
}

export const PLAFONDS_PAR_DEFAUT: Plafonds = {
  validation: 400_000n,
  validationDeploiement: 1_000_000n,
  appel: 300_000n,
  preVerification: 150_000n,
  paymaster: 60_000n,
  facteurPrix: 4n,
  coutOperation: 500_000_000_000_000n, // 0,0005 ETH
};

export type Fonction = "emettre" | "transferFrom" | "modifierStatut" | "detruire";

export interface AppelAnalyse {
  fonction: Fonction;
  /** Appel interne au registre (pour la simulation depuis le compte). */
  donnees: Hex;
  jeton?: bigint;
  statutVise?: number;
  deploiement: boolean;
  gazPaymaster: bigint;
  gazPostOp: bigint;
  /** Coût maximal que le paymaster peut avoir à payer, en wei. */
  coutMax: bigint;
}

export type Analyse = { ok: true; appel: AppelAnalyse } | { ok: false; code: number; erreur: string };

const refus = (erreur: string, code = 422): Analyse => ({ ok: false, code, erreur });

/** Lit une opération reçue en JSON (champs hexadécimaux) ; `null` si mal formée. */
export function lireOperation(brut: unknown): OperationPackee | null {
  if (typeof brut !== "object" || brut === null) return null;
  const o = brut as Record<string, unknown>;
  // Quantités (nonce, preVerificationGas) : longueur impaire admise, comme en JSON-RPC (« 0x7 »).
  const hex = (n: string, octets?: number, quantite = false): Hex | null => {
    const v = o[n];
    if (typeof v !== "string" || !isHex(v, { strict: true }) || (!quantite && v.length % 2 !== 0)) return null;
    if (octets !== undefined && size(v) !== octets) return null;
    return v;
  };
  const champs = {
    sender: hex("sender", 20),
    nonce: hex("nonce", undefined, true),
    initCode: hex("initCode"),
    callData: hex("callData"),
    accountGasLimits: hex("accountGasLimits", 32),
    preVerificationGas: hex("preVerificationGas", undefined, true),
    gasFees: hex("gasFees", 32),
    paymasterAndData: hex("paymasterAndData"),
    signature: hex("signature") ?? "0x",
  };
  if (Object.values(champs).some((v) => v === null)) return null;
  if (champs.nonce!.length > 66 || champs.preVerificationGas!.length > 66) return null;
  return {
    sender: getAddress(champs.sender!),
    nonce: hexToBigInt(champs.nonce!),
    initCode: champs.initCode!,
    callData: champs.callData!,
    accountGasLimits: champs.accountGasLimits!,
    preVerificationGas: hexToBigInt(champs.preVerificationGas!),
    gasFees: champs.gasFees!,
    paymasterAndData: champs.paymasterAndData!,
    signature: champs.signature,
  };
}

/** Deux `uint128` concaténés dans un `bytes32` (haut, bas). */
function deuxUint128(v: Hex): [bigint, bigint] {
  return [hexToBigInt(slice(v, 0, 16)), hexToBigInt(slice(v, 16, 32))];
}

/**
 * Analyse l'opération : appel autorisé (P1), en-tête du paymaster, fabrique, plafonds.
 * `prixDeBase` : prix de base du dernier bloc, en wei.
 */
export function analyser(op: OperationPackee, paymaster: Address, registre: Address, prixDeBase: bigint, p: Plafonds): Analyse {
  // En-tête du paymaster : adresse ‖ gaz de validation (16) ‖ gaz de postOp (16), rien d'autre.
  if (size(op.paymasterAndData) !== 52) return refus("paymasterAndData : en-tête du paymaster seul attendu (52 octets)", 400);
  if (!isAddressEqual(slice(op.paymasterAndData, 0, 20), paymaster)) return refus("paymasterAndData : autre paymaster");
  const gazPaymaster = hexToBigInt(slice(op.paymasterAndData, 20, 36));
  const gazPostOp = hexToBigInt(slice(op.paymasterAndData, 36, 52));
  if (gazPaymaster > p.paymaster) return refus("gaz de validation du paymaster au-delà du plafond");
  // PaymasterRegistre ne renvoie pas de contexte : le point d'entrée n'appelle jamais postOp.
  if (gazPostOp !== 0n) return refus("gaz de postOp non nul : inutile pour ce paymaster");

  // Appel : executeUserOp(to, value, data, operation) du module Safe 4337 vers le registre.
  if (size(op.callData) < 4) return refus("callData trop court");
  const selecteur = slice(op.callData, 0, 4);
  if (selecteur !== EXECUTE_USER_OP && selecteur !== EXECUTE_USER_OP_WITH_ERROR_STRING) {
    return refus("appel non sponsorisé : executeUserOp du module Safe 4337 attendu");
  }
  let cible: Address, valeur: bigint, donnees: Hex, operation: number;
  try {
    [cible, valeur, donnees, operation] = decodeAbiParameters(parseAbiParameters("address, uint256, bytes, uint8"), slice(op.callData, 4));
  } catch {
    return refus("callData illisible", 400);
  }
  if (!isAddressEqual(cible, registre)) return refus("appel non sponsorisé : la cible n'est pas le registre");
  if (valeur !== 0n) return refus("appel non sponsorisé : valeur non nulle");
  if (operation !== 0) return refus("appel non sponsorisé : appel délégué");
  let appel;
  try {
    appel = decodeFunctionData({ abi: ABI_REGISTRE_SPONSORISE, data: donnees });
  } catch {
    return refus("appel non sponsorisé : fonction du registre non sponsorisée");
  }

  // Déploiement du compte : fabrique Safe v1.4.1 seulement.
  const deploiement = op.initCode !== "0x";
  if (deploiement && (size(op.initCode) < 20 || !isAddressEqual(slice(op.initCode, 0, 20), FABRIQUE_SAFE_141))) {
    return refus("déploiement du compte : fabrique Safe v1.4.1 attendue");
  }

  // Plafonds de gaz et de prix.
  const [gazValidation, gazAppel] = deuxUint128(op.accountGasLimits);
  const [prioriteMax, prixMax] = deuxUint128(op.gasFees);
  if (gazValidation > (deploiement ? p.validationDeploiement : p.validation)) return refus("gaz de validation du compte au-delà du plafond");
  if (gazAppel > p.appel) return refus("gaz d'exécution au-delà du plafond");
  if (op.preVerificationGas > p.preVerification) return refus("gaz de pré-vérification au-delà du plafond");
  if (prioriteMax > prixMax) return refus("maxPriorityFeePerGas supérieur à maxFeePerGas");
  if (prixMax > prixDeBase * p.facteurPrix) return refus(`maxFeePerGas au-delà de ${p.facteurPrix} fois le prix de base`);
  const coutMax = (gazValidation + gazAppel + gazPaymaster + gazPostOp + op.preVerificationGas) * prixMax;
  if (coutMax > p.coutOperation) return refus("coût maximal de l'opération au-delà du plafond");

  const base = { donnees, deploiement, gazPaymaster, gazPostOp, coutMax };
  switch (appel.functionName) {
    case "emettre":
      return { ok: true, appel: { fonction: "emettre", ...base } };
    case "transferFrom":
      return { ok: true, appel: { fonction: "transferFrom", jeton: appel.args[2], ...base } };
    case "modifierStatut":
      return { ok: true, appel: { fonction: "modifierStatut", jeton: appel.args[0], statutVise: appel.args[1], ...base } };
    case "detruire":
      return { ok: true, appel: { fonction: "detruire", jeton: appel.args[0], ...base } };
  }
}

/**
 * Condensat EIP-712 que signe le service : `_signableUserOpHash` de `PaymasterSigner`
 * d'OpenZeppelin 5.7, domaine « PaymasterRegistre », version « 1 ». Calculé ici, sans
 * faire confiance au nœud ; le test sur la chaîne le compare à `condensatASigner`.
 */
export function condensat(
  op: OperationPackee,
  paymaster: Address,
  chainId: number,
  validAfter: number,
  validUntil: number,
): Hex {
  return hashTypedData({
    domain: { name: "PaymasterRegistre", version: "1", chainId, verifyingContract: paymaster },
    primaryType: "UserOperationRequest",
    types: {
      UserOperationRequest: [
        { name: "sender", type: "address" },
        { name: "nonce", type: "uint256" },
        { name: "initCode", type: "bytes" },
        { name: "callData", type: "bytes" },
        { name: "accountGasLimits", type: "bytes32" },
        { name: "preVerificationGas", type: "uint256" },
        { name: "gasFees", type: "bytes32" },
        { name: "paymasterVerificationGasLimit", type: "uint256" },
        { name: "paymasterPostOpGasLimit", type: "uint256" },
        { name: "validAfter", type: "uint48" },
        { name: "validUntil", type: "uint48" },
      ],
    },
    message: {
      sender: op.sender,
      nonce: op.nonce,
      initCode: op.initCode,
      callData: op.callData,
      accountGasLimits: op.accountGasLimits,
      preVerificationGas: op.preVerificationGas,
      gasFees: op.gasFees,
      paymasterVerificationGasLimit: hexToBigInt(slice(op.paymasterAndData, 20, 36)),
      paymasterPostOpGasLimit: hexToBigInt(slice(op.paymasterAndData, 36, 52)),
      validAfter,
      validUntil,
    },
  });
}

/** Point d'entrée ERC-4337 v0.7, même adresse sur toutes les chaînes. */
export const POINT_ENTREE_V07: Address = "0x0000000071727De22E5E9d8BAf0edAc6f37da032";

/**
 * `userOpHash` de l'opération, identique à `EntryPoint.getUserOpHash` v0.7 : il couvre
 * `paymasterAndData` complet (signature du service comprise) mais pas la signature du
 * compte. Il est donc connu dès la signature du service, et c'est lui que le point d'entrée
 * publie dans `UserOperationEvent`. Le veilleur rapproche ainsi chaque dépense du
 * paymaster d'une ligne « signee » du journal.
 */
export function hashOperation(op: OperationPackee, paymasterAndData: Hex, pointEntree: Address, chainId: number): Hex {
  const interne = keccak256(
    encodeAbiParameters(parseAbiParameters("address, uint256, bytes32, bytes32, bytes32, uint256, bytes32, bytes32"), [
      op.sender,
      op.nonce,
      keccak256(op.initCode),
      keccak256(op.callData),
      op.accountGasLimits,
      op.preVerificationGas,
      op.gasFees,
      keccak256(paymasterAndData),
    ]),
  );
  return keccak256(encodeAbiParameters(parseAbiParameters("bytes32, address, uint256"), [interne, pointEntree, BigInt(chainId)]));
}
