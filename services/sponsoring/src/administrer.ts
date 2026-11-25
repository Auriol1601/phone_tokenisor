/**
 * Administration des blocages du sponsoring (décision 0021, réponse à l'abus).
 *
 *   node src/administrer.ts bloquer <adresse> <jours> <motif>
 *   node src/administrer.ts debloquer <adresse>
 *   node src/administrer.ts lister
 *
 * Un compte détenteur est bloqué automatiquement après des refus répétés pour quota ; un
 * revendeur abusif l'est à la main, en même temps que la coupure de son jeton d'API
 * (décision 0014) et, en cas de fraude, sa révocation par la Safe. Un blocage n'enlève
 * rien sur la chaîne : le compte paie alors lui-même (mode de repli, décision 0004).
 */
import { getAddress, isAddress } from "viem";
import { Quotas, REGLES_PAR_DEFAUT } from "./quotas.ts";

const quotas = new Quotas(REGLES_PAR_DEFAUT, process.env.FICHIER_ETAT ?? "/var/lib/sponsoring/etat.json");
const [commande, adresse, jours, ...motif] = process.argv.slice(2);
const maintenant = Date.now();

if (commande === "lister") {
  const liste = quotas.bloques(maintenant);
  if (!liste.length) console.log("aucun compte bloqué");
  for (const [a, b] of liste) console.log(`${getAddress(a)}  jusqu'au ${new Date(b.jusqua).toISOString()}  ${b.motif}`);
} else if (commande === "bloquer" && adresse && isAddress(adresse) && Number(jours) > 0 && motif.length) {
  quotas.bloquer(adresse, Number(jours), motif.join(" "), maintenant);
  console.log(`${getAddress(adresse)} bloqué ${jours} jours`);
} else if (commande === "debloquer" && adresse && isAddress(adresse)) {
  console.log(quotas.debloquer(adresse, maintenant) ? `${getAddress(adresse)} débloqué` : "ce compte n'était pas bloqué");
} else {
  console.error("usage : administrer.ts bloquer <adresse> <jours> <motif> | debloquer <adresse> | lister");
  process.exit(1);
}
