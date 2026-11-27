/**
 * Diffusion des constats (décision 0022) :
 *   - chaque constat nouveau est écrit dans le journal des alertes (JSONL, un fichier par
 *     mois, conservé 36 mois) ;
 *   - un événement n'est envoyé qu'une fois ; une condition est rappelée toutes les 24 h tant
 *     qu'elle dure, et sa levée est annoncée ;
 *   - critique et avertissement partent par courriel à leurs destinataires ; l'info reste
 *     au journal et dans le bilan quotidien ;
 *   - un bilan quotidien part à tous : son absence signale un veilleur arrêté.
 * Les courriels non remis restent en file et sont retentés au cycle suivant.
 */
import { appendFileSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Constat, Groupe, Niveau } from "./regles.ts";

export interface Envoi {
  premiere: number;
  derniere: number;
  objet: string;
  pour: Groupe[];
  persistant: boolean;
  niveau: Niveau;
}

export interface Courriel {
  a: string[];
  objet: string;
  corps: string;
}

export interface Diffusion {
  envoyes: Record<string, Envoi>;
  file: Courriel[];
  dernierBilan: number;
}

export interface Destinataires {
  signataires: string[];
  exploitation: string[];
}

export interface Emis extends Constat {
  horodatage: string;
  rappel?: boolean;
  levee?: boolean;
}

const RANG: Record<Niveau, number> = { critique: 0, avertissement: 1, info: 2 };
const ETIQUETTE: Record<Niveau, string> = { critique: "CRITIQUE", avertissement: "AVERTISSEMENT", info: "INFO" };

export function nouvelleDiffusion(): Diffusion {
  return { envoyes: {}, file: [], dernierBilan: 0 };
}

/** Sélectionne ce qui doit être émis ce cycle : nouveautés, rappels et levées. */
export function trier(constats: Constat[], d: Diffusion, maintenant: number, rappel: number): Emis[] {
  const h = new Date(maintenant * 1000).toISOString();
  const emis: Emis[] = [];
  const presents = new Set<string>();
  for (const c of constats) {
    presents.add(c.cle);
    const deja = d.envoyes[c.cle];
    if (!deja) {
      d.envoyes[c.cle] = { premiere: maintenant, derniere: maintenant, objet: c.objet, pour: c.pour, persistant: c.persistant, niveau: c.niveau };
      emis.push({ ...c, horodatage: h });
    } else if (c.persistant && maintenant - deja.derniere >= rappel) {
      deja.derniere = maintenant;
      emis.push({ ...c, horodatage: h, rappel: true });
    }
  }
  for (const [cle, e] of Object.entries(d.envoyes)) {
    if (e.persistant && !presents.has(cle)) {
      delete d.envoyes[cle];
      emis.push({ cle, niveau: "info", objet: `Levée : ${e.objet}`, details: [`Condition constatée depuis le ${new Date(e.premiere * 1000).toISOString()}`], pour: e.pour, persistant: false, horodatage: h, levee: true });
    } else if (!e.persistant && maintenant - e.derniere > 90 * 86_400) {
      delete d.envoyes[cle]; // les blocs anciens ne sont plus relus
    }
  }
  return emis;
}

/** Journal des alertes : `alertes-AAAA-MM.jsonl` ; les fichiers de plus de `mois` mois sont supprimés. */
export function consigner(dossier: string, emis: Emis[], mois: number, maintenant: number): void {
  mkdirSync(dossier, { recursive: true });
  const d = new Date(maintenant * 1000);
  const fichier = join(dossier, `alertes-${d.toISOString().slice(0, 7)}.jsonl`);
  for (const e of emis) appendFileSync(fichier, `${JSON.stringify(e)}\n`);
  const limite = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - mois, 1)).toISOString().slice(0, 7);
  for (const f of readdirSync(dossier)) {
    const m = /^alertes-(\d{4}-\d{2})\.jsonl$/.exec(f);
    if (m && m[1]! < limite) rmSync(join(dossier, f));
  }
}

