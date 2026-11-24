/**
 * Chiffrement de l'attestation pour plusieurs destinataires (décisions 0002, 0006 et 0017).
 *
 * Format : JWE en sérialisation JSON générale (RFC 7516 §7.2.1), mode « Key Encryption » de
 * draft-ietf-jose-hpke-encrypt-22 §6.
 * - Contenu : l'attestation SD-JWT complète, chiffrée en AES-256-GCM (`enc` = `A256GCM`)
 *   avec une clé aléatoire (CEK) ; données authentifiées = en-tête protégé (RFC 7516 §5.1).
 * - Une entrée par destinataire : la CEK scellée par HPKE (RFC 9180), mode de base, suite
 *   MLKEM768-X25519, SHAKE256, AES-256-GCM (`alg` = `HPKE-9-KE`,
 *   draft-ietf-jose-hpke-pq-pqt-02) ; `ek` = clé encapsulée ; `info` = `Recipient_structure` ;
 *   `aad` vide.
 * - Aucun identifiant de destinataire en clair : chacun essaie les entrées.
 * - L'en-tête protégé porte en clair l'**empreinte** du JWT signé par le revendeur
 *   (SHA-256, base64url) : elle relie toute présentation à l'attestation inscrite à
 *   l'émission (CID), sans rien révéler (le JWT contient des condensats salés et une
 *   signature).
 *
 * Le chiffrement se fait chez le revendeur : le système ne voit jamais l'attestation en
 * clair et ne détient aucune clé de déchiffrement (art. 7 règle 2).
 */
import { createHash } from "node:crypto";
import { SUITE, type CleChiffrement } from "./hpke.ts";

export type { CleChiffrement } from "./hpke.ts";

export const ALG_DESTINATAIRE = "HPKE-9-KE";
const ENC_CONTENU = "A256GCM";

type EnteteProtege = { enc: string; cty: string; empreinte: string };
type Destinataire = { header: { alg: string; ek: string }; encrypted_key: string };
export type Enveloppe = {
  protected: string;
  recipients: Destinataire[];
  iv: string;
  ciphertext: string;
  tag: string;
};

const b64 = (octets: Uint8Array): string => Buffer.from(octets).toString("base64url");
const deB64 = (texte: string): Uint8Array<ArrayBuffer> => Uint8Array.from(Buffer.from(texte, "base64url"));
const ascii = (texte: string): Uint8Array<ArrayBuffer> => Uint8Array.from(Buffer.from(texte, "ascii"));

/**
 * `info` HPKE d'une entrée destinataire (draft-ietf-jose-hpke-encrypt-22 §6.1) :
 * `ASCII("JOSE-HPKE rcpt") || 0xFF || ASCII(enc) || 0xFF || recipient_extra_info` (vide ici).
 */
export function structureDestinataire(enc: string, extra: Uint8Array = new Uint8Array()): Uint8Array<ArrayBuffer> {
  return Uint8Array.from([...ascii("JOSE-HPKE rcpt"), 0xff, ...ascii(enc), 0xff, ...extra]);
}
const INFO_HPKE = structureDestinataire(ENC_CONTENU);

/** Empreinte d'un JWT signé : SHA-256 de ses octets ASCII, en base64url. */
export function empreinteJwt(jwt: string): string {
  return createHash("sha256").update(jwt, "ascii").digest("base64url");
}

/** Paire de clés MLKEM768-X25519 aléatoire, clé privée non extractible. */
export function nouvelleCleChiffrement(): Promise<CleChiffrement> {
  return SUITE.GenerateKeyPair(false);
}

/** Clé publique (1 216 octets), à transmettre au revendeur au moment de la vente. */
export function clePubliqueChiffrement(cle: CleChiffrement): Promise<Uint8Array> {
  return SUITE.SerializePublicKey(cle.publicKey);
}

