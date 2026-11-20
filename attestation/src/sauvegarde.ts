/**
 * Sauvegarde de la clé de chiffrement du propriétaire auprès de ses gardiens (décisions 0002,
 * 0006 et 0015).
 *
 * - La clé X25519 du propriétaire dérive d'une **graine** de 32 octets aléatoires
 *   (`DeriveKeyPair` de RFC 9180 §7.1.3) : la clé privée reste non extractible, la graine est
 *   le seul secret à sauvegarder.
 * - La graine est partagée par **Shamir** (seuil 2 sur 3 par défaut) entre les gardiens du
 *   compte ; chaque part est scellée par HPKE pour la clé X25519 de son gardien. Une part seule
 *   ne révèle rien de la graine : le gardien de l'éditeur ne peut rien déchiffrer
 *   (art. 7 règle 2).
 * - À la récupération, chaque gardien ouvre sa part et la **remet** scellée pour une clé
 *   temporaire du nouvel appareil, après avoir vérifié que le compte (donc la nouvelle passkey,
 *   une fois la récupération du compte finalisée) a signé cette clé (ERC-1271, hors de ce
 *   module). Le propriétaire reconstitue la graine et contrôle qu'elle redonne sa clé publique.
 *
 * Contexte authentifié de chaque scellement : compte, clé publique du propriétaire, seuil et
 * numéro de la part. Une part ne peut pas être présentée pour un autre compte ou une autre clé.
 *
 * Bibliothèques : `hpke` (HPKE, comme l'enveloppe des attestations) et `shamir-secret-sharing`
 * (Privy, auditée par Cure53 et Zellic), toutes deux sur WebCrypto.
 */
import * as HPKE from "hpke";
import { combine, split } from "shamir-secret-sharing";
import type { CleChiffrement } from "./enveloppe.ts";

const SUITE = new HPKE.CipherSuite(HPKE.KEM_DHKEM_X25519_HKDF_SHA256, HPKE.KDF_HKDF_SHA256, HPKE.AEAD_AES_256_GCM);
const INFO_PART = new TextEncoder().encode("phonetok/sauvegarde/part/1");
const INFO_REMISE = new TextEncoder().encode("phonetok/sauvegarde/remise/1");
const TAILLE_GRAINE = 32;

/** Contexte public d'une part : authentifié par chaque scellement, jamais secret. */
export type ContextePart = {
  /** Compte du propriétaire, CAIP-10 : `eip155:<chaîne>:<adresse>`. */
  compte: string;
  /** Clé publique X25519 du propriétaire (base64url), pour contrôler la reconstitution. */
  clePublique: string;
  seuil: number;
  /** Numéro de la part (1 à n). */
  numero: number;
};

/** Part scellée pour un gardien. */
export type PartScellee = ContextePart & { ek: string; part: string };
/** Part remise par un gardien, scellée pour la clé temporaire du nouvel appareil. */
export type PartRemise = ContextePart & { ek: string; remise: string };

const b64 = (octets: Uint8Array): string => Buffer.from(octets).toString("base64url");
const deB64 = (texte: string): Uint8Array<ArrayBuffer> => Uint8Array.from(Buffer.from(texte, "base64url"));
const aad = (c: ContextePart): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(Buffer.from(JSON.stringify([c.compte, c.clePublique, c.seuil, c.numero]), "utf8"));
const contexte = (c: ContextePart): ContextePart => ({
  compte: c.compte,
  clePublique: c.clePublique,
  seuil: c.seuil,
  numero: c.numero,
});

/** Graine aléatoire de la clé de chiffrement. À effacer (`fill(0)`) dès la sauvegarde faite. */
export function nouvelleGraine(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(TAILLE_GRAINE));
}

/** Paire X25519 dérivée de la graine, clé privée non extractible. */
export async function cleDepuisGraine(graine: Uint8Array): Promise<CleChiffrement> {
  if (graine.length !== TAILLE_GRAINE) throw new Error("graine de 32 octets attendue");
  return SUITE.DeriveKeyPair(graine, false);
}

/**
 * Partage la graine entre les gardiens : une part par gardien, scellée pour sa clé X25519.
 * L'ordre des parts suit celui des gardiens.
 */
