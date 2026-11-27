/**
 * Veilleur de l'éditeur (décision 0022) : lit la chaîne, le journal du service de
 * sponsoring et les avis publics ; alerte par courriel et consigne chaque alerte.
 *
 * Il n'a **aucun pouvoir** (art. 7 règles 3 et 4) : aucune clé, nœud en lecture seule,
 * journal monté en lecture seule. Son état (fichier JSON) n'est qu'un cache : le supprimer
 * fait relire la chaîne depuis le début de la gouvernance, sans perte.
 *
 *   node src/veilleur.ts               boucle, un cycle toutes les INTERVALLE secondes
 *   node src/veilleur.ts --une-fois    un cycle, puis sortie (code 2 s'il y a un critique)
 *   node src/veilleur.ts --sans-envoi  aucun courriel (essai)
 *
 * Variables : voir config.ts et README.md.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { chargerAnnonces } from "./annonces.ts";
import { bilanDu, composer, composerBilan, consigner, type Diffusion, nouvelleDiffusion, trier } from "./alertes.ts";
import { ChaineViem, type LecteurChaine } from "./chaine.ts";
import { type Config, lireConfig, lireReference } from "./config.ts";
import { ethTexte } from "./evenements.ts";
import { lireJournal, type LectureJournal } from "./rapprochement.ts";
import { analyser, type Constat, nouvelleVeille, type SanteService, type Veille } from "./regles.ts";
import { envoyer } from "./smtp.ts";

const RESEAUX: Record<number, string> = { 421614: "Arbitrum Sepolia", 42161: "Arbitrum One" };

interface EtatFichier {
  version: 1;
  chainId: number;
  blocTraite: string;
  veille: Veille;
  diffusion: Diffusion;
  echecs: number;
}

function charger(chemin: string): EtatFichier | null {
  if (!existsSync(chemin)) return null;
  return JSON.parse(readFileSync(chemin, "utf8")) as EtatFichier;
}

function sauver(chemin: string, e: EtatFichier) {
  mkdirSync(dirname(chemin), { recursive: true });
  writeFileSync(`${chemin}.tmp`, JSON.stringify(e, (_, x) => (typeof x === "bigint" ? x.toString() : x), 2));
  renameSync(`${chemin}.tmp`, chemin);
}

async function sante(url: string | undefined): Promise<SanteService | null> {
  if (!url) return null;
  try {
    const r = await fetch(new URL("/sante", url), { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return { ok: false, erreur: `HTTP ${r.status}` };
    const j = (await r.json()) as { paymaster?: string; signataire?: string };
    return { ok: true, ...(j.paymaster ? { paymaster: j.paymaster } : {}), ...(j.signataire ? { signataire: j.signataire } : {}) };
  } catch (e) {
    return { ok: false, erreur: (e as Error).message };
  }
}

export interface Bilan {
  constats: Constat[];
  critiques: number;
  lectureOk: boolean;
}

export async function cycle(cfg: Config, chaine: LecteurChaine, options: { sansEnvoi?: boolean; maintenant?: number } = {}): Promise<Bilan> {
  const maintenant = options.maintenant ?? Math.floor(Date.now() / 1000);
  const ref = lireReference(cfg.fichierReference);
  const chainId = await chaine.chainId();
  if (chainId !== ref.chainId) throw new Error(`le nœud est sur la chaîne ${chainId}, la référence sur ${ref.chainId}`);
  const reseau = RESEAUX[chainId] ?? `chaîne ${chainId}`;

  let e = charger(cfg.fichierEtat);
  if (e && e.chainId !== chainId) throw new Error(`état du veilleur pour la chaîne ${e.chainId} : utiliser un autre FICHIER_ETAT`);
  if (!e) {
    const depart = cfg.blocDepart ?? (ref.depuis ? await chaine.blocDeDate(ref.depuis) : 0n);
    e = { version: 1, chainId, blocTraite: (depart - 1n).toString(), veille: nouvelleVeille(cfg.surveillanceDepuis ?? maintenant), diffusion: nouvelleDiffusion(), echecs: 0 };
    console.log(`veilleur : premier cycle, lecture depuis le bloc ${depart} ; surveillance depuis ${new Date(e.veille.miseEnService * 1000).toISOString()}`);
  }

  let constats: Constat[];
  let tete: bigint;
  let depot = "non lu";
  let soldeRelais: string | undefined;
  let lectureOk = true;
  try {
    tete = (await chaine.dernierBloc()) - BigInt(cfg.confirmations);
    const de = BigInt(e.blocTraite) + 1n;
    const evenements = [];
    let inconnus = 0;
    for (let debut = de; debut <= tete; debut += BigInt(cfg.pasBlocs)) {
      const fin = debut + BigInt(cfg.pasBlocs) - 1n < tete ? debut + BigInt(cfg.pasBlocs) - 1n : tete;
      const lu = await chaine.journaux(ref, debut, fin);
      evenements.push(...lu.evenements);
      inconnus += lu.inconnus;
    }
    const etat = await chaine.etat(ref, tete);
    depot = ref.depotCible
      ? `${ethTexte(etat.solde)} (${(Number((etat.solde * 10_000n) / ref.depotCible) / 100).toFixed(1).replace(".", ",")} % du dépôt cible de ${ethTexte(ref.depotCible)})`
      : ethTexte(etat.solde);
    if (etat.soldeRelais !== undefined) soldeRelais = ethTexte(etat.soldeRelais);
    // Le journal se lit après les événements : une signature précède toujours sa dépense.
    let journal: LectureJournal | null = null;
    let journalErreur: string | undefined;
    if (cfg.journalSponsoring) {
      try {
        journal = existsSync(cfg.journalSponsoring) ? lireJournal(cfg.journalSponsoring) : { lignes: [], illisibles: 0 };
      } catch (x) {
        journalErreur = (x as Error).message;
      }
    }
    let annonces = null;
    let annoncesErreur: string | undefined;
    try {
      annonces = await chargerAnnonces(cfg.annonces);
    } catch (x) {
      annoncesErreur = (x as Error).message;
    }
    constats = analyser(
      {
        ref,
        maintenant,
        delaiAnnonce: cfg.delaiAnnonce,
        annoncesDepuis: cfg.annoncesDepuis,
        ...(cfg.budgetJournalier ? { budgetJournalier: cfg.budgetJournalier } : {}),
        evenements,
        inconnus,
        etat,
        journal,
        ...(journalErreur ? { journalErreur } : {}),
        annonces,
        ...(annoncesErreur ? { annoncesErreur } : {}),
        sante: await sante(cfg.urlSponsoring),
      },
      e.veille,
    );
    e.blocTraite = tete.toString();
    e.echecs = 0;
  } catch (x) {
    // Nœud indisponible : signalé après trois échecs consécutifs (15 minutes au rythme par défaut).
    e.echecs += 1;
    lectureOk = false;
    console.error(`veilleur : lecture impossible (${e.echecs}) : ${(x as Error).message}`);
    const persistants = Object.entries(e.diffusion.envoyes)
      .filter(([, v]) => v.persistant)
      .map(([cle, v]) => ({ cle, niveau: v.niveau, objet: v.objet, details: [], pour: v.pour, persistant: true }) as Constat);
    constats = [...persistants, ...(e.echecs >= 3 ? [{ cle: "lecture-impossible", niveau: "avertissement", objet: "Le veilleur ne lit plus la chaîne", details: [(x as Error).message], pour: ["exploitation"], persistant: true } as Constat] : [])];
    tete = BigInt(e.blocTraite);
  }

  const emis = trier(constats, e.diffusion, maintenant, cfg.rappel);
  consigner(cfg.dossierAlertes, emis, cfg.conservationMois, maintenant);
  for (const x of emis) if (!x.historique || x.niveau === "critique") console.log(`${x.historique ? "(historique) " : ""}[${x.niveau}]${x.rappel ? " (rappel)" : ""} ${x.objet}`);

  const file = e.diffusion.file;
  file.push(...composer(emis, cfg.destinataires, reseau));
  if (bilanDu(e.diffusion, maintenant, cfg.heureBilan)) {
    const depuis = maintenant - 86_400;
    const compte = { critique: 0, avertissement: 0, info: 0 };
    for (const v of Object.values(e.diffusion.envoyes)) if (v.derniere >= depuis) compte[v.niveau]++;
    const b = composerBilan(
      {
        reseau,
        bloc: tete,
        depot,
        ...(soldeRelais ? { relais: soldeRelais } : {}),
        conditions: constats.filter((c) => c.persistant).map((c) => `[${c.niveau}] ${c.objet}`),
        compte24h: compte,
        operationsEnAttente: Object.entries(e.veille.operations)
          .filter(([, o]) => !o.annulee && !o.executee)
          .map(([id, o]) => `${id} : ${o.appel}, échéance ${new Date(o.echeance * 1000).toISOString()}${o.annoncee ? ", annoncée" : ""}`),
        depenses: `${e.veille.depenses.length} rapprochée(s), ${ethTexte(e.veille.depenses.reduce((t, d) => t + BigInt(d.cout), 0n))}`,
        journal: cfg.journalSponsoring ? "lu" : "non configuré (instance publique : pas de rapprochement)",
      },
      cfg.destinataires,
    );
    if (b) file.push(b);
    e.diffusion.dernierBilan = maintenant;
  }
  if (!options.sansEnvoi && cfg.smtp) {
    const restants = [];
    for (const c of file) {
      try {
        await envoyer(c, cfg.smtp);
        console.log(`courriel envoyé à ${c.a.length} destinataire(s) : ${c.objet}`);
      } catch (x) {
        console.error(`courriel non remis (nouvel essai au prochain cycle) : ${(x as Error).message}`);
        restants.push(c);
      }
    }
    e.diffusion.file = restants.slice(-200);
  } else {
    e.diffusion.file = options.sansEnvoi || !cfg.smtp ? [] : file;
  }
  sauver(cfg.fichierEtat, e);
  return { constats, critiques: emis.filter((x) => x.niveau === "critique" && !x.historique).length, lectureOk };
}

async function principal() {
  const args = new Set(process.argv.slice(2));
  const cfg = lireConfig();
  const chaine = new ChaineViem(cfg.urlNoeud);
  if (!cfg.smtp && !args.has("--sans-envoi")) console.warn("veilleur : SMTP non configuré, alertes consignées seulement");
  if (args.has("--une-fois")) {
    const b = await cycle(cfg, chaine, { sansEnvoi: args.has("--sans-envoi") });
    process.exit(!b.lectureOk ? 3 : b.critiques > 0 ? 2 : 0);
  }
  console.log(`veilleur : un cycle toutes les ${cfg.intervalle} s, annonce exigée sous ${cfg.delaiAnnonce} s`);
  let arret = false;
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => (arret = true));
  while (!arret) {
    try {
      await cycle(cfg, chaine, { sansEnvoi: args.has("--sans-envoi") });
    } catch (x) {
      console.error(`veilleur : cycle interrompu : ${(x as Error).message}`);
    }
    for (let i = 0; i < cfg.intervalle && !arret; i++) await new Promise((r) => setTimeout(r, 1000));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) await principal();
