/**
 * Opérations ERC-4337 reçues par le bundler de la passerelle (décision 0024 § 3).
 *
 * Format : celui de l'API JSON-RPC des bundlers pour le point d'entrée v0.7 (ERC-7769),
 * champs « dépliés » (`factory`, `callGasLimit`, `paymaster`…). Une application parle donc
 * à la passerelle comme à n'importe quel bundler, et peut en changer par une URL (0007).
 *
 * Règles, avant toute simulation :
 *   - paymaster : **le nôtre** (opération sponsorisée par le service de 0021) ou **aucun**
 *     (le compte paie lui-même, mode de repli de 0004). Un autre paymaster est refusé : la
 *     passerelle ne sert pas de bundler à des tiers ;
 *   - prix : `maxFeePerGas` au moins égal au prix de base courant, sinon le relais ne
 *     serait pas remboursé du gaz qu'il avance ;
 *   - plafonds de gaz : une opération ne doit pas immobiliser une transaction démesurée ;
 *   - `preVerificationGas` suffisant (gaz.ts), vérifié par l'appelant sur les données du lot.
 */
import {
  type Address,
  concat,
  decodeErrorResult,
  getAddress,
  type Hex,
  hexToBigInt,
  isAddressEqual,
  isHex,
  pad,
  parseAbi,
  size,
  slice,
  toHex,
} from "viem";
import type { OperationPackee } from "../../sponsoring/src/regles.ts";

export type { OperationPackee };

/** Codes d'erreur de l'API des bundlers (ERC-7769). */
export const ERREURS = {
  parametres: -32602,
  compte: -32500,
  paymaster: -32501,
  paymasterRefuse: -32504,
  limite: -32005,
  methode: -32601,
  interne: -32603,
} as const;

export interface Plafonds {
  validation: bigint;
  appel: bigint;
  preVerification: bigint;
  paymasterValidation: bigint;
  paymasterPostOp: bigint;
  /** Somme des limites de l'opération (bornée par celle de la transaction). */
  total: bigint;
  /** `maxFeePerGas` ≤ facteur × prix de base : au-delà, l'opération est sans doute fautive. */
  facteurPrix: bigint;
}

export const PLAFONDS_PAR_DEFAUT: Plafonds = {
  validation: 1_500_000n,
  appel: 1_000_000n,
  preVerification: 300_000n,
  paymasterValidation: 200_000n,
  paymasterPostOp: 200_000n,
  total: 3_000_000n,
  facteurPrix: 10n,
};

type Refus = { ok: false; code: number; message: string };
const refus = (code: number, message: string): Refus => ({ ok: false, code, message });

const QUANTITE = /^0x(0|[1-9a-f][0-9a-f]*)$/i;

/**
 * Lit une opération au format JSON-RPC v0.7 et la remet au format « packed » du point
 * d'entrée. `null` si un champ manque ou est mal formé.
 */
