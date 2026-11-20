/**
 * Vecteur de référence partagé : HMAC-SHA-256(pepper de test, IMEI fictif), calculé par
 * OpenSSL. SoftHSM (coffre.test.ts) et ImeiFictif.hmacTest (Solidity,
 * contracts/test/ImeiFictif.t.sol) doivent donner la même valeur.
 *
 *   printf '%s' 002611200000018 | openssl dgst -sha256 -hmac 'pepper-de-test-phase-1-NE-PAS-UTILISER-EN-PRODUCTION'
 */
export const PEPPER_TEST = "pepper-de-test-phase-1-NE-PAS-UTILISER-EN-PRODUCTION";
export const IMEI_VECTEUR = "002611200000018";
export const HMAC_VECTEUR = "0xaa4e693d73dc8062635a5ded932f60c02187f3e070dc34fe056d0f714c39c8b1";
