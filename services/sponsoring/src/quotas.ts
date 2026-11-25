/**
 * Quotas du service de sponsoring et réponse à l'abus (décision 0021).
 *
 * | Règle | Valeur par défaut |
 * |---|---|
 * | Compte détenteur | 5 opérations par 24 h, 20 par 30 jours |
 * | Transferts d'un même jeton | 3 par 30 jours |
 * | Déclaration de vol ou de perte | toujours sponsorisée (hors budget global) ; le retour à « actif » compte |
 * | Revendeur (émissions) | 100 par 24 h |
 * | Budget global | coût maximal signé ≤ 25 % du dépôt cible par 24 h |
 * | Abus répété | 3 refus pour quota en 24 h : compte bloqué 30 jours |
 *
 * Un refus n'empêche rien sur la chaîne : le compte peut toujours payer lui-même son gaz
 * (mode de repli, décision 0004). Les revendeurs ne sont pas bloqués automatiquement : un
 * dépassement est signalé (alerte), la suspension est décidée par l'éditeur
 * (`administrer.ts bloquer`), avec la coupure du jeton d'API (0014).
 *
 * L'état (horodatages, coûts, blocages) est conservé dans un fichier JSON, élagué au-delà
 * de 30 jours. Il ne contient que des adresses et des identifiants de jeton.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { Fonction } from "./regles.ts";
import { STATUT } from "./regles.ts";

const JOUR = 24 * 3600 * 1000;
const MOIS = 30 * JOUR;

export interface ReglesQuotas {
  compteParJour: number;
  compteParMois: number;
  transfertsParJetonParMois: number;
  revendeurParJour: number;
  /** Budget global : somme des coûts maximaux signés sur 24 h, en wei. */
  budgetJournalier: bigint;
  refusAvantBlocage: number;
  dureeBlocage: number;
}

export const REGLES_PAR_DEFAUT: ReglesQuotas = {
  compteParJour: 5,
  compteParMois: 20,
  transfertsParJetonParMois: 3,
  revendeurParJour: 100,
  budgetJournalier: 5_000_000_000_000_000n, // 25 % de 0,02 ETH
  refusAvantBlocage: 3,
  dureeBlocage: MOIS,
};

export interface Demande {
  compte: string;
  fonction: Fonction;
  jeton?: bigint;
  statutVise?: number;
  coutMax: bigint;
}

export type Verdict =
  | { ok: true; exempte: boolean }
  | { ok: false; code: 403 | 429 | 503; erreur: string; attente?: number; alerte?: string; blocage?: boolean };

interface Etat {
  /** Horodatages (ms) par clé : `compte:…`, `transfert:…`, `revendeur:…`, `refus:…`. */
  evenements: Record<string, number[]>;
  /** Coûts maximaux signés : [horodatage, wei]. */
  depenses: [number, string][];
  /** Comptes bloqués : adresse → fin du blocage (ms) et motif. */
  bloques: Record<string, { jusqua: number; motif: string }>;
}

export class Quotas {
  private etat: Etat;
  private readonly regles: ReglesQuotas;
  private readonly fichier: string | null;

  constructor(regles: ReglesQuotas = REGLES_PAR_DEFAUT, fichier: string | null = null) {
    this.regles = regles;
    this.fichier = fichier;
    this.etat = { evenements: {}, depenses: [], bloques: {} };
    this.recharger();
  }

  /**
   * Relit le fichier avant chaque décision : un blocage posé par `administrer.ts` pendant
   * que le service tourne n'est pas écrasé. Suffisant au volume du pilote (instance unique).
   */
  private recharger(): void {
    if (this.fichier && existsSync(this.fichier)) this.etat = JSON.parse(readFileSync(this.fichier, "utf8")) as Etat;
  }

  private compter(cle: string, depuis: number): number {
    return (this.etat.evenements[cle] ?? []).filter((t) => t > depuis).length;
  }

  /** Attente (s) avant que le plus ancien événement de la fenêtre sorte. */
  private attente(cle: string, fenetre: number, maintenant: number): number {
    const dans = (this.etat.evenements[cle] ?? []).filter((t) => t > maintenant - fenetre);
    return dans.length ? Math.ceil((dans[0]! + fenetre - maintenant) / 1000) : 0;
  }

  private ajouter(cle: string, t: number): void {
    (this.etat.evenements[cle] ??= []).push(t);
  }

  depense24h(maintenant: number): bigint {
    return this.etat.depenses.filter(([t]) => t > maintenant - JOUR).reduce((s, [, w]) => s + BigInt(w), 0n);
  }

  bloque(compte: string, maintenant: number): { jusqua: number; motif: string } | null {
    this.recharger();
    const b = this.etat.bloques[compte.toLowerCase()];
    return b && b.jusqua > maintenant ? b : null;
  }

