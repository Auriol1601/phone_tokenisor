/**
 * Normalisation et contrôle d'un IMEI (décisions 0001 et 0005).
 *
 * Convention : le HMAC porte sur les 15 chiffres de l'IMEI en ASCII, sans séparateur.
 * Les espaces, tirets et points saisis par l'utilisateur sont retirés ; tout autre
 * caractère est refusé. Le 15e chiffre est le chiffre de contrôle de Luhn.
 */

/** Chiffre de contrôle de Luhn des 14 premiers chiffres. */
export function chiffreLuhn(corps14: string): string {
  if (!/^\d{14}$/.test(corps14)) throw new Error("14 chiffres attendus");
  let somme = 0;
  for (let i = 0; i < 14; i++) {
    let n = corps14.charCodeAt(13 - i) - 48;
    if (i % 2 === 0) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    somme += n;
  }
  return String((10 - (somme % 10)) % 10);
}

/** IMEI normalisé (15 chiffres), ou `null` s'il est invalide. */
export function normaliserImei(saisie: string): string | null {
  const chiffres = saisie.replace(/[\s.\-]/g, "");
  if (!/^\d{15}$/.test(chiffres)) return null;
  if (chiffreLuhn(chiffres.slice(0, 14)) !== chiffres[14]) return null;
  return chiffres;
}

/**
 * Vrai pour un IMEI de test : identifiant d'organisme « 00 » (art. 7 règle 7, données
 * fictives uniquement en phase 1).
 */
export function estImeiDeTest(imei: string): boolean {
  return imei.startsWith("00");
}
