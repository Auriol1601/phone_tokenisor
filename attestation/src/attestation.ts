/**
 * Attestation d'achat (décision 0006) : SD-JWT VC (RFC 9901, draft-ietf-oauth-sd-jwt-vc)
 * signé ES256 par le revendeur, chaque champ divulgable séparément.
 *
 * - Toujours visibles : `iss` (compte du revendeur au format CAIP-10, `eip155:<chaîne>:<adresse>`),
 *   `vct`, `_sd_alg`. Aucun autre champ en clair dans le JWT signé.
 * - Pas de *key binding JWT* : la présentation est liée au détenteur par son condensat, placé
 *   dans le champ `divulgation` du défi de preuve de possession signé par le compte détenteur
 *   (décision 0012). Ce condensat est calculé comme le `sd_hash` de RFC 9901 §4.3.1.
 * - Bibliothèque `@sd-jwt/core` (OpenWallet Foundation) ; les primitives (ECDSA P-256, SHA-256,
 *   aléa des sels) sont celles de la plateforme (WebCrypto, node:crypto).
 */
import { createHash, randomBytes } from "node:crypto";
import { decodeJwt, SdJwtInstance, splitSdJwt, type Hasher } from "@sd-jwt/core";
import { bytesToHex, getAddress, hexToBytes, type Address, type Hex } from "viem";

export const VCT = "urn:phonetok:attestation-achat:1";
export const TYP = "dc+sd-jwt";

/** Champs de l'attestation, tous divulgables séparément. Données fictives en phase 1 (art. 7 règle 7). */
export type Attestation = {
  modele: string;
  /** Date de la vente, AAAA-MM-JJ. */
  date_vente: string;
  prix: { montant: number; devise: "XOF" };
  imei: string;
  numero_serie: string;
  acheteur: { nom: string; prenoms: string };
  /** NCC : numéro de compte contribuable du revendeur (DGI). */
  revendeur: { raison_sociale: string; ncc: string };
  /** Facture légale (décision 0009) : FNE ou RNE, numéro et empreinte SHA-256 du document. */
  facture: { type: "FNE" | "RNE"; numero: string; empreinte: string };
};
export const CHAMPS = ["modele", "date_vente", "prix", "imei", "numero_serie", "acheteur", "revendeur", "facture"] as const;
export type Champ = (typeof CHAMPS)[number];

/** Ce qu'un vérificateur obtient : l'émetteur, le type et les seuls champs révélés. */
export type AttestationRevelee = Partial<Attestation> & { iss: string; vct: string };

const b64 = (octets: Uint8Array): string => Buffer.from(octets).toString("base64url");
const ascii = (texte: string): Uint8Array<ArrayBuffer> => Uint8Array.from(Buffer.from(texte, "ascii"));

const hacher: Hasher = (donnees, alg) => {
  if (alg !== "sha-256") throw new Error(`algorithme de condensat refusé : ${alg}`);
  const octets = typeof donnees === "string" ? Buffer.from(donnees, "utf8") : Buffer.from(donnees);
  return new Uint8Array(createHash("sha256").update(octets).digest());
};
// RFC 9901 §9.3 : au moins 128 bits d'aléa par sel.
const sel = (longueur: number): string => randomBytes(Math.max(longueur, 16)).toString("base64url");

/** Identifiant de l'émetteur : compte du revendeur au format CAIP-10. */
export function emetteur(chaine: number, revendeur: Address): string {
  return `eip155:${chaine}:${getAddress(revendeur)}`;
}

/** Clé de signature ES256 du revendeur : clé privée non extractible (WebCrypto). */
export function nouvelleCleSignature(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
}

/** Clé publique à enregistrer dans le registre : point P-256 non compressé (65 octets, SEC 1). */
export async function clePubliqueSignature(cle: CryptoKeyPair): Promise<Hex> {
  return bytesToHex(new Uint8Array(await crypto.subtle.exportKey("raw", cle.publicKey)));
}