  /**
   * Décide sans rien enregistrer, sauf un refus pour quota (qui peut mener au blocage).
   * `revendeur` : vrai si l'émetteur a le rôle `REVENDEUR` (lu sur la chaîne).
   */
  evaluer(d: Demande, maintenant: number): Verdict {
    const compte = d.compte.toLowerCase();
    const b = this.bloque(compte, maintenant);
    if (b) return { ok: false, code: 403, erreur: `compte bloqué jusqu'au ${new Date(b.jusqua).toISOString()} (${b.motif})` };

    if (this.depense24h(maintenant) + d.coutMax > this.regles.budgetJournalier) {
      return { ok: false, code: 503, erreur: "budget journalier du sponsoring atteint", alerte: "budget journalier atteint" };
    }

    if (d.fonction === "emettre") {
      if (this.compter(`revendeur:${compte}`, maintenant - JOUR) >= this.regles.revendeurParJour) {
        return {
          ok: false,
          code: 429,
          erreur: "quota d'émissions sponsorisées du revendeur atteint",
          attente: this.attente(`revendeur:${compte}`, JOUR, maintenant),
          alerte: `revendeur ${compte} : quota d'émissions atteint`,
        };
      }
      return { ok: true, exempte: false };
    }

    // Déclaration de vol ou de perte : jamais refusée pour quota.
    if (d.fonction === "modifierStatut" && (d.statutVise === STATUT.vole || d.statutVise === STATUT.perdu)) {
      return { ok: true, exempte: true };
    }

    const depasse = (cle: string, fenetre: number, limite: number) =>
      this.compter(cle, maintenant - fenetre) >= limite ? this.attente(cle, fenetre, maintenant) : 0;
    let attente = depasse(`compte:${compte}`, JOUR, this.regles.compteParJour) || depasse(`compte:${compte}`, MOIS, this.regles.compteParMois);
    let erreur = "quota d'opérations sponsorisées du compte atteint";
    if (!attente && d.fonction === "transferFrom" && d.jeton !== undefined) {
      attente = depasse(`transfert:${d.jeton}`, MOIS, this.regles.transfertsParJetonParMois);
      erreur = "quota de transferts sponsorisés de ce jeton atteint";
    }
    if (!attente) return { ok: true, exempte: false };

    // Refus pour quota : compté ; au-delà du seuil, blocage du compte.
    this.ajouter(`refus:${compte}`, maintenant);
    if (this.compter(`refus:${compte}`, maintenant - JOUR) >= this.regles.refusAvantBlocage) {
      this.etat.bloques[compte] = { jusqua: maintenant + this.regles.dureeBlocage, motif: "refus répétés pour quota" };
      this.sauver(maintenant);
      return { ok: false, code: 403, erreur: `${erreur} ; compte bloqué ${Math.round(this.regles.dureeBlocage / JOUR)} jours`, blocage: true, alerte: `compte ${compte} bloqué` };
    }
    this.sauver(maintenant);
    return { ok: false, code: 429, erreur, attente };
  }

  /** Enregistre une opération signée. */
  enregistrer(d: Demande, exempte: boolean, maintenant: number): void {
    this.recharger();
    const compte = d.compte.toLowerCase();
    if (d.fonction === "emettre") this.ajouter(`revendeur:${compte}`, maintenant);
    else if (!exempte) {
      this.ajouter(`compte:${compte}`, maintenant);
      if (d.fonction === "transferFrom" && d.jeton !== undefined) this.ajouter(`transfert:${d.jeton}`, maintenant);
    }
    this.etat.depenses.push([maintenant, d.coutMax.toString()]);
    this.sauver(maintenant);
  }

  bloquer(compte: string, jours: number, motif: string, maintenant: number): void {
    this.recharger();
    this.etat.bloques[compte.toLowerCase()] = { jusqua: maintenant + jours * JOUR, motif };
    this.sauver(maintenant);
  }

  debloquer(compte: string, maintenant: number): boolean {
    this.recharger();
    const present = compte.toLowerCase() in this.etat.bloques;
    delete this.etat.bloques[compte.toLowerCase()];
    delete this.etat.evenements[`refus:${compte.toLowerCase()}`];
    this.sauver(maintenant);
    return present;
  }

  bloques(maintenant: number): [string, { jusqua: number; motif: string }][] {
    this.recharger();
    return Object.entries(this.etat.bloques).filter(([, b]) => b.jusqua > maintenant);
  }

  /** Élague au-delà de 30 jours et écrit l'état (écriture atomique par renommage). */
  private sauver(maintenant: number): void {
    for (const [cle, ts] of Object.entries(this.etat.evenements)) {
      const gardes = ts.filter((t) => t > maintenant - MOIS);
      if (gardes.length) this.etat.evenements[cle] = gardes;
      else delete this.etat.evenements[cle];
    }
    this.etat.depenses = this.etat.depenses.filter(([t]) => t > maintenant - JOUR);
    for (const [c, b] of Object.entries(this.etat.bloques)) if (b.jusqua <= maintenant) delete this.etat.bloques[c];
    if (!this.fichier) return;
    writeFileSync(`${this.fichier}.tmp`, JSON.stringify(this.etat));
    renameSync(`${this.fichier}.tmp`, this.fichier);
  }
}
