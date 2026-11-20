/**
 * Calcul du HMAC d'un IMEI pour l'émission d'un jeton, réservé aux revendeurs
 * (décisions 0001 et 0014).
 *
 *   POST /v1/hmac   Authorization: Bearer <jeton d'API>   {"imei":"<15 chiffres>"}
 *     200 {"hmac":"0x…"}
 *     400 IMEI invalide · 401 jeton absent ou inconnu · 403 adresse sans rôle REVENDEUR
 *     422 IMEI réel (phase 1) · 429 trop de demandes
 *
 * Ouvert à tous, ce calcul ferait du service un oracle : HMAC → jeton → propriétaire. Il
 * exige donc un jeton d'API **et** le rôle `REVENDEUR` de l'adresse liée, lu sur la chaîne
 * à chaque demande.
 */
import type { Address, Hex } from "viem";
import { hmacImei, type CalculateurHmac, type Options } from "./consultation.ts";
import type { EntreeJeton } from "./jetons.ts";

export interface Authentificateur {
  authentifier(jeton: string): EntreeJeton | null;
}

export interface VerificateurRole {
  estRevendeur(adresse: Address): Promise<boolean>;
}

export interface Limite {
  consommer(client: string): number;
}

export interface EntreeAuditHmac {
  type: "hmac";
  horodatage: string;
  revendeur: Address;
  hmac: Hex;
}

export type ResultatEmission =
  | { ok: true; hmac: Hex; audit: EntreeAuditHmac }
  | { ok: false; code: 400 | 401 | 403 | 422 | 429; erreur: string; attente?: number };

export async function hmacPourEmission(
  autorisation: string | undefined,
  corps: string,
  magasin: Authentificateur,
  registre: VerificateurRole,
  coffre: CalculateurHmac,
  limite: Limite,
  options: Options,
): Promise<ResultatEmission> {
  const jeton = /^Bearer (\S+)$/.exec(autorisation ?? "")?.[1];
  const entree = jeton ? magasin.authentifier(jeton) : null;
  if (!entree) return { ok: false, code: 401, erreur: "jeton d'API absent, inconnu ou révoqué" };
  if (!(await registre.estRevendeur(entree.revendeur))) {
    return { ok: false, code: 403, erreur: "adresse liée au jeton sans rôle REVENDEUR dans le registre" };
  }
  const attente = limite.consommer(entree.revendeur);
  if (attente > 0) return { ok: false, code: 429, erreur: "trop de demandes", attente };

  let imei: unknown;
  try {
    imei = (JSON.parse(corps) as { imei?: unknown }).imei;
  } catch {
    return { ok: false, code: 400, erreur: "corps JSON invalide" };
  }
  if (typeof imei !== "string") return { ok: false, code: 400, erreur: "champ « imei » attendu" };

  const calcul = hmacImei(imei, coffre, options);
  if (!calcul.ok) return calcul;
  return {
    ok: true,
    hmac: calcul.hmac,
    audit: { type: "hmac", horodatage: new Date().toISOString(), revendeur: entree.revendeur, hmac: calcul.hmac },
  };
}
