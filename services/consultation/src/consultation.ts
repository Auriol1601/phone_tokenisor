/**
 * Consultation de statut par IMEI (CU2, CU3 ; décisions 0001 et 0013).
 *
 * Divulgation minimale (art. 6) : la réponse ne contient que le statut. Si le demandeur
 * fournit l'identifiant du jeton que lui présente le vendeur, le service répond en plus
 * s'il concorde avec l'IMEI. L'identifiant n'est jamais révélé à qui ne le connaît pas :
 * il mènerait, sur la chaîne, au compte du propriétaire et à son historique.
 */
import type { Hex } from "viem";
import { estImeiDeTest, normaliserImei } from "./imei.ts";
import type { Lecture, Statut } from "./registre.ts";

export interface CalculateurHmac {
  hmac(message: Buffer): Buffer;
}

export interface LecteurRegistre {
  lire(hmac: Hex): Promise<Lecture>;
}

export interface Reponse {
  statut: Statut;
  /** Présent seulement si l'identifiant d'un jeton a été fourni. */
  concordant?: boolean;
}

/** Entrée du journal d'audit : ni IMEI, ni adresse IP, ni identifiant de jeton. */
export interface EntreeAudit {
  type: "statut";
  horodatage: string;
  hmac: Hex;
  statut: Statut;
  controleJeton: boolean;
  concordant?: boolean;
}

export type Resultat =
  | { ok: true; reponse: Reponse; audit: EntreeAudit }
  | { ok: false; code: 400 | 422; erreur: string };

export interface Options {
  /** Phase 1 : seuls les IMEI de test (préfixe 00) sont acceptés (art. 7 règle 7). */
  imeiDeTestSeulement: boolean;
}

export type ResultatHmac = { ok: true; hmac: Hex } | { ok: false; code: 400 | 422; erreur: string };

/**
 * Contrôle l'IMEI saisi et calcule son HMAC dans le coffre. Sert à la consultation et,
 * pour les seuls revendeurs authentifiés, à l'émission (décision 0014).
 */
export function hmacImei(saisieImei: string, coffre: CalculateurHmac, options: Options): ResultatHmac {
  const imei = normaliserImei(saisieImei);
  if (!imei) return { ok: false, code: 400, erreur: "IMEI invalide : 15 chiffres et chiffre de contrôle attendus" };
  if (options.imeiDeTestSeulement && !estImeiDeTest(imei)) {
    return { ok: false, code: 422, erreur: "phase 1 : seuls les IMEI de test (préfixe 00) sont acceptés" };
  }
  return { ok: true, hmac: `0x${coffre.hmac(Buffer.from(imei, "ascii")).toString("hex")}` as Hex };
}

export async function consulter(
  saisieImei: string,
  saisieJeton: string | null,
  coffre: CalculateurHmac,
  registre: LecteurRegistre,
  options: Options,
): Promise<Resultat> {
  const calcul = hmacImei(saisieImei, coffre, options);
  if (!calcul.ok) return calcul;
  let jeton: bigint | null = null;
  if (saisieJeton !== null) {
    if (!/^[1-9]\d{0,76}$/.test(saisieJeton)) return { ok: false, code: 400, erreur: "identifiant de jeton invalide" };
    jeton = BigInt(saisieJeton);
  }

  const hmac = calcul.hmac;
  const lecture = await registre.lire(hmac);

  const reponse: Reponse = { statut: lecture.statut };
  if (jeton !== null) reponse.concordant = lecture.statut !== "non_tokenise" && lecture.idJeton === jeton;

  const audit: EntreeAudit = {
    type: "statut",
    horodatage: new Date().toISOString(),
    hmac,
    statut: reponse.statut,
    controleJeton: jeton !== null,
    ...(jeton !== null ? { concordant: reponse.concordant } : {}),
  };
  return { ok: true, reponse, audit };
}
