/**
 * Dépôt des attestations chiffrées par la passerelle (décision 0024 § 2).
 *
 * Seul un **revendeur autorisé** dépose : il signe le dépôt (chaîne, registre, son adresse,
 * CID, horodatage ; `messageDepot` d'attestation/src/ipfs.ts) avec sa clé ES256, celle que
 * la Safe a inscrite dans le registre et qui signe ses attestations. La passerelle lit
 * cette clé sur la chaîne : ni base de comptes, ni jeton d'API partagé. Un revendeur
 * révoqué n'a plus de clé inscrite et ne dépose plus.
 *
 * Contrôles, dans cet ordre :
 *   1. taille (32 Kio ; une enveloppe réelle pèse 5,7 Ko) ;
 *   2. en-têtes et fraîcheur de l'horodatage (± 5 minutes) ;
 *   3. forme de l'enveloppe : JWE JSON de 0006 et 0017, sans rien déchiffrer (la passerelle
 *      n'a aucune clé, art. 7 règle 2) ;
 *   4. clé inscrite et signature ;
 *   5. rejeu (même signature) ;
 *   6. quota du revendeur.
 */
import { type Address, getAddress, type Hex, hexToBytes, isAddress } from "viem";
import { cidBrut } from "../../../attestation/src/cid.ts";
import { ENTETES_DEPOT, messageDepot } from "../../../attestation/src/ipfs.ts";
import type { Compteurs } from "./compteurs.ts";

export const TAILLE_DEPOT_MAX = 32_768;
/** Écart toléré entre l'horodatage signé et l'horloge de la passerelle, en secondes. */
export const FENETRE_HORODATAGE = 300;
const JOUR = 86_400;

const B64URL = /^[A-Za-z0-9_-]+$/;

/** Forme d'une enveloppe chiffrée (JWE JSON, 0006 et 0017) ; motif du refus, ou `null`. */
export function defautEnveloppe(octets: Uint8Array): string | null {
  let e: Record<string, unknown>;
  try {
    e = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(octets)) as Record<string, unknown>;
  } catch {
    return "enveloppe : JSON UTF-8 attendu";
  }
  if (typeof e !== "object" || e === null || Array.isArray(e)) return "enveloppe : objet JSON attendu";
  const cles = Object.keys(e).sort().join(",");
  if (cles !== "ciphertext,iv,protected,recipients,tag") return "enveloppe : champs inattendus (JWE JSON de la décision 0006 attendu)";
  for (const champ of ["protected", "iv", "ciphertext", "tag"]) {
    if (typeof e[champ] !== "string" || !B64URL.test(e[champ] as string)) return `enveloppe : ${champ} en base64url attendu`;
  }
  let entete: Record<string, unknown>;
  try {
    entete = JSON.parse(Buffer.from(e.protected as string, "base64url").toString("utf8")) as Record<string, unknown>;
  } catch {
    return "enveloppe : en-tête protégé illisible";
  }
  if (entete.enc !== "A256GCM" || entete.cty !== "dc+sd-jwt" || typeof entete.empreinte !== "string") {
    return "enveloppe : en-tête protégé inattendu";
  }
  const destinataires = e.recipients;
  if (!Array.isArray(destinataires) || destinataires.length === 0 || destinataires.length > 8) return "enveloppe : 1 à 8 destinataires attendus";
  for (const r of destinataires as Record<string, unknown>[]) {
    const h = r?.header as Record<string, unknown> | undefined;
    if (typeof h?.alg !== "string" || typeof h.ek !== "string" || !B64URL.test(h.ek) || typeof r.encrypted_key !== "string" || !B64URL.test(r.encrypted_key)) {
      return "enveloppe : destinataire mal formé";
    }
  }
  return null;
}

/** Vérifie une signature ES256 brute (`r ‖ s`, 64 octets) avec une clé publique P-256 non compressée (65 octets). */
export async function signatureES256Valide(clePublique: Hex, message: Uint8Array, signature: Uint8Array): Promise<boolean> {
  const octets = hexToBytes(clePublique);
  if (octets.length !== 65 || octets[0] !== 0x04 || signature.length !== 64) return false;
  try {
    const cle = await crypto.subtle.importKey("raw", Uint8Array.from(octets), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, cle, Uint8Array.from(signature), Uint8Array.from(message));
  } catch {
    return false;
  }
}

