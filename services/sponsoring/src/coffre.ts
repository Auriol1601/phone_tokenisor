/**
 * Ouverture du coffre selon la configuration (décision 0021) :
 *   - `COFFRE=pkcs11` (phase 1, SoftHSM2 ; ou HSM matériel) : `PKCS11_LIB`, `JETON_PKCS11`,
 *     `FICHIER_PIN`, `LIBELLE_CLE` ;
 *   - `COFFRE=kms` (production, AWS KMS) : `KMS_REGION`, `KMS_CLE`, `KMS_URL` (facultatif),
 *     `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN`.
 *
 * Dans les deux cas, le service refuse de démarrer si la clé est exportable (PKCS#11) ou
 * n'a pas été générée dans le coffre (KMS).
 */
import { readFileSync } from "node:fs";
import { CoffreKms } from "./coffre-kms.ts";
import type { Signataire } from "./signature.ts";

export interface CoffreOuvert {
  signataire: Signataire;
  fermer(): void;
}

const env = (nom: string, defaut?: string): string => {
  const v = process.env[nom] ?? defaut;
  if (v === undefined) throw new Error(`variable ${nom} manquante`);
  return v;
};

export async function ouvrirCoffre(): Promise<CoffreOuvert> {
  const type = env("COFFRE", "pkcs11");
  if (type === "pkcs11") {
    // Import tardif : le module natif PKCS#11 n'est compilé que dans le conteneur.
    const { CoffrePkcs11, LIBELLE_CLE } = await import("./coffre-pkcs11.ts");
    const coffre = CoffrePkcs11.ouvrir(
      env("PKCS11_LIB", "/usr/lib/softhsm/libsofthsm2.so"),
      env("JETON_PKCS11", "phonetok-sponsoring"),
      readFileSync(env("FICHIER_PIN", "/var/lib/softhsm/pin-utilisateur"), "utf8").trim(),
    );
    const libelle = env("LIBELLE_CLE", LIBELLE_CLE);
    if (!coffre.cleExiste(libelle)) throw new Error(`clé « ${libelle} » absente : lancer d'abord initialiser.ts`);
    if (!coffre.cleNonExportable(libelle)) throw new Error(`la clé « ${libelle} » est ou a été exportable : refus de démarrer`);
    return { signataire: coffre.signataire(libelle), fermer: () => coffre.fermer() };
  }
  if (type === "kms") {
    const coffre = new CoffreKms({
      region: env("KMS_REGION"),
      cle: env("KMS_CLE"),
      ...(process.env.KMS_URL ? { url: process.env.KMS_URL } : {}),
      identifiants: {
        cleAcces: env("AWS_ACCESS_KEY_ID"),
        secret: env("AWS_SECRET_ACCESS_KEY"),
        ...(process.env.AWS_SESSION_TOKEN ? { jetonSession: process.env.AWS_SESSION_TOKEN } : {}),
      },
    });
    return { signataire: await coffre.signataire(), fermer: () => {} };
  }
  throw new Error(`COFFRE=${type} inconnu (pkcs11 ou kms)`);
}
