/**
 * Règles du veilleur (décision 0022) : d'une lecture de la chaîne, du journal du sponsoring
 * et des avis publics, tirer des constats. Aucune entrée/sortie ici : tout est testable.
 *
 * Deux sortes de constats :
 *   - **événement** (une fois) : une programmation, un changement de signataire, une
 *     dépense hors journal… Clé unique (transaction et rang du journal) ;
 *   - **condition** (persistante) : signataires différents de la référence, dépôt bas,
 *     annonce manquante… Rappelée chaque jour tant qu'elle dure, levée quand elle cesse.
 *
 * Chaque constat dit à qui il va (signataires, exploitation) et renvoie, quand il y a lieu,
 * à la fiche réflexe de la procédure du signataire.
 */
import type { Address, Hex } from "viem";
import type { Annonces } from "./annonces.ts";
import type { Reference } from "./config.ts";
import { APPELS_PREVUS_SAFE, decoderAppel, ethTexte, type Evenement, ROLES } from "./evenements.ts";
import { cleLigne, type LectureJournal, rapprocher } from "./rapprochement.ts";

export type Niveau = "critique" | "avertissement" | "info";
export type Groupe = "signataires" | "exploitation";

export interface Constat {
  cle: string;
  niveau: Niveau;
  objet: string;
  details: string[];
  reflexe?: string;
  pour: Groupe[];
  persistant: boolean;
  /** Événement antérieur à la mise en service : consigné, jamais envoyé. */
  historique?: boolean;
}

export interface EtatChaine {
  bloc: bigint;
  horodatage: number;
  signataires: Address[];
  seuil: number;
  modules: Address[];
  garde: Address;
  delaiTimelock: number;
  implementation: Address;
  proprietairePaymaster: Address;
  signatairePaymaster: Address;
  solde: bigint;
  soldePrecedent?: bigint;
  /** Solde de l'adresse de relais de la passerelle (0024 § 5). */
  soldeRelais?: bigint;
}

export interface OperationSuivie {
  programmee: number;
  bloc: string;
  transaction: Hex;
  appel: string;
  echeance: number;
  annoncee?: number;
  annulee?: number;
  executee?: number;
}

export interface Veille {
  operations: Record<string, OperationSuivie>;
  /** Lignes du journal déjà rapprochées (clé → horodatage de la dépense). */
  lignesUtilisees: Record<string, number>;
  /** Dernière ligne du journal examinée pour ses alertes (horodatage ISO). */
  journalLuJusqua: string;
  /** Dépenses rapprochées des dernières 24 h, pour le bilan. */
  depenses: { horodatage: number; cout: string; mode: string }[];
  miseEnService: number;
}

export interface SanteService {
  ok: boolean;
  paymaster?: string;
  signataire?: string;
  erreur?: string;
}

export interface Lecture {
  ref: Reference;
  maintenant: number;
  delaiAnnonce: number;
  annoncesDepuis: number;
  budgetJournalier?: bigint;
  evenements: Evenement[];
  inconnus: number;
  etat: EtatChaine;
  /** `null` : journal non configuré (instance publique). */
  journal: LectureJournal | null;
  journalErreur?: string;
  annonces: Annonces | null;
  annoncesErreur?: string;
  sante?: SanteService | null;
}

const TOUS: Groupe[] = ["signataires", "exploitation"];
const EXPLOITATION: Groupe[] = ["exploitation"];
const JOUR = 86_400;

const REFLEXE_SUSPECTE =
  "Fiche réflexe « Mise à jour suspecte » (procédure du signataire § 5) : préparer l'annulation " +
  "(operation_safe.py preparer annuler <id>), deux signatures avant l'échéance, avis public.";
const REFLEXE_SIGNATAIRE =
  "Si ce changement n'a pas été décidé : compromission (décision 0020 § 8). Prévenir les autres " +
  "signataires par un canal connu, contrôler l'historique de la Safe, annuler toute opération en attente non reconnue.";