/** Chiffre l'attestation SD-JWT (émise, avec toutes ses divulgations) pour chaque destinataire. */
export async function chiffrer(sdJwt: string, destinataires: Uint8Array[]): Promise<Uint8Array> {
  if (destinataires.length === 0) throw new Error("aucun destinataire");
  const jwt = sdJwt.split("~")[0] ?? "";
  const entete: EnteteProtege = { enc: ENC_CONTENU, cty: "dc+sd-jwt", empreinte: empreinteJwt(jwt) };
  const protege = b64(new TextEncoder().encode(JSON.stringify(entete)));
  const aad = ascii(protege);

  const cek = crypto.getRandomValues(new Uint8Array(32));
  try {
    const recipients: Destinataire[] = [];
    for (const clePublique of destinataires) {
      const { encapsulatedSecret, ciphertext } = await SUITE.Seal(await SUITE.DeserializePublicKey(clePublique), cek, {
        info: INFO_HPKE,
      });
      recipients.push({ header: { alg: ALG_DESTINATAIRE, ek: b64(encapsulatedSecret) }, encrypted_key: b64(ciphertext) });
    }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cle = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
    const chiffre = new Uint8Array(
      await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad, tagLength: 128 }, cle, ascii(sdJwt)),
    );
    const enveloppe: Enveloppe = {
      protected: protege,
      recipients,
      iv: b64(iv),
      ciphertext: b64(chiffre.subarray(0, -16)),
      tag: b64(chiffre.subarray(-16)),
    };
    return new TextEncoder().encode(JSON.stringify(enveloppe));
  } finally {
    cek.fill(0);
  }
}

/** Lit et contrôle la structure de l'enveloppe, sans rien déchiffrer. */
export function lireEnveloppe(octets: Uint8Array): { enveloppe: Enveloppe; entete: EnteteProtege } {
  const enveloppe = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(octets)) as Enveloppe;
  if (typeof enveloppe.protected !== "string" || !Array.isArray(enveloppe.recipients) || enveloppe.recipients.length === 0) {
    throw new Error("enveloppe mal formée");
  }
  const entete = JSON.parse(Buffer.from(enveloppe.protected, "base64url").toString("utf8")) as EnteteProtege;
  if (entete.enc !== ENC_CONTENU || entete.cty !== "dc+sd-jwt" || typeof entete.empreinte !== "string") {
    throw new Error("en-tête protégé inattendu");
  }
  for (const r of enveloppe.recipients) {
    if (r.header?.alg !== ALG_DESTINATAIRE) throw new Error(`algorithme de destinataire inattendu : ${r.header?.alg}`);
  }
  return { enveloppe, entete };
}

/** Empreinte du JWT signé, lue en clair dans l'en-tête protégé. */
export function empreinteEnveloppe(octets: Uint8Array): string {
  return lireEnveloppe(octets).entete.empreinte;
}

/**
 * Déchiffre avec la clé d'un destinataire (propriétaire ou revendeur). Refuse un tiers, une
 * enveloppe altérée et un contenu dont le JWT ne correspond pas à l'empreinte annoncée.
 */
export async function dechiffrer(octets: Uint8Array, cle: CleChiffrement): Promise<string> {
  const { enveloppe, entete } = lireEnveloppe(octets);
  const aad = ascii(enveloppe.protected);
  for (const r of enveloppe.recipients) {
    let cek: Uint8Array<ArrayBuffer>;
    try {
      const ouverte = await SUITE.Open(cle, deB64(r.header.ek), deB64(r.encrypted_key), { info: INFO_HPKE });
      cek = Uint8Array.from(ouverte);
      ouverte.fill(0);
    } catch {
      continue; // entrée d'un autre destinataire
    }
    try {
      const cleContenu = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
      const clair = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: deB64(enveloppe.iv), additionalData: aad, tagLength: 128 },
        cleContenu,
        Uint8Array.from([...deB64(enveloppe.ciphertext), ...deB64(enveloppe.tag)]),
      );
      const sdJwt = Buffer.from(clair).toString("ascii");
      if (empreinteJwt(sdJwt.split("~")[0] ?? "") !== entete.empreinte) throw new Error("empreinte du JWT incohérente");
      return sdJwt;
    } catch (e) {
      throw new Error(`enveloppe altérée : ${(e as Error).message}`);
    } finally {
      cek.fill(0);
    }
  }
  throw new Error("aucune entrée de l'enveloppe ne s'ouvre avec cette clé");
}
