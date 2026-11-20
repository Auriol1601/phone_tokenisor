/**
 * Administration des jetons d'API des revendeurs (décision 0014), par l'éditeur.
 *
 *   node src/administrer-jetons.ts creer <adresse> [libellé]   # affiche le jeton une fois
 *   node src/administrer-jetons.ts revoquer <adresse>
 *   node src/administrer-jetons.ts lister
 */
import { MagasinJetons } from "./jetons.ts";

const magasin = new MagasinJetons(process.env.FICHIER_JETONS ?? "/var/lib/consultation/jetons-api.json");
const [commande, adresse, libelle] = process.argv.slice(2);

switch (commande) {
  case "creer":
    if (!adresse) throw new Error("adresse manquante");
    // Seule sortie standard : le jeton, pour qu'un outil puisse le capturer.
    console.log(magasin.creer(adresse, libelle ?? ""));
    break;
  case "revoquer":
    if (!adresse) throw new Error("adresse manquante");
    console.log(`${magasin.revoquer(adresse)} jeton(s) révoqué(s)`);
    break;
  case "lister":
    for (const e of magasin.lister()) {
      console.log(`${e.revendeur}  ${e.cree}  ${e.revoque ? `révoqué ${e.revoque}` : "actif"}  ${e.libelle}`);
    }
    break;
  default:
    console.error("usage : administrer-jetons.ts creer <adresse> [libellé] | revoquer <adresse> | lister");
    process.exit(1);
}
