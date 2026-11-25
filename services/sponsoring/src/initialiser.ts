/**
 * Génère la clé de sponsoring dans le coffre PKCS#11, une seule fois (décision 0021).
 *
 *   node src/initialiser.ts --generer    # paire secp256k1 générée dans le coffre
 *   node src/initialiser.ts --adresse    # adresse de la clé existante
 *
 * L'adresse affichée est celle à passer à `DeployerPaymaster` (SIGNATAIRE_SPONSOR) : elle
 * devient le `SIGNATAIRE` immuable du nouveau paymaster. Le jeton PKCS#11 et son PIN sont
 * créés par `docker/initialiser-jeton.sh`. Une rotation génère `sponsoring-v2`
 * (LIBELLE_CLE), pour un nouveau paymaster.
 *
 * Avec un KMS cloud, la clé se crée dans la console ou l'API du fournisseur
 * (`ECC_SECG_P256K1`, `SIGN_VERIFY`, origine KMS), jamais par importation.
 */
import { readFileSync } from "node:fs";
import { CoffrePkcs11, LIBELLE_CLE } from "./coffre-pkcs11.ts";

const mode = process.argv[2];
if (mode !== "--generer" && mode !== "--adresse") {
  console.error("usage : initialiser.ts --generer | --adresse");
  process.exit(1);
}

const libelle = process.env.LIBELLE_CLE ?? LIBELLE_CLE;
const coffre = CoffrePkcs11.ouvrir(
  process.env.PKCS11_LIB ?? "/usr/lib/softhsm/libsofthsm2.so",
  process.env.JETON_PKCS11 ?? "phonetok-sponsoring",
  readFileSync(process.env.FICHIER_PIN ?? "/var/lib/softhsm/pin-utilisateur", "utf8").trim(),
);
try {
  if (mode === "--generer") {
    if (coffre.cleExiste(libelle)) console.log(`clé « ${libelle} » déjà présente : rien à générer`);
    else {
      coffre.genererCle(libelle);
      console.log(`paire secp256k1 générée dans le coffre sous « ${libelle} »`);
    }
  }
  console.log(`adresse         : ${coffre.adresse(libelle)}`);
  console.log(`non exportable  : ${coffre.cleNonExportable(libelle)}`);
} finally {
  coffre.fermer();
}
