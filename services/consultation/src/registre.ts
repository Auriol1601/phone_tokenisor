/**
 * Lecture seule du registre des jetons (décision 0005) : HMAC → identifiant → statut.
 * La chaîne est la source de vérité ; aucun cache en phase 1.
 */
import { createPublicClient, http, keccak256, parseAbi, toHex, type Address, type Hex } from "viem";
import { arbitrumSepolia } from "viem/chains";

const ABI = parseAbi([
  "function jetonParHmac(bytes32 hmacImei) view returns (uint256)",
  "function jeton(uint256 idJeton) view returns ((bytes32 hmacImei, address revendeur, uint8 statut, string cid))",
  "function hasRole(bytes32 role, address compte) view returns (bool)",
]);

const ROLE_REVENDEUR = keccak256(toHex("REVENDEUR"));

export type Statut = "non_tokenise" | "actif" | "vole" | "perdu";

/** Ordre de l'énumération `Statut` du contrat. */
const STATUTS: readonly Statut[] = ["actif", "vole", "perdu"];

export interface Lecture {
  statut: Statut;
  /** Identifiant du jeton : usage interne (contrôle de concordance), jamais renvoyé. */
  idJeton: bigint;
}

export class Registre {
  private readonly client;
  private readonly adresse: Address;

  constructor(adresse: Address, urlNoeud: string) {
    this.adresse = adresse;
    this.client = createPublicClient({ chain: arbitrumSepolia, transport: http(urlNoeud) });
  }

  /** Refuse un nœud qui n'est pas Arbitrum Sepolia (phase 1 : jamais Arbitrum One). */
  async verifierChaine(): Promise<void> {
    const id = await this.client.getChainId();
    if (id !== arbitrumSepolia.id) throw new Error(`chaîne ${id} refusée : Arbitrum Sepolia attendu`);
  }

  /** Vrai si `adresse` détient le rôle `REVENDEUR` dans le registre, à cet instant. */
  async estRevendeur(adresse: Address): Promise<boolean> {
    return this.client.readContract({
      address: this.adresse,
      abi: ABI,
      functionName: "hasRole",
      args: [ROLE_REVENDEUR, adresse],
    });
  }

  async lire(hmac: Hex): Promise<Lecture> {
    const idJeton = await this.client.readContract({
      address: this.adresse,
      abi: ABI,
      functionName: "jetonParHmac",
      args: [hmac],
    });
    if (idJeton === 0n) return { statut: "non_tokenise", idJeton };
    const j = await this.client.readContract({ address: this.adresse, abi: ABI, functionName: "jeton", args: [idJeton] });
    const statut = STATUTS[j.statut];
    if (!statut) throw new Error(`statut inconnu : ${j.statut}`);
    return { statut, idJeton };
  }
}
