/**
 * Jetons d'API des revendeurs (décision 0014) : ils authentifient l'accès au calcul du
 * HMAC pour l'émission.
 *
 * - Un jeton est lié à **une adresse de revendeur**. Le service vérifie en plus, à chaque
 *   demande, que cette adresse a le rôle `REVENDEUR` dans le registre : une révocation dans
 *   le registre coupe l'accès sans autre synchronisation.
 * - Seule l'**empreinte** SHA-256 du jeton est conservée ; le jeton en clair n'est affiché
 *   qu'une fois, à sa création.
 */
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { getAddress, isAddress, type Address } from "viem";

export interface EntreeJeton {
  empreinte: string;
  revendeur: Address;
  libelle: string;
  cree: string;
  revoque?: string;
}

const PREFIXE = "ptk_";

function empreinte(jeton: string): string {
  return createHash("sha256").update(jeton, "utf8").digest("hex");
}

export class MagasinJetons {
  private readonly fichier: string;

  constructor(fichier: string) {
    this.fichier = fichier;
  }

  lister(): EntreeJeton[] {
    if (!existsSync(this.fichier)) return [];
    return JSON.parse(readFileSync(this.fichier, "utf8")) as EntreeJeton[];
  }

  private ecrire(entrees: EntreeJeton[]): void {
    const provisoire = `${this.fichier}.tmp`;
    writeFileSync(provisoire, `${JSON.stringify(entrees, null, 2)}\n`, { mode: 0o600 });
    renameSync(provisoire, this.fichier);
  }

  /** Crée un jeton pour `revendeur` et le renvoie en clair, une seule fois. */
  creer(revendeur: string, libelle: string): string {
    if (!isAddress(revendeur)) throw new Error("adresse de revendeur invalide");
    const jeton = `${PREFIXE}${randomBytes(32).toString("base64url")}`;
    const entrees = this.lister();
    entrees.push({
      empreinte: empreinte(jeton),
      revendeur: getAddress(revendeur),
      libelle,
      cree: new Date().toISOString(),
    });
    this.ecrire(entrees);
    return jeton;
  }

  /** Révoque tous les jetons actifs de `revendeur` ; renvoie leur nombre. */
  revoquer(revendeur: string): number {
    if (!isAddress(revendeur)) throw new Error("adresse de revendeur invalide");
    const cible = getAddress(revendeur);
    const maintenant = new Date().toISOString();
    let n = 0;
    const entrees = this.lister().map((e) => {
      if (e.revendeur !== cible || e.revoque) return e;
      n++;
      return { ...e, revoque: maintenant };
    });
    this.ecrire(entrees);
    return n;
  }

  /** Entrée du jeton s'il existe et n'est pas révoqué, sinon `null`. */
  authentifier(jeton: string): EntreeJeton | null {
    if (!jeton.startsWith(PREFIXE)) return null;
    const e = empreinte(jeton);
    return this.lister().find((x) => x.empreinte === e && !x.revoque) ?? null;
  }
}