export async function partager(params: {
  graine: Uint8Array;
  compte: string;
  gardiens: Uint8Array[];
  seuil: number;
}): Promise<PartScellee[]> {
  const { graine, compte, gardiens, seuil } = params;
  if (seuil < 2 || seuil > gardiens.length) throw new Error("seuil invalide");
  const cle = await cleDepuisGraine(graine);
  const clePublique = b64(await SUITE.SerializePublicKey(cle.publicKey));
  const parts = await split(graine, gardiens.length, seuil);
  try {
    const scellees: PartScellee[] = [];
    for (const [i, gardien] of gardiens.entries()) {
      const c: ContextePart = { compte, clePublique, seuil, numero: i + 1 };
      const { encapsulatedSecret, ciphertext } = await SUITE.Seal(await SUITE.DeserializePublicKey(gardien), parts[i]!, {
        aad: aad(c),
        info: INFO_PART,
      });
      scellees.push({ ...c, ek: b64(encapsulatedSecret), part: b64(ciphertext) });
    }
    return scellees;
  } finally {
    for (const p of parts) p.fill(0);
  }
}

/** Le gardien ouvre sa part. Refuse une part scellée pour un autre ou un contexte modifié. */
export async function ouvrirPart(scellee: PartScellee, cleGardien: CleChiffrement): Promise<Uint8Array> {
  return SUITE.Open(cleGardien, deB64(scellee.ek), deB64(scellee.part), { aad: aad(scellee), info: INFO_PART });
}

/**
 * Le gardien remet sa part au nouvel appareil, scellée pour sa clé temporaire. À n'appeler
 * qu'après avoir vérifié que le compte a signé cette clé (la récupération est finalisée).
 */
export async function remettrePart(
  scellee: PartScellee,
  cleGardien: CleChiffrement,
  cleTemporaire: Uint8Array,
): Promise<PartRemise> {
  const part = await ouvrirPart(scellee, cleGardien);
  try {
    const c = contexte(scellee);
    const { encapsulatedSecret, ciphertext } = await SUITE.Seal(await SUITE.DeserializePublicKey(cleTemporaire), part, {
      aad: aad(c),
      info: INFO_REMISE,
    });
    return { ...c, ek: b64(encapsulatedSecret), remise: b64(ciphertext) };
  } finally {
    part.fill(0);
  }
}

/**
 * Le nouvel appareil ouvre les parts remises, reconstitue la graine et redérive la clé. Refuse
 * des parts insuffisantes, de comptes ou de clés différents, altérées, ou dont la
 * reconstitution ne redonne pas la clé publique attendue.
 */
export async function reconstituer(
  remises: PartRemise[],
  cleTemporaire: CleChiffrement,
  attendu: { compte: string; clePublique: string },
): Promise<CleChiffrement> {
  const numeros = new Set(remises.map((r) => r.numero));
  const seuil = remises[0]?.seuil ?? 0;
  if (seuil < 2 || numeros.size !== remises.length || remises.length < seuil) {
    throw new Error(`parts insuffisantes : ${numeros.size} distinctes, seuil ${seuil}`);
  }
  for (const r of remises) {
    if (r.compte !== attendu.compte || r.clePublique !== attendu.clePublique || r.seuil !== seuil) {
      throw new Error("part d'un autre compte ou d'une autre clé");
    }
  }
  const parts: Uint8Array[] = [];
  try {
    for (const r of remises) {
      parts.push(await SUITE.Open(cleTemporaire, deB64(r.ek), deB64(r.remise), { aad: aad(r), info: INFO_REMISE }));
    }
    const graine = await combine(parts);
    try {
      const cle = await cleDepuisGraine(graine);
      if (b64(await SUITE.SerializePublicKey(cle.publicKey)) !== attendu.clePublique) {
        throw new Error("la reconstitution ne redonne pas la clé publique attendue");
      }
      return cle;
    } finally {
      graine.fill(0);
    }
  } finally {
    for (const p of parts) p.fill(0);
  }
}

/** Clé publique X25519 en base64url, telle qu'inscrite dans le contexte des parts. */
export async function clePubliqueBase64(cle: CleChiffrement): Promise<string> {
  return b64(await SUITE.SerializePublicKey(cle.publicKey));
}
