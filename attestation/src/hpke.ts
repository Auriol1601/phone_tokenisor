/**
 * Suite HPKE commune à l'enveloppe des attestations et à la sauvegarde de la clé (décisions
 * 0006, 0015 et 0017).
 *
 * KEM hybride post-quantique **MLKEM768-X25519** (draft-ietf-hpke-pq-05, identifiant 0x647a,
 * même format qu'X-Wing), KDF **SHAKE256** (0x0011), AEAD **AES-256-GCM** (0x0002) : la suite
 * de `HPKE-9-KE` (draft-ietf-jose-hpke-pq-pqt-02).
 *
 * - KEM et KDF : `@panva/hpke-noble`, sur `@noble/post-quantum` (ML-KEM, FIPS 203, et la
 *   combinaison X-Wing) et `@noble/hashes` (SHAKE256). Fonctionne sur tout moteur JavaScript.
 * - AEAD : `hpke`, sur WebCrypto (OpenSSL dans Node) ; l'AES de noble est écarté (0006).
 *
 * Le format sur le fil ne dépend pas de l'implémentation : le WebCrypto natif (Node ≥ 24.22,
 * Chromium) produit et ouvre les mêmes octets (test d'interopérabilité). Changer
 * d'implémentation ne demande que de remplacer les fabriques ci-dessous.
 */
import * as HPKE from "hpke";
import { KDF_SHAKE256, KEM_MLKEM768_X25519 } from "@panva/hpke-noble";

export const SUITE = new HPKE.CipherSuite(KEM_MLKEM768_X25519, KDF_SHAKE256, HPKE.AEAD_AES_256_GCM);

/** Paire de clés du KEM hybride (clé privée = graine de 32 octets, clé publique de 1 216 octets). */
export type CleChiffrement = HPKE.KeyPair;

/** Taille de la graine d'une clé (`Nsk`) et de la clé publique (`Npk`), en octets. */
export const TAILLE_GRAINE = 32;
export const TAILLE_CLE_PUBLIQUE = 1216;