async function importerClePublique(clePublique: Hex): Promise<CryptoKey> {
  const octets = Uint8Array.from(hexToBytes(clePublique));
  if (octets.length !== 65 || octets[0] !== 0x04) throw new Error("clé du revendeur : point P-256 non compressé attendu (65 octets)");
  return crypto.subtle.importKey("raw", octets, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
}

/** Le revendeur émet l'attestation : SD-JWT complet (JWT signé et toutes les divulgations). */
export async function emettre(attestation: Attestation, signataire: { chaine: number; adresse: Address; cle: CryptoKeyPair }): Promise<string> {
  const instance = new SdJwtInstance({
    signer: async (donnees) =>
      b64(new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signataire.cle.privateKey, ascii(donnees)))),
    signAlg: "ES256",
    hasher: hacher,
    hashAlg: "sha-256",
    saltGenerator: sel,
  });
  return instance.issue(
    { iss: emetteur(signataire.chaine, signataire.adresse), vct: VCT, ...attestation },
    { _sd: [...CHAMPS] },
    { header: { typ: TYP } },
  );
}

/** Le détenteur ne garde que les divulgations des champs choisis. Pas de KB-JWT. */
export async function presenter(sdJwt: string, champs: readonly Champ[]): Promise<string> {
  const instance = new SdJwtInstance({ hasher: hacher, hashAlg: "sha-256" });
  return instance.present(sdJwt, Object.fromEntries(champs.map((c) => [c, true])));
}

/** JWT signé par le revendeur (première partie de l'attestation ou d'une présentation). */
export function jwtSigne(sdJwt: string): string {
  return splitSdJwt(sdJwt).jwt;
}

/**
 * Condensat de la présentation, à placer dans le champ `divulgation` du défi (décision 0012) :
 * SHA-256 des octets ASCII de `<JWT signé>~<divulgation 1>~…~<divulgation N>~`, c'est-à-dire
 * le calcul du `sd_hash` de RFC 9901 §4.3.1, exprimé en bytes32.
 */
export function condensatPresentation(presentation: string): Hex {
  if (!presentation.endsWith("~")) throw new Error("présentation SD-JWT sans KB-JWT attendue (terminée par « ~ »)");
  return `0x${createHash("sha256").update(presentation, "ascii").digest("hex")}`;
}

/**
 * Vérifie une présentation avec la clé publique du revendeur : signature ES256, type, émetteur
 * attendu, intégrité de chaque divulgation (RFC 9901 §7.1). Renvoie les seuls champs révélés.
 */
export async function verifierAttestation(presentation: string, attendu: { clePublique: Hex; emetteur: string }): Promise<AttestationRevelee> {
  if (!presentation.endsWith("~")) throw new Error("présentation SD-JWT sans KB-JWT attendue (terminée par « ~ »)");
  const { header } = decodeJwt<Record<string, unknown>, Record<string, unknown>>(jwtSigne(presentation));
  if (header.typ !== TYP) throw new Error(`type de JWT inattendu : ${String(header.typ)}`);
  const cle = await importerClePublique(attendu.clePublique);
  const instance = new SdJwtInstance({
    verifier: (donnees, signature) =>
      crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, cle, Uint8Array.from(Buffer.from(signature, "base64url")), ascii(donnees)),
    hasher: hacher,
    hashAlg: "sha-256",
  });
  const { payload } = await instance.verify(presentation, {
    allowedIssuerAlgorithms: ["ES256"],
    expectedIssuer: attendu.emetteur,
    expectedVct: VCT,
    requiredClaimKeys: ["iss", "vct"],
  });
  const autorises = new Set<string>(["iss", "vct", ...CHAMPS]);
  const inattendus = Object.keys(payload).filter((c) => !autorises.has(c));
  if (inattendus.length > 0) throw new Error(`champs inattendus : ${inattendus.join(", ")}`);
  return payload as AttestationRevelee;
}

/** Champs révélés par une présentation vérifiée. */
export function champsReveles(revelee: AttestationRevelee): Champ[] {
  return CHAMPS.filter((c) => c in revelee);
}
