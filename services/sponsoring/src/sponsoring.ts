/**
 * Décision de sponsoring d'une opération ERC-4337 (décision 0021).
 *
 * Ordre des contrôles :
 *   1. forme de l'opération ;
 *   2. règles (appel autorisé P1, en-tête du paymaster, fabrique, plafonds de gaz et de prix) ;
 *   3. quotas, blocage et budget global ;
 *   4. chaîne : le compte existe (ou l'opération le déploie), et l'appel au registre,
 *      simulé depuis le compte, réussirait ; on ne paie pas une opération vouée à l'échec ;
 *   5. signature par le coffre, sur une fenêtre courte (`validUntil`) ;
 *   6. enregistrement du quota et ligne de journal.
 *
 * Rien n'est signé sans passer les cinq premières étapes. La signature couvre toute
 * l'opération sauf la signature du compte (P2) : la modifier ensuite l'invalide.
 */
import { type Address, concat, type Hex, toHex } from "viem";
import { Quotas } from "./quotas.ts";
import { analyser, condensat, hashOperation, lireOperation, type Plafonds, POINT_ENTREE_V07 } from "./regles.ts";
import type { Signataire } from "./signature.ts";

/** Lecture de la chaîne, isolée pour les tests. */
export interface Chaine {
  chainId: number;
  prixDeBase(): Promise<bigint>;
  aDuCode(adresse: Address): Promise<boolean>;
  /** Vrai si `donnees`, appelé depuis `depuis` vers `vers`, ne reviendrait pas en erreur. */
  simuler(depuis: Address, vers: Address, donnees: Hex): Promise<boolean>;
}

export interface Contexte {
  paymaster: Address;
  registre: Address;
  chaine: Chaine;
  signataire: Signataire;
  quotas: Quotas;
  plafonds: Plafonds;
  /** Point d'entrée du paymaster (défaut : v0.7), pour le `userOpHash` du journal. */
  pointEntree?: Address;
  /** Durée de validité d'une signature, en secondes. */
  validite: number;
  maintenant?: () => number;
}

export interface EntreeJournal {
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
  /** `userOpHash` de l'opération signée : clé du rapprochement par le veilleur (décision 0022). */
  userOpHash?: Hex;
  signataire: Address;
}

export type Resultat =
  | { ok: true; reponse: { paymasterAndData: Hex; validAfter: number; validUntil: number; signataire: Address }; journal: EntreeJournal }
  | { ok: false; code: number; erreur: string; attente?: number; journal: EntreeJournal };

export async function sponsoriser(corps: unknown, ctx: Contexte): Promise<Resultat> {
  const maintenant = (ctx.maintenant ?? Date.now)();
  const base = { horodatage: new Date(maintenant).toISOString(), signataire: ctx.signataire.adresse };
  const refuser = (code: number, erreur: string, extra: Partial<EntreeJournal> = {}, attente?: number): Resultat => ({
    ok: false,
    code,
    erreur,
    ...(attente ? { attente } : {}),
    journal: { ...base, decision: "refusee", code, motif: erreur, ...extra },
  });

  // 1. Forme.
  const op = lireOperation((corps as { operation?: unknown } | null)?.operation);
  if (!op) return refuser(400, "opération mal formée");

  // 2. Règles.
  const analyse = analyser(op, ctx.paymaster, ctx.registre, await ctx.chaine.prixDeBase(), ctx.plafonds);
  if (!analyse.ok) return refuser(analyse.code, analyse.erreur, { compte: op.sender });
  const a = analyse.appel;
  const detail: Partial<EntreeJournal> = {
    compte: op.sender,
    fonction: a.fonction,
    ...(a.jeton !== undefined ? { jeton: a.jeton.toString() } : {}),
    coutMaxWei: a.coutMax.toString(),
  };

  // 3. Quotas.
  const demande = { compte: op.sender, fonction: a.fonction, jeton: a.jeton, statutVise: a.statutVise, coutMax: a.coutMax };
  const verdict = ctx.quotas.evaluer(demande, maintenant);
  if (!verdict.ok) {
    return refuser(verdict.code, verdict.erreur, { ...detail, ...(verdict.alerte ? { alerte: verdict.alerte } : {}) }, verdict.attente);
  }

  // 4. Chaîne.
  const existe = await ctx.chaine.aDuCode(op.sender);
  if (a.deploiement === existe) {
    return refuser(422, a.deploiement ? "le compte existe déjà : initCode inutile" : "compte non déployé : initCode attendu", detail);
  }
  if (!(await ctx.chaine.simuler(op.sender, ctx.registre, a.donnees))) {
    return refuser(422, "l'appel au registre échouerait (droits, statut ou jeton)", detail);
  }

  // 5. Signature par le coffre.
  const validAfter = 0;
  const validUntil = Math.floor(maintenant / 1000) + ctx.validite;
  const aSigner = condensat(op, ctx.paymaster, ctx.chaine.chainId, validAfter, validUntil);
  const signature = await ctx.signataire.signer(aSigner);
  const paymasterAndData = concat([op.paymasterAndData, toHex(validAfter, { size: 6 }), toHex(validUntil, { size: 6 }), signature]);

  // 6. Quota et journal.
  ctx.quotas.enregistrer(demande, verdict.exempte, maintenant);
  const userOpHash = hashOperation(op, paymasterAndData, ctx.pointEntree ?? POINT_ENTREE_V07, ctx.chaine.chainId);
  return {
    ok: true,
    reponse: { paymasterAndData, validAfter, validUntil, signataire: ctx.signataire.adresse },
    journal: { ...base, decision: "signee", code: 200, ...detail, validUntil, userOpHash },
  };
}