export interface ContexteDepot {
  chainId: number;
  registre: Address;
  /** Clé ES256 inscrite pour ce revendeur (`0x` s'il n'est pas autorisé). */
  cleRevendeur(adresse: Address): Promise<Hex>;
  /** Dépose et épingle sur le nœud de l'éditeur ; rend le CID calculé par le nœud. */
  deposer(octets: Uint8Array): Promise<string>;
  compteurs: Compteurs;
  quotaParJour: number;
  /** Signatures déjà vues, pour refuser un rejeu dans la fenêtre de fraîcheur. */
  vues: Map<string, number>;
  maintenant(): number;
}

export interface EntreeJournalDepot {
  horodatage: string;
  type: "depot";
  decision: "depose" | "refuse";
  motif?: string;
  revendeur?: Address;
  cid?: string;
  taille: number;
}

export type ResultatDepot =
  | { ok: true; cid: string; journal: EntreeJournalDepot }
  | { ok: false; code: number; erreur: string; attente?: number; journal: EntreeJournalDepot };

export async function traiterDepot(octets: Uint8Array, entetes: Record<string, string | string[] | undefined>, ctx: ContexteDepot): Promise<ResultatDepot> {
  const maintenant = ctx.maintenant();
  const journal: EntreeJournalDepot = { horodatage: new Date(maintenant * 1000).toISOString(), type: "depot", decision: "refuse", taille: octets.length };
  const non = (code: number, erreur: string, attente?: number): ResultatDepot => ({
    ok: false,
    code,
    erreur,
    ...(attente ? { attente } : {}),
    journal: { ...journal, motif: erreur },
  });
  if (octets.length === 0) return non(400, "dépôt vide");
  if (octets.length > TAILLE_DEPOT_MAX) return non(413, `dépôt au-delà de ${TAILLE_DEPOT_MAX} octets`);

  const lire = (nom: string) => {
    const v = entetes[nom];
    return typeof v === "string" ? v.trim() : undefined;
  };
  const adresse = lire(ENTETES_DEPOT.revendeur);
  const horodatageBrut = lire(ENTETES_DEPOT.horodatage);
  const signatureBrute = lire(ENTETES_DEPOT.signature);
  if (!adresse || !horodatageBrut || !signatureBrute) return non(401, "dépôt non signé : en-têtes du revendeur attendus");
  if (!isAddress(adresse, { strict: false })) return non(400, "adresse du revendeur invalide");
  const revendeur = getAddress(adresse);
  journal.revendeur = revendeur;
  if (!/^\d{1,12}$/.test(horodatageBrut)) return non(400, "horodatage invalide");
  const horodatage = Number(horodatageBrut);
  if (Math.abs(horodatage - maintenant) > FENETRE_HORODATAGE) return non(401, "horodatage hors de la fenêtre de 5 minutes");
  if (!B64URL.test(signatureBrute) || signatureBrute.length > 100) return non(400, "signature invalide");

  const defaut = defautEnveloppe(octets);
  if (defaut) return non(422, defaut);
  const cid = cidBrut(octets);
  journal.cid = cid;

  const cle = await ctx.cleRevendeur(revendeur);
  if (cle === "0x") return non(403, "aucune clé inscrite pour ce revendeur dans le registre : revendeur non autorisé ou révoqué");
  const message = messageDepot({ chaine: ctx.chainId, registre: ctx.registre, revendeur, cid, horodatage });
  if (!(await signatureES256Valide(cle, message, Buffer.from(signatureBrute, "base64url")))) {
    return non(401, "signature du dépôt invalide pour la clé inscrite du revendeur");
  }

  for (const [s, expiration] of ctx.vues) if (expiration < maintenant) ctx.vues.delete(s);
  if (ctx.vues.has(signatureBrute)) return non(409, "dépôt déjà reçu (même signature)");

  const cleQuota = `depot:${revendeur}`;
  if (ctx.compteurs.nombre(cleQuota, JOUR, maintenant) >= ctx.quotaParJour) {
    return non(429, `quota de ${ctx.quotaParJour} dépôts par 24 h atteint pour ce revendeur`, 3600);
  }

  const depose = await ctx.deposer(octets);
  if (depose !== cid) throw new Error(`le nœud IPFS a calculé ${depose}, attendu ${cid}`);
  ctx.vues.set(signatureBrute, maintenant + 2 * FENETRE_HORODATAGE);
  ctx.compteurs.ajouter(cleQuota, 1n, maintenant);
  return { ok: true, cid, journal: { ...journal, decision: "depose" } };
}
