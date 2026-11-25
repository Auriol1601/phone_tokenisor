/**
 * Rapprochement de la dépense du paymaster avec le journal du service de sponsoring
 * (décision 0021 § 5, décision 0022).
 *
 * Chaque `UserOperationEvent` payé par un de nos paymasters doit correspondre à une ligne
 * « signee » du journal :
 *   - par son `userOpHash`, que le service inscrit depuis le 2026-11-25 ;
 *   - à défaut, pour les lignes plus anciennes sans `userOpHash`, par une fenêtre : même
 *     compte, ligne écrite avant l'opération, signature encore valide au bloc, coût réel
 *     au plus égal au coût maximal signé, ligne non déjà utilisée.
 * Une dépense sans ligne signifie que la clé de sponsoring a signé hors du service : on la
 * traite comme une compromission (0021 § 7).
 */
import { readFileSync } from "node:fs";
import type { Address, Hex } from "viem";

export interface LigneJournal {
  horodatage: string;
  decision: "signee" | "refusee";
  code: number;
  motif?: string;
  alerte?: string;
  compte?: Address;
  fonction?: string;
  jeton?: string;
  coutMaxWei?: string;
  validUntil?: number;
  userOpHash?: Hex;
  signataire?: Address;
}

export interface LectureJournal {
  lignes: LigneJournal[];
  illisibles: number;
}

/** Lit le journal JSONL ; une ligne mal formée est comptée, pas fatale. */
export function lireJournal(chemin: string): LectureJournal {
  const lignes: LigneJournal[] = [];
  let illisibles = 0;
  for (const brut of readFileSync(chemin, "utf8").split("\n")) {
    if (!brut.trim()) continue;
    try {
      const l = JSON.parse(brut) as LigneJournal;
      if (typeof l.horodatage === "string" && (l.decision === "signee" || l.decision === "refusee")) lignes.push(l);
      else illisibles++;
    } catch {
      illisibles++;
    }
  }
  return { lignes, illisibles };
}

export interface Depense {
  userOpHash: Hex;
  compte: Address;
  paymaster: Address;
  coutReel: bigint;
  horodatage: number;
}

export const cleLigne = (l: LigneJournal): string => l.userOpHash?.toLowerCase() ?? `${l.horodatage}|${l.compte?.toLowerCase()}|${l.validUntil}`;

export type Rapprochement = { ligne: LigneJournal; mode: "userOpHash" | "fenetre" } | { ligne: null; motif: string };

/** Marge d'horloge entre l'hôte du service et l'horodatage du bloc, en secondes. */
const MARGE = 120;

export function rapprocher(d: Depense, lignes: LigneJournal[], utilisees: Set<string>): Rapprochement {
  const hash = d.userOpHash.toLowerCase();
  const exacte = lignes.find((l) => l.decision === "signee" && l.userOpHash?.toLowerCase() === hash);
  if (exacte) return { ligne: exacte, mode: "userOpHash" };
  const candidates = lignes.filter(
    (l) =>
      l.decision === "signee" &&
      !l.userOpHash &&
      l.compte?.toLowerCase() === d.compte.toLowerCase() &&
      !utilisees.has(cleLigne(l)) &&
      Date.parse(l.horodatage) / 1000 <= d.horodatage + MARGE &&
      (l.validUntil ?? 0) + MARGE >= d.horodatage &&
      BigInt(l.coutMaxWei ?? "0") >= d.coutReel,
  );
  if (candidates.length > 0) return { ligne: candidates[0]!, mode: "fenetre" };
  return { ligne: null, motif: "aucune ligne « signee » du journal ne correspond (userOpHash, ou compte et fenêtre de validité)" };
}