export function lireOperationRpc(brut: unknown): OperationPackee | null {
  if (typeof brut !== "object" || brut === null || Array.isArray(brut)) return null;
  const o = brut as Record<string, unknown>;
  const octets = (n: string, taille?: number, facultatif = false): Hex | null | undefined => {
    const v = o[n];
    if (v === undefined || v === null) return facultatif ? undefined : null;
    if (typeof v !== "string" || !isHex(v, { strict: true }) || v.length % 2 !== 0) return null;
    if (taille !== undefined && size(v) !== taille) return null;
    return v;
  };
  const quantite = (n: string, facultatif = false): bigint | null | undefined => {
    const v = o[n];
    if (v === undefined || v === null) return facultatif ? undefined : null;
    if (typeof v !== "string" || !QUANTITE.test(v) || v.length > 66) return null;
    return hexToBigInt(v as Hex);
  };
  const sender = octets("sender", 20);
  const callData = octets("callData");
  const signature = octets("signature");
  const factory = octets("factory", 20, true);
  const factoryData = octets("factoryData", undefined, true);
  const paymaster = octets("paymaster", 20, true);
  const paymasterData = octets("paymasterData", undefined, true);
  const nonce = quantite("nonce");
  const callGasLimit = quantite("callGasLimit");
  const verificationGasLimit = quantite("verificationGasLimit");
  const preVerificationGas = quantite("preVerificationGas");
  const maxFeePerGas = quantite("maxFeePerGas");
  const maxPriorityFeePerGas = quantite("maxPriorityFeePerGas");
  const pmValidation = quantite("paymasterVerificationGasLimit", true);
  const pmPostOp = quantite("paymasterPostOpGasLimit", true);
  for (const v of [sender, callData, signature, nonce, callGasLimit, verificationGasLimit, preVerificationGas, maxFeePerGas, maxPriorityFeePerGas]) {
    if (v === null || v === undefined) return null;
  }
  if ([factory, factoryData, paymaster, paymasterData, pmValidation, pmPostOp].some((v) => v === null)) return null;
  const max128 = 2n ** 128n;
  for (const v of [callGasLimit!, verificationGasLimit!, maxFeePerGas!, maxPriorityFeePerGas!, pmValidation ?? 0n, pmPostOp ?? 0n]) {
    if (v >= max128) return null;
  }
  // Une fabrique va avec ses données ; un paymaster avec ses deux limites de gaz.
  if (!factory && factoryData && factoryData !== "0x") return null;
  if (paymaster && (pmValidation === undefined || pmPostOp === undefined)) return null;
  if (!paymaster && ((paymasterData && paymasterData !== "0x") || pmValidation || pmPostOp)) return null;
  const u128 = (v: bigint) => pad(toHex(v), { size: 16 });
  return {
    sender: getAddress(sender!),
    nonce: nonce!,
    initCode: factory ? concat([factory, factoryData ?? "0x"]) : "0x",
    callData: callData!,
    accountGasLimits: concat([u128(verificationGasLimit!), u128(callGasLimit!)]),
    preVerificationGas: preVerificationGas!,
    gasFees: concat([u128(maxPriorityFeePerGas!), u128(maxFeePerGas!)]),
    paymasterAndData: paymaster ? concat([paymaster, u128(pmValidation!), u128(pmPostOp!), paymasterData ?? "0x"]) : "0x",
    signature: signature!,
  };
}

/** Champs dépliés d'une opération « packed » (pour les contrôles et les reçus). */
export function deplier(op: OperationPackee) {
  const deux = (v: Hex): [bigint, bigint] => [hexToBigInt(slice(v, 0, 16)), hexToBigInt(slice(v, 16, 32))];
  const [verificationGasLimit, callGasLimit] = deux(op.accountGasLimits);
  const [maxPriorityFeePerGas, maxFeePerGas] = deux(op.gasFees);
  const avecPaymaster = size(op.paymasterAndData) >= 52;
  return {
    sender: op.sender,
    nonce: op.nonce,
    factory: size(op.initCode) >= 20 ? getAddress(slice(op.initCode, 0, 20)) : undefined,
    factoryData: size(op.initCode) > 20 ? slice(op.initCode, 20) : undefined,
    callData: op.callData,
    callGasLimit,
    verificationGasLimit,
    preVerificationGas: op.preVerificationGas,
    maxFeePerGas,
    maxPriorityFeePerGas,
    paymaster: avecPaymaster ? getAddress(slice(op.paymasterAndData, 0, 20)) : undefined,
    paymasterVerificationGasLimit: avecPaymaster ? hexToBigInt(slice(op.paymasterAndData, 20, 36)) : 0n,
    paymasterPostOpGasLimit: avecPaymaster ? hexToBigInt(slice(op.paymasterAndData, 36, 52)) : 0n,
    paymasterData: size(op.paymasterAndData) > 52 ? slice(op.paymasterAndData, 52) : undefined,
    signature: op.signature,
  };
}

/** L'opération au format JSON-RPC v0.7 (client de la passerelle, ou de tout bundler). */
export function versRpc(op: OperationPackee): Record<string, Hex> {
  const d = deplier(op);
  const q = (v: bigint) => toHex(v);
  return {
    sender: d.sender,
    nonce: q(d.nonce),
    ...(d.factory ? { factory: d.factory, factoryData: d.factoryData ?? "0x" } : {}),
    callData: d.callData,
    callGasLimit: q(d.callGasLimit),
    verificationGasLimit: q(d.verificationGasLimit),
    preVerificationGas: q(d.preVerificationGas),
    maxFeePerGas: q(d.maxFeePerGas),
    maxPriorityFeePerGas: q(d.maxPriorityFeePerGas),
    ...(d.paymaster
      ? {
          paymaster: d.paymaster,
          paymasterVerificationGasLimit: q(d.paymasterVerificationGasLimit),
          paymasterPostOpGasLimit: q(d.paymasterPostOpGasLimit),
          paymasterData: d.paymasterData ?? "0x",
        }
      : {}),
    signature: d.signature,
  };
}

