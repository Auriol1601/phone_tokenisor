/**
 * Relais des transactions de récupération (décisions 0015 et 0024 § 4).
 *
 *   POST /v1/relais  {"vers": "0x…", "donnees": "0x…"}
 *   200 {"transaction", "succes", "gaz", "cout"} · 400 mal formée · 422 non relayée ou vouée
 *   à l'échec · 429 quota du compte · 503 budget journalier du relais atteint
 *
 * Contrôles, dans cet ordre :
 *   1. liste fermée des appels (relais.ts) ;
 *   2. dans la file de l'émetteur : simulation depuis l'adresse de relais, qui donne aussi
 *      l'adresse créée par une fabrique ; quota du compte (10 par 24 h) ; gaz estimé
 *      au plus 1 000 000 ; budget journalier de la dépense non remboursée ;
 *   3. diffusion, puis attente du reçu (60 s au plus) et décompte de la dépense réelle.
 */
import { type Address, getAddress, type Hex, isAddress, isHex, size, slice } from "viem";
import type { Chaine } from "./chaine.ts";
import type { Compteurs } from "./compteurs.ts";
import type { Emetteur } from "./emetteur.ts";
import { analyserRelais, type ContexteRelais } from "./relais.ts";

const JOUR = 86_400;
export const CLE_DEPENSE = "relais:depense";

export interface EntreeJournalRelais {
  horodatage: string;
  type: "relais";
  decision: "relayee" | "refusee" | "echouee";
  motif?: string;
  cible?: Address;
  fonction?: string;
  compte?: Address;
  transaction?: Hex;
  cout?: string;
}

export interface ContexteRelayeur extends ContexteRelais {
  chaine: Chaine;
  emetteur: Emetteur;
  compteurs: Compteurs;
  quotaParCompteParJour: number;
  gazMax: bigint;
  /** Dépense non remboursée permise sur 24 h, en wei. */
  budgetJournalier: bigint;
  journal(entree: EntreeJournalRelais): void;
  maintenant(): number;
  delaiRecu?: number;
}

export type ResultatRelais =
  | { ok: true; reponse: { transaction: Hex; succes: boolean; gaz: string; cout: string } }
  | { ok: false; code: number; erreur: string; attente?: number };

export async function relayer(corps: unknown, ctx: ContexteRelayeur): Promise<ResultatRelais> {
  const horodatage = () => new Date(ctx.maintenant() * 1000).toISOString();
  const base: Partial<EntreeJournalRelais> = {};
  const non = (code: number, erreur: string, attente?: number): ResultatRelais => {
    ctx.journal({ horodatage: horodatage(), type: "relais", decision: "refusee", motif: erreur, ...base });
    return { ok: false, code, erreur, ...(attente ? { attente } : {}) };
  };
  const o = (typeof corps === "object" && corps !== null ? corps : {}) as Record<string, unknown>;
  if (typeof o.vers !== "string" || !isAddress(o.vers, { strict: false })) return non(400, "vers : adresse attendue");
  if (typeof o.donnees !== "string" || !isHex(o.donnees, { strict: true }) || o.donnees.length % 2 !== 0) return non(400, "donnees : hexadécimal attendu");
  if (Object.keys(o).some((k) => k !== "vers" && k !== "donnees")) return non(400, "champs inattendus : le relais n'envoie jamais d'ETH");
  const vers = getAddress(o.vers);
  const donnees = o.donnees as Hex;
  base.cible = vers;

  const analyse = analyserRelais(vers, donnees, ctx);
  if (!analyse.ok) return non(analyse.code, analyse.erreur);
  base.fonction = analyse.fonction;

  const issue = await ctx.emetteur.enSerie(async (): Promise<ResultatRelais | { hash: Hex; compte: Address }> => {
    const simulation = await ctx.chaine.simuler(ctx.emetteur.adresse, vers, donnees);
    if (!simulation.ok) return non(422, `la transaction échouerait : ${simulation.message.split("\n")[0]}`);
    let compte: Address;
    if (analyse.compte === "retour") {
      if (size(simulation.retour) < 32) return non(422, "adresse créée illisible en simulation");
      compte = getAddress(slice(simulation.retour, 12, 32));
    } else compte = analyse.compte;
    base.compte = compte;
    const cleQuota = `relais:${compte}`;
    if (ctx.compteurs.nombre(cleQuota, JOUR, ctx.maintenant()) >= ctx.quotaParCompteParJour) {
      return non(429, `quota de ${ctx.quotaParCompteParJour} transactions relayées par 24 h atteint pour ce compte`, 3600);
    }
    const gaz = ((await ctx.chaine.estimerGaz(ctx.emetteur.adresse, vers, donnees)) * 120n) / 100n;
    if (gaz > ctx.gazMax) return non(422, `gaz estimé (${gaz}) au-delà du plafond du relais (${ctx.gazMax})`);
    const prixMax = (await ctx.chaine.prixDeBase()) * 2n;
    const depense = ctx.compteurs.total(CLE_DEPENSE, JOUR, ctx.maintenant());
    if (depense + gaz * prixMax > ctx.budgetJournalier) {
      console.error("ALERTE : budget journalier du relais atteint");
      return non(503, "budget journalier du relais atteint : réessayer plus tard, ou soumettre la transaction soi-même", 3600);
    }
    const hash = await ctx.emetteur.envoyer({ vers, donnees, gaz, prixMax });
    ctx.compteurs.ajouter(cleQuota, 1n, ctx.maintenant());
    return { hash, compte };
  });
  if ("ok" in issue) return issue;

  const fin = Date.now() + (ctx.delaiRecu ?? 60) * 1000;
  for (;;) {
    const recu = await ctx.chaine.recu(issue.hash).catch(() => null);
    if (recu) {
      const cout = recu.gasUsed * recu.effectiveGasPrice;
      ctx.compteurs.ajouter(CLE_DEPENSE, cout, ctx.maintenant());
      const succes = recu.status === "success";
      ctx.journal({
        horodatage: horodatage(),
        type: "relais",
        decision: succes ? "relayee" : "echouee",
        ...base,
        transaction: issue.hash,
        cout: cout.toString(),
        ...(succes ? {} : { motif: "transaction échouée après la simulation" }),
      });
      return { ok: true, reponse: { transaction: issue.hash, succes, gaz: recu.gasUsed.toString(), cout: cout.toString() } };
    }
    if (Date.now() > fin) {
      ctx.journal({ horodatage: horodatage(), type: "relais", decision: "relayee", ...base, transaction: issue.hash, motif: "reçu non obtenu dans le délai" });
      return { ok: false, code: 504, erreur: `transaction ${issue.hash} diffusée, reçu non obtenu dans le délai` };
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}
