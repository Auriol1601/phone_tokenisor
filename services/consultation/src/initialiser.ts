/**
 * Installe le pepper dans le coffre PKCS#11, une seule fois.
 *
 *   node src/initialiser.ts --pepper-de-test   # phase 1 : pepper public de ImeiFictif.sol
 *   node src/initialiser.ts --generer          # production : pepper généré dans le coffre
 *
 * Le jeton PKCS#11 et son PIN sont créés par `docker/initialiser-jeton.sh`.
 */
import { readFileSync } from "node:fs";
import { Coffre, LIBELLE_CLE } from "./coffre.ts";

/** Valeur publique de test, identique à ImeiFictif.PEPPER_TEST : jamais en production. */
const PEPPER_TEST = "pepper-de-test-phase-1-NE-PAS-UTILISER-EN-PRODUCTION";

const mode = process.argv[2];
if (mode !== "--pepper-de-test" && mode !== "--generer") {
  console.error("usage : initialiser.ts --pepper-de-test | --generer");
  process.exit(1);
}

const coffre = Coffre.ouvrir(
  process.env.PKCS11_LIB ?? "/usr/lib/softhsm/libsofthsm2.so",
  process.env.JETON_PKCS11 ?? "phonetok",
  readFileSync(process.env.FICHIER_PIN ?? "/var/lib/softhsm/pin-utilisateur", "utf8").trim(),
);
try {
  if (coffre.trouverCle()) {
    console.log(`clé « ${LIBELLE_CLE} » déjà présente : rien à faire`);
  } else if (mode === "--pepper-de-test") {
    coffre.importerCle(Buffer.from(PEPPER_TEST, "ascii"));
    console.log(`pepper de TEST importé sous « ${LIBELLE_CLE} »`);
  } else {
    coffre.genererCle();
    console.log(`pepper généré dans le coffre sous « ${LIBELLE_CLE} »`);
  }
  console.log(`non exportable : ${coffre.cleNonExportable()}`);
} finally {
  coffre.fermer();
}