const REFLEXE_CLE_SPONSORING =
  "Compromission présumée de la clé de sponsoring (décision 0021 § 7) : dans l'heure, arrêter le service, " +
  "puis retirer tout le dépôt par la Safe (operation_safe.py preparer retirer-fonds <trésorerie> tout), en urgence ; " +
  "ensuite rotation de la clé et examen des journaux du coffre.";
const REFLEXE_DEPOT =
  "Réapprovisionner (procédure du signataire, « Réapprovisionner le paymaster ») : " +
  "operation_safe.py preparer alimenter-paymaster complement, deux signatures.";

const REFLEXE_RELAIS =
  "Réapprovisionner l'adresse de relais (procédure du signataire, « Réapprovisionner l'adresse de relais ») : " +
  "operation_safe.py preparer alimenter-relais complement, deux signatures. En attendant, les applications " +
  "peuvent passer par un autre bundler ou relais (décision 0024).";

const iso = (t: number) => `${new Date(t * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC`;
const memes = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function nouvelleVeille(miseEnService: number): Veille {
  return { operations: {}, lignesUtilisees: {}, journalLuJusqua: "", depenses: [], miseEnService };
}

export function analyser(l: Lecture, v: Veille): Constat[] {
  const constats: Constat[] = [];
  const { ref } = l;
  const nomContrat = (a: Address): string => {
    for (const [nom, adr] of [
      ["timelock", ref.timelock],
      ["Safe", ref.multisig],
      ["registre", ref.registre],
      ["paymaster", ref.paymaster],
      ["paymaster précédent", ref.paymasterPrecedent],
      ["point d'entrée", ref.entryPoint],
      ["adresse de relais", ref.relais],
    ] as const) {
      if (adr && memes(a, adr)) return nom;
    }
    return a;
  };
  const evenement = (e: Evenement, niveau: Niveau, objet: string, details: string[], pour: Groupe[], reflexe?: string) =>
    constats.push({
      cle: `${e.transaction}:${e.index}`,
      niveau,
      objet,
      details: [...details, `Transaction : ${e.transaction} (bloc ${e.bloc}, ${iso(e.horodatage)})`],
      ...(reflexe ? { reflexe } : {}),
      pour,
      persistant: false,
      ...(e.horodatage < v.miseEnService ? { historique: true } : {}),
    });
  const condition = (cle: string, niveau: Niveau, objet: string, details: string[], pour: Groupe[], reflexe?: string) =>
    constats.push({ cle, niveau, objet, details, ...(reflexe ? { reflexe } : {}), pour, persistant: true });

  // -------------------------------------------------------------------------
  // 1. Événements
  // -------------------------------------------------------------------------
  const lignes = l.journal?.lignes ?? [];
  const utilisees = new Set(Object.keys(v.lignesUtilisees));
  for (const e of l.evenements) {
    const a = e.args;
    const sur = nomContrat(e.contrat);
    switch (e.nom) {
      case "CallScheduled": {
        const id = a.id as Hex;
        const appel = decoderAppel(a.data as Hex);
        const echeance = e.horodatage + Number(a.delay as bigint);
        v.operations[id] ??= { programmee: e.horodatage, bloc: e.bloc.toString(), transaction: e.transaction, appel: appel.texte, echeance };
        evenement(
          e,
          "avertissement",
          `Opération programmée dans le timelock : ${appel.libelle}`,
          [
            `Identifiant : ${id}`,
            `Appel : ${nomContrat(a.target as Address)} — ${appel.texte}`,
            `Exécutable à partir du ${iso(echeance)}`,
            `Vérifier : python -I script/operation_safe.py examiner ${id}`,
            e.horodatage >= l.annoncesDepuis
              ? `Avis public attendu avant le ${iso(e.horodatage + l.delaiAnnonce)} (décision 0020 § 6)`
              : "Programmée avant la règle d'annonce",
          ],
          TOUS,
          `Si vous ne reconnaissez pas cette opération : ${REFLEXE_SUSPECTE}`,
        );
        break;
      }
      case "Cancelled": {
        const id = a.id as Hex;
        const op = v.operations[id];
        if (op) op.annulee = e.horodatage;
        evenement(e, "avertissement", "Opération du timelock annulée", [`Identifiant : ${id}`, op ? `Appel : ${op.appel}` : "Programmation non lue", "Avis public d'annulation attendu (décision 0020 § 4)"], TOUS);
        break;
      }
      case "CallExecuted": {
        const id = a.id as Hex;
        const op = v.operations[id];
        if (op) op.executee = e.horodatage;
        const exigee = (op?.programmee ?? e.horodatage) >= l.annoncesDepuis;
        const annoncee = (op?.annoncee ?? 0) > 0 || (l.annonces?.cite(id) ?? false);
        if (exigee && !annoncee && l.annonces) {
          evenement(e, "critique", "Opération du timelock EXÉCUTÉE SANS ANNONCE", [`Identifiant : ${id}`, `Appel : ${decoderAppel(a.data as Hex).texte}`], TOUS, REFLEXE_SIGNATAIRE);
        } else {
          evenement(e, "info", "Opération du timelock exécutée", [`Identifiant : ${id}`, `Appel : ${decoderAppel(a.data as Hex).texte}`], TOUS);
        }
        break;
      }
      case "MinDelayChange":
        evenement(e, "critique", "Délai du timelock modifié", [`${a.oldDuration} s → ${a.newDuration} s`], TOUS, REFLEXE_SIGNATAIRE);
        break;
      case "RoleGranted":
      case "RoleRevoked":
      case "RoleAdminChanged": {
        const role = ROLES[(a.role as string).toLowerCase()] ?? (a.role as string);
        const revendeur = role === "REVENDEUR" && memes(e.contrat, ref.registre) && e.nom !== "RoleAdminChanged";
        const texte = e.nom === "RoleAdminChanged" ? `administrateur du rôle ${role} changé` : `${e.nom === "RoleGranted" ? "attribué à" : "retiré à"} ${a.account}`;
        evenement(e, revendeur ? "info" : "critique", `Rôle ${role} sur le ${sur}`, [texte], revendeur ? EXPLOITATION : TOUS, revendeur ? undefined : REFLEXE_SIGNATAIRE);
        break;
      }
      case "Upgraded":
        evenement(e, "avertissement", "Code du registre mis à jour", [`Nouvelle implémentation : ${a.implementation}`, "Mettre à jour la référence (deployments) si la mise à jour était annoncée"], TOUS);
        break;
      case "RevendeurAutorise":
        evenement(e, "info", "Revendeur autorisé", [`Revendeur : ${a.revendeur}`], EXPLOITATION);
        break;
      case "RevendeurRevoque":
        evenement(e, "info", "Revendeur révoqué", [`Revendeur : ${a.revendeur}`], EXPLOITATION);
        break;
      case "AddedOwner":
        evenement(e, "critique", "Signataire AJOUTÉ à la Safe de l'éditeur", [`Adresse : ${a.owner}`], TOUS, REFLEXE_SIGNATAIRE);
        break;
      case "RemovedOwner":
        evenement(e, "critique", "Signataire RETIRÉ de la Safe de l'éditeur", [`Adresse : ${a.owner}`], TOUS, REFLEXE_SIGNATAIRE);
        break;
      case "ChangedThreshold":
        evenement(e, "critique", "Seuil de la Safe modifié", [`Nouveau seuil : ${a.threshold}`], TOUS, REFLEXE_SIGNATAIRE);
        break;
      case "EnabledModule":
      case "DisabledModule":
      case "ChangedGuard":
      case "ChangedFallbackHandler":
      case "ExecutionFromModuleSuccess":
      case "ExecutionFromModuleFailure":
      case "SafeModuleTransaction":
        evenement(e, "critique", `Safe de l'éditeur : ${e.nom} (jamais prévu par la procédure)`, Object.entries(a).map(([k, x]) => `${k} : ${String(x)}`), TOUS, REFLEXE_SIGNATAIRE);
        break;
      case "SafeMultiSigTransaction": {
        const valeur = a.value as bigint;
        // Seul virement prévu : la Safe alimente l'adresse de relais, sans données (0024 § 5).
        const versRelais = !!ref.relais && memes(a.to as string, ref.relais) && (a.data as Hex) === "0x" && valeur > 0n;
        const appel = versRelais
          ? { fonction: "alimenterRelais", libelle: "alimenter l'adresse de relais", texte: "virement sans données" }
          : decoderAppel(a.data as Hex);
        const delegue = Number(a.operation) !== 0;
        const imprevu = delegue || (!versRelais && (appel.fonction === null || !APPELS_PREVUS_SAFE.has(appel.fonction)));
        evenement(
          e,
          imprevu ? "critique" : "info",
          imprevu ? `Transaction de la Safe HORS PROCÉDURE : ${appel.libelle}` : `Transaction de la Safe : ${appel.libelle}`,
          [
            `Cible : ${nomContrat(a.to as Address)} — ${appel.texte}`,
            ...(valeur > 0n ? [`Valeur envoyée : ${ethTexte(valeur)}`] : []),
            ...(delegue ? ["DELEGATECALL : jamais signé selon la procédure (scénario Bybit)"] : []),
          ],
          imprevu ? TOUS : EXPLOITATION,
          imprevu ? REFLEXE_SIGNATAIRE : undefined,
        );
        break;
      }
      case "ExecutionFailure":
        evenement(e, "avertissement", "Transaction de la Safe échouée", [`safeTxHash : ${a.txHash}`], TOUS);
        break;
      case "ExecutionSuccess":
        break; // doublon de SafeMultiSigTransaction (Safe L2)
      case "SafeReceived":
        evenement(e, "info", "La Safe a reçu de l'ETH", [`${ethTexte(a.value as bigint)} de ${a.sender}`], EXPLOITATION);
        break;
      case "OwnershipTransferred":
        if (!memes(a.newOwner as string, ref.multisig)) {
          evenement(e, "critique", `Propriétaire du ${sur} changé`, [`${a.previousOwner} → ${a.newOwner}`], TOUS, REFLEXE_SIGNATAIRE);
        } else {
          evenement(e, "info", `Propriété du ${sur} à la Safe`, [`${a.previousOwner} → ${a.newOwner}`], EXPLOITATION);
        }
        break;
      case "UserOperationEvent": {
        const depense = { userOpHash: a.userOpHash as Hex, compte: a.sender as Address, paymaster: a.paymaster as Address, coutReel: a.actualGasCost as bigint, horodatage: e.horodatage };
        const sur = nomContrat(depense.paymaster);
        if (!l.journal) {
          // Instance publique ou journal illisible : dépense consignée, non rapprochée.
          evenement(e, "info", `Dépense du ${sur} (non rapprochée : journal non lu)`, [`userOpHash : ${depense.userOpHash}`, `Compte : ${depense.compte}`, `Coût réel : ${ethTexte(depense.coutReel)}`], EXPLOITATION);
          break;
        }
        const r = rapprocher(depense, lignes, utilisees);
        if (r.ligne) {
          const cle = cleLigne(r.ligne);
          utilisees.add(cle);
          v.lignesUtilisees[cle] = e.horodatage;
          v.depenses.push({ horodatage: e.horodatage, cout: depense.coutReel.toString(), mode: r.mode });
          evenement(e, "info", `Dépense du ${sur} rapprochée du journal (${r.mode})`, [`userOpHash : ${depense.userOpHash}`, `Compte : ${depense.compte}`, `Coût réel : ${ethTexte(depense.coutReel)}`], EXPLOITATION);
        } else {
          evenement(
            e,
            "critique",
            `Dépense du ${sur} SANS SIGNATURE AU JOURNAL du sponsoring`,
            [`userOpHash : ${depense.userOpHash}`, `Compte : ${depense.compte}`, `Coût réel : ${ethTexte(depense.coutReel)}`, `Succès de l'opération : ${a.success}`, r.motif],
            TOUS,
            REFLEXE_CLE_SPONSORING,
          );
        }
        break;
      }
      case "Withdrawn":
        evenement(e, "avertissement", `Retrait du dépôt du ${nomContrat(a.account as Address)}`, [`${ethTexte(a.amount as bigint)} vers ${nomContrat(a.withdrawAddress as Address)}`], TOUS);
        break;
      case "Deposited":
        evenement(e, "info", `Dépôt du ${nomContrat(a.account as Address)} alimenté`, [`Nouveau dépôt : ${ethTexte(a.totalDeposit as bigint)}`], EXPLOITATION);
        break;
    }
  }
  if (l.inconnus > 0) {
    condition("evenements-inconnus", "avertissement", "Événements non décodés sur les contrats surveillés", [`${l.inconnus} journal(aux) au dernier cycle`], EXPLOITATION);
  }

  // -------------------------------------------------------------------------
  // 2. Annonces des opérations du timelock
  // -------------------------------------------------------------------------
  if (l.annoncesErreur) condition("annonces-illisibles", "avertissement", "Avis publics illisibles", [l.annoncesErreur], EXPLOITATION);
  if (l.annonces) {
    for (const [id, op] of Object.entries(v.operations)) {
      if (!op.annoncee && l.annonces.cite(id)) {
        op.annoncee = l.maintenant;
        constats.push({ cle: `annonce:${id}`, niveau: "info", objet: "Avis public trouvé pour une opération du timelock", details: [`Identifiant : ${id}`, `Appel : ${op.appel}`], pour: TOUS, persistant: false, ...(op.programmee < v.miseEnService ? { historique: true } : {}) });
      }
      if (op.annoncee || op.programmee < l.annoncesDepuis || l.maintenant - op.programmee <= l.delaiAnnonce) continue;
      if (op.annulee) {
        condition(`avis-annulation:${id}`, "avertissement", "Annulation sans avis public", [`Identifiant : ${id}`, `Appel annulé : ${op.appel}`, `Annulée le ${iso(op.annulee)}`], TOUS);
      } else if (!op.executee) {
        condition(
          `annonce-manquante:${id}`,
          "critique",
          "Opération du timelock NON ANNONCÉE sous 24 h : réputée suspecte",
          [`Identifiant : ${id}`, `Appel : ${op.appel}`, `Programmée le ${iso(op.programmee)}, transaction ${op.transaction}`, `Échéance : ${iso(op.echeance)}`, `Vérifier : python -I script/operation_safe.py examiner ${id}`],
          TOUS,
          REFLEXE_SUSPECTE,
        );
      }
    }
  }
  // Oubli des opérations réglées depuis plus de 30 jours.
  for (const [id, op] of Object.entries(v.operations)) {
    const fin = op.executee ?? op.annulee;
    if (fin && (op.annoncee || op.programmee < l.annoncesDepuis) && l.maintenant - fin > 30 * JOUR) delete v.operations[id];
  }

  // -------------------------------------------------------------------------
  // 3. État de la chaîne comparé à la référence
  // -------------------------------------------------------------------------
  const s = l.etat;
  const ensemble = (xs: Address[]) => xs.map((x) => x.toLowerCase()).sort().join(",");
  if (ensemble(s.signataires) !== ensemble(ref.signataires)) {
    const ajoutes = s.signataires.filter((x) => !ref.signataires.some((r) => memes(r, x)));
    const retires = ref.signataires.filter((x) => !s.signataires.some((r) => memes(r, x)));
    condition("signataires", "critique", "Signataires de la Safe différents de la référence", [...ajoutes.map((x) => `En plus : ${x}`), ...retires.map((x) => `En moins : ${x}`), "Si le changement est décidé : mettre à jour deployments/<réseau>.json et publier l'avis"], TOUS, REFLEXE_SIGNATAIRE);
  }
  if (s.seuil !== ref.seuil) condition("seuil", "critique", "Seuil de la Safe différent de la référence", [`${s.seuil} au lieu de ${ref.seuil}`], TOUS, REFLEXE_SIGNATAIRE);
  if (s.modules.length > 0) condition("modules", "critique", "Module activé sur la Safe de l'éditeur", s.modules.map((m) => `Module : ${m}`), TOUS, REFLEXE_SIGNATAIRE);
  if (!/^0x0{40}$/i.test(s.garde)) condition("garde", "critique", "Garde installée sur la Safe de l'éditeur", [`Garde : ${s.garde}`], TOUS, REFLEXE_SIGNATAIRE);
  if (s.delaiTimelock !== ref.delaiTimelock) condition("delai", "critique", "Délai du timelock différent de la référence", [`${s.delaiTimelock} s au lieu de ${ref.delaiTimelock} s`], TOUS, REFLEXE_SIGNATAIRE);
  if (!memes(s.implementation, ref.implementation)) condition("implementation", "critique", "Implémentation du registre différente de la référence", [`Sur la chaîne : ${s.implementation}`, `Référence : ${ref.implementation}`, "Après une mise à jour annoncée et exécutée : mettre à jour la référence"], TOUS, REFLEXE_SIGNATAIRE);
  if (!memes(s.proprietairePaymaster, ref.multisig)) condition("proprietaire-paymaster", "critique", "Le paymaster n'appartient plus à la Safe", [`Propriétaire : ${s.proprietairePaymaster}`], TOUS, REFLEXE_SIGNATAIRE);
  if (!memes(s.signatairePaymaster, ref.paymasterSignataire)) condition("cle-paymaster", "critique", "Clé de sponsoring du paymaster différente de la référence", [`Sur la chaîne : ${s.signatairePaymaster}`, `Référence : ${ref.paymasterSignataire}`], TOUS);

  // Dépôt (0021 § 4) : alerte à 50 %, réapprovisionnement à 25 %.
  if (ref.depotCible && ref.depotCible > 0n) {
    const pc = Number((s.solde * 10_000n) / ref.depotCible) / 100;
    const texte = [`Dépôt : ${ethTexte(s.solde)} (${pc.toFixed(1).replace(".", ",")} % du dépôt cible de ${ethTexte(ref.depotCible)})`];
    if (s.solde * 4n < ref.depotCible) {
      condition("depot-reapprovisionner", "avertissement", "Dépôt du paymaster sous 25 % : réapprovisionner", [...texte, `Complément : ${ethTexte(ref.depotCible - s.solde)}`], TOUS, REFLEXE_DEPOT);
    } else if (s.solde * 2n < ref.depotCible) {
      condition("depot-alerte", "avertissement", "Dépôt du paymaster sous 50 %", [...texte, "Préparer le réapprovisionnement (seuil d'action : 25 %)"], EXPLOITATION);
    }
  }
  // Adresse de relais (0024 § 5) : alerte à 50 %, réapprovisionnement à 25 % du solde cible.
  if (ref.relais && ref.soldeCibleRelais && ref.soldeCibleRelais > 0n && s.soldeRelais !== undefined) {
    const pc = Number((s.soldeRelais * 10_000n) / ref.soldeCibleRelais) / 100;
    const texte = [`Adresse de relais ${ref.relais} : ${ethTexte(s.soldeRelais)} (${pc.toFixed(1).replace(".", ",")} % du solde cible de ${ethTexte(ref.soldeCibleRelais)})`];
    if (s.soldeRelais * 4n < ref.soldeCibleRelais) {
      condition("relais-reapprovisionner", "avertissement", "Adresse de relais sous 25 % : réapprovisionner", [...texte, `Complément : ${ethTexte(ref.soldeCibleRelais - s.soldeRelais)}`], TOUS, REFLEXE_RELAIS);
    } else if (s.soldeRelais * 2n < ref.soldeCibleRelais) {
      condition("relais-alerte", "avertissement", "Adresse de relais sous 50 %", [...texte, "Préparer le réapprovisionnement (seuil d'action : 25 %)"], EXPLOITATION);
    }
  }
  if (ref.paymasterPrecedent && (s.soldePrecedent ?? 0n) > 0n) {
    condition("depot-precedent", "avertissement", "Le paymaster précédent a encore un dépôt", [`${ethTexte(s.soldePrecedent!)} sur ${ref.paymasterPrecedent}`, "operation_safe.py preparer retirer-fonds <trésorerie> tout <paymaster précédent>"], TOUS);
  }

  // -------------------------------------------------------------------------
  // 4. Journal du sponsoring et service
  // -------------------------------------------------------------------------
  if (l.journalErreur) condition("journal-illisible", "avertissement", "Journal du sponsoring illisible : rapprochement impossible", [l.journalErreur], EXPLOITATION);
  if (l.journal) {
    if (l.journal.illisibles > 0) condition("journal-lignes", "avertissement", "Lignes mal formées dans le journal du sponsoring", [`${l.journal.illisibles} ligne(s)`], EXPLOITATION);
    for (const x of lignes) {
      if (x.horodatage <= v.journalLuJusqua) continue;
      if (x.alerte) {
        const t = Math.floor(Date.parse(x.horodatage) / 1000);
        constats.push({
          cle: `journal:${x.horodatage}:${x.compte ?? ""}`,
          niveau: "avertissement",
          objet: `Sponsoring : ${x.alerte}`,
          details: [`Motif : ${x.motif ?? "—"}`, `Le ${iso(t)}`],
          reflexe: "Examiner (décision 0021 § 3) : débloquer après examen, ou suspendre le revendeur et couper son jeton d'API.",
          pour: EXPLOITATION,
          persistant: false,
          ...(t < v.miseEnService ? { historique: true } : {}),
        });
      }
    }
    const derniere = lignes.at(-1)?.horodatage;
    if (derniere && derniere > v.journalLuJusqua) v.journalLuJusqua = derniere;
    // Budget journalier consommé (coût maximal signé sur 24 h glissantes).
    const budget = l.budgetJournalier ?? (ref.depotCible ? ref.depotCible / 4n : undefined);
    if (budget && budget > 0n) {
      const depuis = (l.maintenant - JOUR) * 1000;
      const signe = lignes.filter((x) => x.decision === "signee" && Date.parse(x.horodatage) >= depuis).reduce((t, x) => t + BigInt(x.coutMaxWei ?? "0"), 0n);
      if (signe * 5n >= budget * 4n) condition("budget", "avertissement", "Budget journalier du sponsoring consommé à plus de 80 %", [`${ethTexte(signe)} signés sur 24 h pour un budget de ${ethTexte(budget)}`], EXPLOITATION);
    }
  }
  if (l.sante) {
    if (!l.sante.ok) {
      condition("sponsoring-indisponible", "avertissement", "Service de sponsoring indisponible : les utilisateurs passent au mode de repli", [l.sante.erreur ?? "pas de réponse"], EXPLOITATION);
    } else if ((l.sante.paymaster && !memes(l.sante.paymaster, ref.paymaster)) || (l.sante.signataire && !memes(l.sante.signataire, ref.paymasterSignataire))) {
      condition("sponsoring-configuration", "critique", "Le service de sponsoring ne sert pas le paymaster de référence", [`Paymaster du service : ${l.sante.paymaster}`, `Clé du service : ${l.sante.signataire}`], TOUS);
    }
  }

  // Ménage : lignes rapprochées de plus de 30 jours, dépenses de plus de 24 h.
  for (const [cle, t] of Object.entries(v.lignesUtilisees)) if (l.maintenant - t > 30 * JOUR) delete v.lignesUtilisees[cle];
  v.depenses = v.depenses.filter((d) => l.maintenant - d.horodatage <= JOUR);
  return constats;
}
