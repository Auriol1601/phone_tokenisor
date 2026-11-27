/**
 * Compteurs à fenêtre glissante de la passerelle (décision 0024) : dépôts par revendeur,
 * transactions relayées par compte, dépense du relais sur 24 h.
 *
 * L'état tient dans un fichier JSON : un redémarrage ne remet pas les quotas à zéro. Il ne
 * contient que des adresses déjà publiques sur la chaîne, jamais d'adresse IP. Les entrées
 * de plus de 31 jours sont oubliées.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

const CONSERVATION = 31 * 86_400;

export class Compteurs {
  private readonly fichier: string | undefined;
  private entrees: Record<string, [number, string][]> = {};

  constructor(fichier?: string) {
    this.fichier = fichier;
    if (fichier && existsSync(fichier)) {
      this.entrees = JSON.parse(readFileSync(fichier, "utf8")) as Record<string, [number, string][]>;
    }
  }

  /** Nombre d'entrées de `cle` dans les `fenetre` dernières secondes. */
  nombre(cle: string, fenetre: number, maintenant: number): number {
    return (this.entrees[cle] ?? []).filter(([t]) => t > maintenant - fenetre).length;
  }

  /** Somme des quantités de `cle` dans les `fenetre` dernières secondes. */
  total(cle: string, fenetre: number, maintenant: number): bigint {
    return (this.entrees[cle] ?? []).filter(([t]) => t > maintenant - fenetre).reduce((s, [, q]) => s + BigInt(q), 0n);
  }

  ajouter(cle: string, quantite: bigint, maintenant: number): void {
    (this.entrees[cle] ??= []).push([maintenant, quantite.toString()]);
    for (const [k, liste] of Object.entries(this.entrees)) {
      const gardees = liste.filter(([t]) => t > maintenant - CONSERVATION);
      if (gardees.length) this.entrees[k] = gardees;
      else delete this.entrees[k];
    }
    this.enregistrer();
  }

  private enregistrer(): void {
    if (!this.fichier) return;
    const provisoire = `${this.fichier}.tmp`;
    writeFileSync(provisoire, JSON.stringify(this.entrees));
    renameSync(provisoire, this.fichier);
  }
}
