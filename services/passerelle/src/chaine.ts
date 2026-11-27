/**
 * Accès à la chaîne de la passerelle (phase 1 : Arbitrum Sepolia seulement). L'interface
 * `Chaine` permet d'éprouver le bundler et le relais sans nœud (tests).
 */
import {
  type Address,
  BaseError,
  createPublicClient,
  decodeFunctionResult,
  encodeFunctionData,
  type Hex,
  http,
  type Log,
  parseAbi,
  parseAbiItem,
  type TransactionReceipt,
} from "viem";
import { arbitrumSepolia } from "viem/chains";
import { ABI_NODE_INTERFACE, NODE_INTERFACE } from "./gaz.ts";

export type Simulation = { ok: true; retour: Hex } | { ok: false; donnees?: Hex; message: string };

export interface Chaine {
  readonly chainId: number;
  prixDeBase(): Promise<bigint>;
  gazL1(vers: Address, donnees: Hex): Promise<bigint>;
  /** `eth_call` depuis `depuis` : rien n'est écrit. */
  simuler(depuis: Address, vers: Address, donnees: Hex): Promise<Simulation>;
  estimerGaz(depuis: Address, vers: Address, donnees: Hex): Promise<bigint>;
  /** Nonce « pending » de l'adresse. */
  nonce(adresse: Address): Promise<number>;
  diffuser(transaction: Hex): Promise<Hex>;
  recu(hash: Hex): Promise<TransactionReceipt | null>;
  solde(adresse: Address): Promise<bigint>;
  cleRevendeur(registre: Address, revendeur: Address): Promise<Hex>;
  /** Journaux `UserOperationEvent` du point d'entrée pour ce `userOpHash`, sur les derniers blocs. */
  journauxOperation(pointEntree: Address, userOpHash: Hex): Promise<Log[]>;
}

const EVENEMENT_OPERATION = parseAbiItem(
  "event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)",
);

export const ABI_LECTURES = parseAbi([
  "function SIGNATAIRE() view returns (address)",
  "function REGISTRE() view returns (address)",
  "function ENTRY_POINT() view returns (address)",
  "function owner() view returns (address)",
  "function cleRevendeur(address revendeur) view returns (bytes)",
  "function hasRole(bytes32 role, address compte) view returns (bool)",
  "function REVENDEUR() view returns (bytes32)",
]);

/** Données de retour d'un appel refusé, si le nœud les rend. */
function donneesDeRefus(e: unknown): Hex | undefined {
  if (!(e instanceof BaseError)) return undefined;
  const trouve = e.walk((x) => typeof (x as { data?: unknown }).data === "string") as { data?: Hex } | null;
  return trouve?.data;
}

export class ChaineViem implements Chaine {
  readonly chainId = arbitrumSepolia.id;
  readonly client;

  constructor(urlNoeud: string) {
    this.client = createPublicClient({ chain: arbitrumSepolia, transport: http(urlNoeud, { retryCount: 2 }) });
  }

  /** Refuse un nœud qui n'est pas Arbitrum Sepolia (phase 1 : jamais Arbitrum One). */
  async verifier(): Promise<void> {
    const id = await this.client.getChainId();
    if (id !== this.chainId) throw new Error(`chaîne ${id} refusée : Arbitrum Sepolia attendu`);
  }

  async prixDeBase(): Promise<bigint> {
    return (await this.client.getBlock()).baseFeePerGas ?? 0n;
  }

  async gazL1(vers: Address, donnees: Hex): Promise<bigint> {
    const { data } = await this.client.call({
      to: NODE_INTERFACE,
      data: encodeFunctionData({ abi: ABI_NODE_INTERFACE, functionName: "gasEstimateL1Component", args: [vers, false, donnees] }),
    });
    const [gaz] = decodeFunctionResult({ abi: ABI_NODE_INTERFACE, functionName: "gasEstimateL1Component", data: data ?? "0x" });
    return gaz;
  }

  async simuler(depuis: Address, vers: Address, donnees: Hex): Promise<Simulation> {
    try {
      const { data } = await this.client.call({ account: depuis, to: vers, data: donnees });
      return { ok: true, retour: data ?? "0x" };
    } catch (e) {
      const d = donneesDeRefus(e);
      return { ok: false, ...(d ? { donnees: d } : {}), message: e instanceof BaseError ? e.shortMessage + (e.details ? ` — ${e.details}` : "") : String(e) };
    }
  }

  estimerGaz(depuis: Address, vers: Address, donnees: Hex): Promise<bigint> {
    return this.client.estimateGas({ account: depuis, to: vers, data: donnees });
  }

  nonce(adresse: Address): Promise<number> {
    return this.client.getTransactionCount({ address: adresse, blockTag: "pending" });
  }

  diffuser(transaction: Hex): Promise<Hex> {
    return this.client.sendRawTransaction({ serializedTransaction: transaction });
  }

  async recu(hash: Hex): Promise<TransactionReceipt | null> {
    try {
      return await this.client.getTransactionReceipt({ hash });
    } catch {
      return null;
    }
  }

  solde(adresse: Address): Promise<bigint> {
    return this.client.getBalance({ address: adresse });
  }

  cleRevendeur(registre: Address, revendeur: Address): Promise<Hex> {
    return this.client.readContract({ address: registre, abi: ABI_LECTURES, functionName: "cleRevendeur", args: [revendeur] });
  }

  async journauxOperation(pointEntree: Address, userOpHash: Hex): Promise<Log[]> {
    const dernier = await this.client.getBlockNumber();
    const journaux = await this.client.getLogs({
      address: pointEntree,
      event: EVENEMENT_OPERATION,
      args: { userOpHash },
      fromBlock: dernier > 90_000n ? dernier - 90_000n : 0n,
      toBlock: dernier,
    });
    return journaux;
  }

  lire<T>(adresse: Address, fonction: "SIGNATAIRE" | "REGISTRE" | "ENTRY_POINT" | "owner" | "REVENDEUR"): Promise<T> {
    return this.client.readContract({ address: adresse, abi: ABI_LECTURES, functionName: fonction }) as Promise<T>;
  }

  aLeRole(registre: Address, role: Hex, compte: Address): Promise<boolean> {
    return this.client.readContract({ address: registre, abi: ABI_LECTURES, functionName: "hasRole", args: [role, compte] });
  }
}