export type ModePaiement = "sponsorisee" | "compte";

/** Règles de la passerelle avant simulation. `prixDeBase` : prix de base du dernier bloc. */
export function analyserOperation(
  op: OperationPackee,
  ctx: { paymaster: Address; prixDeBase: bigint; plafonds: Plafonds },
): { ok: true; mode: ModePaiement; prixMax: bigint; gazTotal: bigint } | Refus {
  const d = deplier(op);
  const p = ctx.plafonds;
  if (size(op.paymasterAndData) > 0 && size(op.paymasterAndData) < 52) return refus(ERREURS.parametres, "paymasterAndData tronqué");
  let mode: ModePaiement = "compte";
  if (d.paymaster) {
    if (!isAddressEqual(d.paymaster, ctx.paymaster)) {
      return refus(ERREURS.paymasterRefuse, "paymaster non accepté : seul le paymaster de l'éditeur, ou aucun (le compte paie)");
    }
    mode = "sponsorisee";
  }
  if (d.maxPriorityFeePerGas > d.maxFeePerGas) return refus(ERREURS.parametres, "maxPriorityFeePerGas supérieur à maxFeePerGas");
  if (d.maxFeePerGas < ctx.prixDeBase) {
    return refus(ERREURS.parametres, `maxFeePerGas inférieur au prix de base (${ctx.prixDeBase} wei) : le relais ne serait pas remboursé`);
  }
  if (ctx.prixDeBase > 0n && d.maxFeePerGas > ctx.prixDeBase * p.facteurPrix) {
    return refus(ERREURS.parametres, `maxFeePerGas au-delà de ${p.facteurPrix} fois le prix de base`);
  }
  const limites: [bigint, bigint, string][] = [
    [d.verificationGasLimit, p.validation, "verificationGasLimit"],
    [d.callGasLimit, p.appel, "callGasLimit"],
    [d.preVerificationGas, p.preVerification, "preVerificationGas"],
    [d.paymasterVerificationGasLimit, p.paymasterValidation, "paymasterVerificationGasLimit"],
    [d.paymasterPostOpGasLimit, p.paymasterPostOp, "paymasterPostOpGasLimit"],
  ];
  for (const [valeur, plafond, nom] of limites) {
    if (valeur > plafond) return refus(ERREURS.parametres, `${nom} au-delà du plafond de la passerelle (${plafond})`);
  }
  const gazTotal = d.verificationGasLimit + d.callGasLimit + d.preVerificationGas + d.paymasterVerificationGasLimit + d.paymasterPostOpGasLimit;
  if (gazTotal > p.total) return refus(ERREURS.parametres, `gaz total de l'opération au-delà de ${p.total}`);
  return { ok: true, mode, prixMax: d.maxFeePerGas, gazTotal };
}

// ---------------------------------------------------------------------------
// Point d'entrée v0.7 : événements et erreurs
// ---------------------------------------------------------------------------

export const ABI_EVENEMENTS_POINT_ENTREE = parseAbi([
  "event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)",
  "event UserOperationRevertReason(bytes32 indexed userOpHash, address indexed sender, uint256 nonce, bytes revertReason)",
]);

const ABI_ERREURS_POINT_ENTREE = parseAbi([
  "error FailedOp(uint256 opIndex, string reason)",
  "error FailedOpWithRevert(uint256 opIndex, string reason, bytes inner)",
  "error Error(string message)",
]);

/**
 * Motif d'un refus de `handleOps` en simulation. Les codes `AA3x` et `AA4x` désignent le
 * paymaster ; les autres, le compte ou la fabrique.
 */
export function motifEchec(donnees: Hex | undefined, message: string): { code: number; message: string } {
  if (donnees && donnees !== "0x") {
    try {
      const e = decodeErrorResult({ abi: ABI_ERREURS_POINT_ENTREE, data: donnees });
      const raison = e.errorName === "Error" ? String(e.args[0]) : String(e.args[1]);
      const code = /^AA[34]/.test(raison) ? ERREURS.paymaster : ERREURS.compte;
      return { code, message: `refusée par le point d'entrée : ${raison}` };
    } catch {
      return { code: ERREURS.compte, message: `refusée en simulation (${slice(donnees, 0, Math.min(4, size(donnees)))})` };
    }
  }
  return { code: ERREURS.compte, message: `refusée en simulation : ${message.split("\n")[0]}` };
}
