/**
 * CID d'un bloc IPFS brut (décision 0006) : CIDv1, codec `raw` (0x55), condensat SHA-256.
 *
 * L'attestation chiffrée tient dans un seul bloc (moins de 256 Kio, taille de découpage par
 * défaut de Kubo) : son CID est alors le condensat de ses octets. N'importe qui peut le
 * recalculer et contrôler un contenu reçu d'une passerelle sans lui faire confiance.
 */
import { createHash } from "node:crypto";

/** Taille maximale d'un bloc unique (découpage par défaut de Kubo : 262 144 octets). */
export const TAILLE_BLOC_MAX = 262_144;

const ALPHABET_BASE32 = "abcdefghijklmnopqrstuvwxyz234567";

/** Base32 RFC 4648, minuscules, sans remplissage (multibase `b`). */
function base32(octets: Uint8Array): string {
  let sortie = "";
  let valeur = 0;
  let bits = 0;
  for (const octet of octets) {
    valeur = ((valeur << 8) | octet) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      sortie += ALPHABET_BASE32[(valeur >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) sortie += ALPHABET_BASE32[(valeur << (5 - bits)) & 31];
  return sortie;
}

/** CIDv1 `raw` + SHA-256 des octets, en base32 (`bafkrei…`). */
export function cidBrut(octets: Uint8Array): string {
  if (octets.length > TAILLE_BLOC_MAX) throw new Error(`bloc de ${octets.length} octets : plus d'un bloc IPFS`);
  const condensat = createHash("sha256").update(octets).digest();
  // version 1 ‖ codec raw ‖ multihash (sha2-256, 32 octets) ‖ condensat
  return `b${base32(Uint8Array.from([0x01, 0x55, 0x12, 0x20, ...condensat]))}`;
}
