/**
 * Lecture de la chaîne pour le service de sponsoring : paymaster, prix de base, code d'un
 * compte, simulation d'un appel au registre depuis le compte. Phase 1 : Arbitrum Sepolia
 * seulement.
 */
import { type Address, createPublicClient, type Hex, http, parseAbi } from "viem";
import { arbitrumSepolia } from "viem/chains";
import type { Chaine } from "./sponsoring.ts";

export const ABI_PAYMASTER = parseAbi([
  "function SIGNATAIRE() view returns (address)",
  "function REGISTRE() view returns (address)",
  "function ENTRY_POINT() view returns (address)",
  "function solde() view returns (uint256)",
]);

export class ChaineViem implements Chaine {
  readonly chainId = arbitrumSepolia.id;
  readonly client;

  constructor(urlNoeud: string) {
    this.client = createPublicClient({ chain: arbitrumSepolia, transport: http(urlNoeud) });
  }

  /** Refuse un nœud qui n'est pas Arbitrum Sepolia (phase 1 : jamais Arbitrum One). */
  async verifier(): Promise<void> {
    const id = await this.client.getChainId();
    if (id !== this.chainId) throw new Error(`chaîne ${id} refusée : Arbitrum Sepolia attendu`);
  }

  async prixDeBase(): Promise<bigint> {
    return (await this.client.getBlock()).baseFeePerGas ?? 0n;
  }

  async aDuCode(adresse: Address): Promise<boolean> {
    const code = await this.client.getCode({ address: adresse });
    return code !== undefined && code !== "0x";
  }

  async simuler(depuis: Address, vers: Address, donnees: Hex): Promise<boolean> {
    try {
      await this.client.call({ account: depuis, to: vers, data: donnees });
      return true;
    } catch {
      return false;
    }
  }

  lirePaymaster(paymaster: Address) {
    const lire = (functionName: "SIGNATAIRE" | "REGISTRE" | "ENTRY_POINT") =>
      this.client.readContract({ address: paymaster, abi: ABI_PAYMASTER, functionName });
    return Promise.all([lire("SIGNATAIRE"), lire("REGISTRE"), lire("ENTRY_POINT")]).then(([signataire, registre, entryPoint]) => ({
      signataire,
      registre,
      entryPoint,
    }));
  }
}
