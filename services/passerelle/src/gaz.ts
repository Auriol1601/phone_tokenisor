/**
 * `preVerificationGas` d'une opération soumise par la passerelle (décision 0024 § 4).
 *
 * Le point d'entrée rembourse au bénéficiaire (l'adresse de relais) le gaz qu'il mesure
 * pendant la validation et l'exécution, plus le `preVerificationGas` déclaré par
 * l'opération. Ce dernier doit donc couvrir ce que le point d'entrée ne mesure pas :
 *   - le coût intrinsèque de la transaction (21 000) et celui de ses données (4 par octet
 *     nul, 16 par octet non nul) ;
 *   - sur Arbitrum, la **composante L1** : le prix de la publication des données sur
 *     Ethereum, converti en gaz L2. `NodeInterface.gasEstimateL1Component` l'estime ;
 *   - le surcoût fixe de `handleOps` hors de la boucle mesurée (événement, virement au
 *     bénéficiaire).
 *
 * Mesures sur Arbitrum Sepolia (2026-11-27, deux opérations de 1 476 et 2 948 octets) :
 * le gaz non mesuré valait 21 000 + données + quelques milliers. La composante L1 y est
 * presque nulle (835 gaz pour 2 000 octets) ; elle ne l'est pas sur Arbitrum One.
 */
import { type Address, concat, encodeFunctionData, type Hex, hexToBytes, parseAbi, size, toHex } from "viem";
import type { OperationPackee } from "../../sponsoring/src/regles.ts";

/** Précompilé virtuel d'Arbitrum Nitro, appelable par `eth_call` seulement. */
export const NODE_INTERFACE: Address = "0x00000000000000000000000000000000000000C8";

export const ABI_NODE_INTERFACE = parseAbi([
  "function gasEstimateL1Component(address to, bool contractCreation, bytes data) payable returns (uint64 gasEstimateForL1, uint256 baseFee, uint256 l1BaseFeeEstimate)",
]);

const TUPLE_OP =
  "(address sender, uint256 nonce, bytes initCode, bytes callData, bytes32 accountGasLimits, uint256 preVerificationGas, bytes32 gasFees, bytes paymasterAndData, bytes signature)";

export const ABI_HANDLE_OPS = parseAbi([`function handleOps(${TUPLE_OP}[] ops, address beneficiary)`]);

/** Coût intrinsèque d'une transaction. */
export const GAZ_INTRINSEQUE = 21_000n;
/** Surcoût fixe de `handleOps` non mesuré par le point d'entrée (marge comprise). */
export const SURCOUT_LOT = 5_000n;

/** Gaz des données d'appel : 4 par octet nul, 16 par octet non nul. */
export function gazDonnees(donnees: Hex): bigint {
  let gaz = 0n;
  for (const octet of hexToBytes(donnees)) gaz += octet === 0 ? 4n : 16n;
  return gaz;
}

/** Données de la transaction `handleOps([op], beneficiaire)` : une opération par lot. */
export function donneesLot(op: OperationPackee, beneficiaire: Address): Hex {
  return encodeFunctionData({ abi: ABI_HANDLE_OPS, functionName: "handleOps", args: [[op], beneficiaire] });
}

/** `preVerificationGas` minimal exigé par la passerelle, pour des données de lot exactes. */
export function preVerificationRequise(lot: Hex, gazL1: bigint): bigint {
  return GAZ_INTRINSEQUE + gazDonnees(lot) + gazL1 + SURCOUT_LOT;
}

/** Lecture de la composante L1, par `eth_call` vers `NodeInterface`. */
export type LireGazL1 = (vers: Address, donnees: Hex) => Promise<bigint>;

/**
 * Estimation **côté client**, avant la signature : la signature du compte et celle du
 * sponsoring n'existent pas encore. On les remplace par des octets non nuls de la longueur
 * attendue, on compte chaque octet au prix fort (16) et on prend 25 % de marge sur la
 * composante L1, qui varie avec le prix du gaz d'Ethereum. La passerelle, elle, exige le
 * minimum calculé sur les données exactes : l'estimation le dépasse toujours.
 */
export async function estimerPreVerification(
  op: OperationPackee,
  p: { pointEntree: Address; beneficiaire: Address; longueurSignature: number; longueurPaymasterAndData: number; gazL1: LireGazL1 },
): Promise<bigint> {
  const plein = (n: number): Hex => toHex(new Uint8Array(n).fill(0xff));
  const provisoire: OperationPackee = {
    ...op,
    // La valeur estimée elle-même tient sur quelques octets : on réserve le maximum.
    preVerificationGas: 2n ** 64n - 1n,
    paymasterAndData: p.longueurPaymasterAndData > 0 ? concat([op.paymasterAndData, plein(Math.max(0, p.longueurPaymasterAndData - size(op.paymasterAndData)))]) : "0x",
    signature: plein(p.longueurSignature),
  };
  const lot = donneesLot(provisoire, p.beneficiaire);
  const l1 = await p.gazL1(p.pointEntree, lot);
  return GAZ_INTRINSEQUE + 16n * BigInt(size(lot)) + (l1 * 125n) / 100n + SURCOUT_LOT;
}
