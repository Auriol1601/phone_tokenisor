/** Opérations fictives et chaîne simulée pour les tests du service de sponsoring. */
import { type Address, concat, encodeAbiParameters, encodeFunctionData, type Hex, parseAbiParameters, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { FABRIQUE_SAFE_141, ABI_REGISTRE_SPONSORISE, type OperationPackee } from "../src/regles.ts";
import type { Signataire } from "../src/signature.ts";
import type { Chaine } from "../src/sponsoring.ts";

export const PAYMASTER: Address = "0x00000000000000000000000000000000000fa7e1";
export const REGISTRE: Address = "0x43bb930C544036027269B5Fb706b0088389D3524";
export const COMPTE: Address = "0x00000000000000000000000000000000c0ffee01";
export const PRIX_DE_BASE = 20_000_000n; // 0,02 gwei

export const u128 = (haut: bigint, bas: bigint): Hex => concat([toHex(haut, { size: 16 }), toHex(bas, { size: 16 })]);

export function appelRegistre(donnees: Hex, o: { cible?: Address; valeur?: bigint; operation?: number; selecteur?: Hex } = {}): Hex {
  return concat([
    o.selecteur ?? "0x7bb37428",
    encodeAbiParameters(parseAbiParameters("address, uint256, bytes, uint8"), [o.cible ?? REGISTRE, o.valeur ?? 0n, donnees, o.operation ?? 0]),
  ]);
}

export const transfert = (jeton: bigint, de: Address = COMPTE): Hex =>
  encodeFunctionData({ abi: ABI_REGISTRE_SPONSORISE, functionName: "transferFrom", args: [de, "0x00000000000000000000000000000000000b0b01", jeton] });
export const statut = (jeton: bigint, s: number): Hex =>
  encodeFunctionData({ abi: ABI_REGISTRE_SPONSORISE, functionName: "modifierStatut", args: [jeton, s] });
export const emission = (): Hex =>
  encodeFunctionData({ abi: ABI_REGISTRE_SPONSORISE, functionName: "emettre", args: [COMPTE, `0x${"aa".repeat(32)}`, "bafyfictif"] });

export function operation(donnees: Hex, o: Partial<OperationPackee> = {}): OperationPackee {
  return {
    sender: COMPTE,
    nonce: 0n,
    initCode: "0x",
    callData: appelRegistre(donnees),
    accountGasLimits: u128(300_000n, 100_000n),
    preVerificationGas: 60_000n,
    gasFees: u128(0n, PRIX_DE_BASE * 3n),
    paymasterAndData: concat([PAYMASTER, toHex(30_000n, { size: 16 }), toHex(0n, { size: 16 })]),
    signature: "0x",
    ...o,
  };
}

export const initCodeSafe = (): Hex => concat([FABRIQUE_SAFE_141, "0x1688f0b9"]);

/** Forme JSON reçue par le service (bigint en hexadécimal). */
export function json(op: OperationPackee): Record<string, string> {
  return { ...op, nonce: toHex(op.nonce), preVerificationGas: toHex(op.preVerificationGas) };
}

export class ChaineSimulee implements Chaine {
  chainId = 421614;
  deployes = new Set<string>([COMPTE.toLowerCase()]);
  appelReussit = true;
  async prixDeBase() {
    return PRIX_DE_BASE;
  }
  async aDuCode(a: Address) {
    return this.deployes.has(a.toLowerCase());
  }
  async simuler() {
    return this.appelReussit;
  }
}

/** Signataire logiciel, pour les tests seulement (le service exige un coffre). */
export function signataireLogiciel(cle: Hex): Signataire {
  const compte = privateKeyToAccount(cle);
  return { adresse: compte.address, description: "logiciel (test)", signer: (hash) => compte.sign({ hash }) };
}
