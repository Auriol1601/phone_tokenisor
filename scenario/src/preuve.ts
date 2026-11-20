/**
 * Preuve de possession (CU1, décision 0012), côté vérificateur, avec viem : tirage du
 * défi EIP-712, puis vérification en lecture seule (échéance, ownerOf, ERC-1271, statut).
 * Équivalent TypeScript de contracts/test/utils/PreuvePossession.sol.
 */
import { randomBytes } from "node:crypto";
import { hashTypedData, parseAbi, toHex, type Address, type Hex, type PublicClient } from "viem";

export const TYPES_PREUVE = {
  PreuveDePossession: [
    { name: "idJeton", type: "uint256" },
    { name: "detenteur", type: "address" },
    { name: "nonce", type: "bytes32" },
    { name: "echeance", type: "uint64" },
    { name: "verificateur", type: "string" },
    { name: "divulgation", type: "bytes32" },
  ],
} as const;

export type Defi = {
  idJeton: bigint;
  detenteur: Address;
  nonce: Hex;
  echeance: bigint;
  verificateur: string;
  divulgation: Hex;
};

export type Verdict =
  | "valide"
  | "expire"
  | "jeton_inconnu"
  | "autre_detenteur"
  | "signature_invalide"
  | "jeton_vole"
  | "jeton_perdu";

const ABI_REGISTRE = parseAbi([
  "function ownerOf(uint256 idJeton) view returns (address)",
  "function jeton(uint256 idJeton) view returns ((bytes32 hmacImei, address revendeur, uint8 statut, string cid))",
]);

export function domaine(registre: Address, chaine: number) {
  return { name: "PhoneTok", version: "1", chainId: chaine, verifyingContract: registre } as const;
}

export function condensat(d: Defi, registre: Address, chaine: number): Hex {
  return hashTypedData({ domain: domaine(registre, chaine), types: TYPES_PREUVE, primaryType: "PreuveDePossession", message: d });
}

/** Défi tiré par le vérificateur après lecture de ownerOf : nonce aléatoire, 5 minutes. */
export async function tirerDefi(client: PublicClient, registre: Address, idJeton: bigint, verificateur: string): Promise<Defi> {
  const detenteur = await client.readContract({ address: registre, abi: ABI_REGISTRE, functionName: "ownerOf", args: [idJeton] });
  return {
    idJeton,
    detenteur,
    nonce: toHex(randomBytes(32)),
    echeance: BigInt(Math.floor(Date.now() / 1000) + 300),
    verificateur,
    divulgation: toHex(0, { size: 32 }),
  };
}

/** Vérification en lecture seule, sur n'importe quel nœud, sans l'éditeur. */
export async function verifier(client: PublicClient, registre: Address, d: Defi, signature: Hex): Promise<Verdict> {
  if (BigInt(Math.floor(Date.now() / 1000)) > d.echeance) return "expire";
  let detenteur: Address;
  try {
    detenteur = await client.readContract({ address: registre, abi: ABI_REGISTRE, functionName: "ownerOf", args: [d.idJeton] });
  } catch {
    return "jeton_inconnu";
  }
  if (detenteur.toLowerCase() !== d.detenteur.toLowerCase()) return "autre_detenteur";
  // ERC-1271 (et ERC-6492 au besoin) : viem recalcule lui-même le condensat EIP-712.
  const valide = await client.verifyTypedData({
    address: d.detenteur,
    domain: domaine(registre, await client.getChainId()),
    types: TYPES_PREUVE,
    primaryType: "PreuveDePossession",
    message: d,
    signature,
  });
  if (!valide) return "signature_invalide";
  const { statut } = await client.readContract({ address: registre, abi: ABI_REGISTRE, functionName: "jeton", args: [d.idJeton] });
  if (statut === 1) return "jeton_vole";
  if (statut === 2) return "jeton_perdu";
  return "valide";
}
