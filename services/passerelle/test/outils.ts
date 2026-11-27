/**
 * Outils des tests : chaîne simulée, signataire jetable (clé en mémoire, à la place du
 * coffre), opération type.
 */
import { type Address, concat, type Hex, keccak256, pad, parseTransaction, recoverTransactionAddress, toHex, type TransactionReceipt, zeroHash } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { Signataire } from "../../sponsoring/src/signature.ts";
import type { OperationPackee } from "../../sponsoring/src/regles.ts";
import type { Chaine, Simulation } from "../src/chaine.ts";

export const POINT_ENTREE: Address = "0x0000000071727De22E5E9d8BAf0edAc6f37da032";
export const PAYMASTER: Address = "0x2de295354D80E7045b5BCbbc96D4622Aff8DDcC2";
export const COMPTE: Address = "0x1111111111111111111111111111111111111111";

export function signataireJetable(): Signataire & { cle: Hex } {
  const cle = generatePrivateKey();
  const compte = privateKeyToAccount(cle);
  return { adresse: compte.address, description: "clé jetable (test)", cle, signer: (h: Hex) => compte.sign({ hash: h }) };
}

/** Opération sponsorisée type : en-tête du paymaster, fenêtre et signature du service (fictives). */
export function operationType(p: { paymaster?: Address | null; prixMax?: bigint; preVerification?: bigint } = {}): OperationPackee {
  const u128 = (v: bigint) => pad(toHex(v), { size: 16 });
  const paymaster = p.paymaster === undefined ? PAYMASTER : p.paymaster;
  return {
    sender: COMPTE,
    nonce: 3n,
    initCode: "0x",
    callData: concat(["0x7bb37428", pad("0x43bb930C544036027269B5Fb706b0088389D3524"), zeroHash, pad("0x80"), zeroHash, zeroHash]),
    accountGasLimits: concat([u128(300_000n), u128(100_000n)]),
    preVerificationGas: p.preVerification ?? 90_000n,
    gasFees: concat([u128(0n), u128(p.prixMax ?? 60_000_000n)]),
    paymasterAndData: paymaster ? concat([paymaster, u128(30_000n), u128(0n), "0x000000000000", "0x0000692a4c58", `0x${"ab".repeat(65)}`]) : "0x",
    signature: `0x${"cd".repeat(400)}`,
  };
}

export interface Diffusee {
  brute: Hex;
  nonce: number;
  de: Address;
  vers: Address | null | undefined;
  donnees: Hex | undefined;
  gaz: bigint;
  prixMax: bigint;
}

/** Chaîne simulée : tout est réglable, tout ce qui est diffusé est conservé. */
export class ChaineFactice implements Chaine {
  readonly chainId = 421614;
  base = 20_000_000n;
  l1 = 1_000n;
  estimation = 200_000n;
  simulation: (vers: Address, donnees: Hex) => Simulation = () => ({ ok: true, retour: "0x" });
  nonceNoeud = 7;
  refusDiffusion: string | null = null;
  diffusees: Diffusee[] = [];
  recus = new Map<Hex, TransactionReceipt>();
  cles = new Map<string, Hex>();
  journaux: Awaited<ReturnType<Chaine["journauxOperation"]>> = [];

  async prixDeBase() {
    return this.base;
  }
  async gazL1() {
    return this.l1;
  }
  async simuler(_depuis: Address, vers: Address, donnees: Hex) {
    return this.simulation(vers, donnees);
  }
  async estimerGaz() {
    return this.estimation;
  }
  async nonce() {
    return this.nonceNoeud;
  }
  async diffuser(brute: Hex) {
    if (this.refusDiffusion) {
      const m = this.refusDiffusion;
      this.refusDiffusion = null;
      throw new Error(m);
    }
    const t = parseTransaction(brute);
    const de = await recoverTransactionAddress({ serializedTransaction: brute as never });
    this.diffusees.push({ brute, nonce: t.nonce!, de, vers: t.to, donnees: t.data, gaz: t.gas!, prixMax: t.maxFeePerGas! });
    return keccak256(brute);
  }
  async recu(hash: Hex) {
    return this.recus.get(hash) ?? null;
  }
  async solde() {
    return 10n ** 16n;
  }
  async cleRevendeur(_registre: Address, revendeur: Address) {
    return this.cles.get(revendeur.toLowerCase()) ?? "0x";
  }
  async journauxOperation() {
    return this.journaux;
  }
}

export const maintenantFixe = () => 1_795_000_000;