function bloc(e: Emis): string {
  const tete = `[${ETIQUETTE[e.niveau]}]${e.rappel ? " (rappel)" : ""} ${e.objet}`;
  return [tete, ...e.details.map((x) => `  - ${x}`), ...(e.reflexe ? [`  > Que faire : ${e.reflexe}`] : [])].join("\n");
}

const PIED =
  "\n--\nVeilleur de l'éditeur (décision 0022). Il ne détient aucune clé et ne peut rien signer.\n" +
  "Ne jamais signer sur la seule foi de ce message : vérifier avec operation_safe.py et l'écran du portefeuille.\n";

/** Compose les courriels du cycle : un par groupe de destinataires, les plus graves d'abord. */
export function composer(emis: Emis[], dest: Destinataires, reseau: string): Courriel[] {
  const envoyables = emis.filter((e) => !e.historique && (e.niveau !== "info" || e.levee)).sort((x, y) => RANG[x.niveau] - RANG[y.niveau]);
  // Chaque destinataire reçoit l'union de ses groupes ; un courriel par contenu distinct.
  const parContenu = new Map<string, { a: string[]; pour: Emis[] }>();
  for (const adresse of new Set([...dest.signataires, ...dest.exploitation])) {
    const groupes = (["signataires", "exploitation"] as Groupe[]).filter((g) => dest[g].includes(adresse));
    const pour = envoyables.filter((e) => e.pour.some((g) => groupes.includes(g)));
    if (pour.length === 0) continue;
    const cle = pour.map((e) => e.cle).join("|");
    const c = parContenu.get(cle) ?? { a: [], pour };
    c.a.push(adresse);
    parContenu.set(cle, c);
  }
  return [...parContenu.values()].map(({ a, pour }) => {
    const pire = pour[0]!;
    const objet = `[${reseau}] ${ETIQUETTE[pire.niveau]} : ${pire.objet}${pour.length > 1 ? ` (+${pour.length - 1})` : ""}`;
    return { a, objet, corps: `Réseau : ${reseau}\n\n${pour.map(bloc).join("\n\n")}\n${PIED}` };
  });
}

export interface Resume {
  reseau: string;
  bloc: bigint;
  depot: string;
  relais?: string;
  conditions: string[];
  compte24h: Record<Niveau, number>;
  operationsEnAttente: string[];
  depenses: string;
  journal: string;
}

/** Bilan quotidien à heure fixe (UTC) : vrai si l'heure est passée et le bilan du jour pas encore fait. */
export function bilanDu(d: Diffusion, maintenant: number, heure: number): boolean {
  const jour = Math.floor(maintenant / 86_400) * 86_400 + heure * 3600;
  const echeance = maintenant >= jour ? jour : jour - 86_400;
  return d.dernierBilan < echeance;
}

export function composerBilan(r: Resume, dest: Destinataires): Courriel | null {
  const a = [...new Set([...dest.signataires, ...dest.exploitation])];
  if (a.length === 0) return null;
  const corps = [
    `Réseau : ${r.reseau} ; dernier bloc lu : ${r.bloc}`,
    `Dépôt du paymaster : ${r.depot}`,
    ...(r.relais ? [`Adresse de relais : ${r.relais}`] : []),
    `Constats des dernières 24 h : ${r.compte24h.critique} critique(s), ${r.compte24h.avertissement} avertissement(s), ${r.compte24h.info} info(s)`,
    `Conditions en cours : ${r.conditions.length ? `\n${r.conditions.map((c) => `  - ${c}`).join("\n")}` : "aucune"}`,
    `Opérations du timelock en attente : ${r.operationsEnAttente.length ? `\n${r.operationsEnAttente.map((c) => `  - ${c}`).join("\n")}` : "aucune"}`,
    `Dépenses du paymaster sur 24 h : ${r.depenses}`,
    `Journal du sponsoring : ${r.journal}`,
  ].join("\n");
  const etat = r.conditions.length ? `${r.conditions.length} condition(s) en cours` : "rien à signaler";
  return { a, objet: `[${r.reseau}] Bilan quotidien du veilleur : ${etat}`, corps: `${corps}\n${PIED}` };
}
