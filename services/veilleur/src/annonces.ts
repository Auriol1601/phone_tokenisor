/**
 * Avis publics de l'éditeur (décision 0020 § 6) : le veilleur cherche l'identifiant d'une
 * opération du timelock dans les avis publiés. Il ne publie rien (décision 0022) : une
 * annonce automatique « annoncerait » aussi une opération malveillante.
 *
 * Source : un dossier (copie du dépôt public, `docs/annonces/`) ou l'URL d'une page qui
 * cite les identifiants (page des avis du site de l'éditeur).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface Annonces {
  /** Vrai si un avis cite cet identifiant (0x + 64 chiffres hexadécimaux). */
  cite(id: string): boolean;
}

export async function chargerAnnonces(source: string | undefined): Promise<Annonces | null> {
  if (!source) return null;
  let texte: string;
  if (/^https?:\/\//.test(source)) {
    const r = await fetch(source, { signal: AbortSignal.timeout(20_000), headers: { accept: "text/plain, text/html, text/markdown" } });
    if (!r.ok) throw new Error(`avis publics : HTTP ${r.status}`);
    texte = await r.text();
  } else {
    texte = readdirSync(source)
      .filter((f) => f.endsWith(".md"))
      .map((f) => readFileSync(join(source, f), "utf8"))
      .join("\n");
  }
  const bas = texte.toLowerCase();
  return { cite: (id) => bas.includes(id.toLowerCase()) };
}
