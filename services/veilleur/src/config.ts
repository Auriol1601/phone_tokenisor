/**
 * Configuration du veilleur (décision 0022) et référence attendue.
 *
 * La référence est le fichier de déploiement du réseau (`contracts/deployments/<chainId>.json`) :
 * signataires et seuil de la Safe, délai du timelock, implémentation du registre, paymaster
 * et sa clé, dépôt cible. Il est relu à chaque cycle : après un changement décidé (mise à
 * jour, remplacement d'un signataire), le commit qui le met à jour lève l'alerte.
 */
import { readFileSync } from "node:fs";
import { type Address, getAddress, isAddress } from "viem";

export interface Reference {
  chainId: number;
  multisig: Address;
  timelock: Address;
  registre: Address;
  paymaster: Address;
  paymasterPrecedent?: Address;
  paymasterSignataire: Address;
  entryPoint: Address;
  implementation: Address;
  signataires: Address[];
  seuil: number;
  delaiTimelock: number;
  /** Dépôt cible du paymaster, en wei (0021 § 4). */
  depotCible?: bigint;
  /** Adresse de relais de la passerelle et son solde cible, en wei (0024 § 5). */
  relais?: Address;
  soldeCibleRelais?: bigint;
  /** Début de la gouvernance (horodatage Unix), point de départ par défaut de la lecture. */
  depuis?: number;
}

function adresse(brut: unknown, nom: string): Address {
  if (typeof brut !== "string" || !isAddress(brut)) throw new Error(`référence : ${nom} invalide`);
  return getAddress(brut);
}

export function lireReference(chemin: string): Reference {
  const d = JSON.parse(readFileSync(chemin, "utf8")) as Record<string, unknown>;
  const signataires = d.signataires;
  if (!Array.isArray(signataires) || signataires.length === 0) throw new Error("référence : signataires absents");
  return {
    chainId: Number(d.chainId),
    multisig: adresse(d.multisig, "multisig"),
    timelock: adresse(d.timelock, "timelock"),
    registre: adresse(d.registre, "registre"),
    paymaster: adresse(d.paymaster, "paymaster"),
    ...(d.paymasterPrecedent ? { paymasterPrecedent: adresse(d.paymasterPrecedent, "paymasterPrecedent") } : {}),
    paymasterSignataire: adresse(d.paymasterSignataire, "paymasterSignataire"),
    entryPoint: adresse(d.entryPoint, "entryPoint"),
    implementation: adresse(d.implementation, "implementation"),
    signataires: signataires.map((s, i) => adresse(s, `signataires[${i}]`)),
    seuil: Number(d.seuil),
    delaiTimelock: Number(d.delaiTimelock),
    ...(d.depotCiblePaymaster !== undefined ? { depotCible: BigInt(String(d.depotCiblePaymaster)) } : {}),
    ...(d.relais ? { relais: adresse(d.relais, "relais") } : {}),
    ...(d.soldeCibleRelais !== undefined ? { soldeCibleRelais: BigInt(String(d.soldeCibleRelais)) } : {}),
    ...(d.horodatageGouvernance !== undefined ? { depuis: Number(d.horodatageGouvernance) } : {}),
  };
}

export interface ConfigSmtp {
  hote: string;
  port: number;
  /** `tls` : TLS dès la connexion (465) ; `starttls` : passage en TLS obligatoire (587) ; `clair` : local seulement. */
  securite: "tls" | "starttls" | "clair";
  utilisateur?: string;
  motDePasse?: string;
  expediteur: string;
}

export interface Config {
  urlNoeud: string;
  fichierReference: string;
  /** Journal du service de sponsoring (lecture seule). Absent : rapprochement non fait (instance publique). */
  journalSponsoring?: string;
  /** Avis publics : dossier (docs/annonces) ou URL d'une page qui les cite. */
  annonces?: string;
  /** Les opérations programmées avant cette date ne sont pas tenues à l'annonce (avant 0020). */
  annoncesDepuis: number;
  delaiAnnonce: number;
  intervalle: number;
  confirmations: number;
  pasBlocs: number;
  blocDepart?: bigint;
  /** Les événements antérieurs sont consignés comme historiques, sans courriel. */
  surveillanceDepuis?: number;
  fichierEtat: string;
  dossierAlertes: string;
  conservationMois: number;
  urlSponsoring?: string;
  budgetJournalier?: bigint;
  smtp?: ConfigSmtp;
  destinataires: { signataires: string[]; exploitation: string[] };
  rappel: number;
  heureBilan: number;
}

const liste = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

const date = (v: string | undefined, nom: string): number | undefined => {
  if (!v) return undefined;
  const t = Date.parse(v);
  if (Number.isNaN(t)) throw new Error(`${nom} : date ISO 8601 attendue`);
  return Math.floor(t / 1000);
};

export function lireConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const n = (nom: string, defaut: number) => {
    const v = Number(env[nom] ?? defaut);
    if (!Number.isFinite(v) || v < 0) throw new Error(`${nom} invalide`);
    return v;
  };
  const smtp: ConfigSmtp | undefined = env.SMTP_HOTE
    ? {
        hote: env.SMTP_HOTE,
        port: n("SMTP_PORT", 465),
        securite: (env.SMTP_SECURITE ?? "tls") as ConfigSmtp["securite"],
        ...(env.SMTP_UTILISATEUR ? { utilisateur: env.SMTP_UTILISATEUR } : {}),
        ...(env.SMTP_MOT_DE_PASSE_FICHIER ? { motDePasse: readFileSync(env.SMTP_MOT_DE_PASSE_FICHIER, "utf8").trim() } : {}),
        expediteur: env.SMTP_EXPEDITEUR ?? "veilleur@localhost",
      }
    : undefined;
  if (smtp && !["tls", "starttls", "clair"].includes(smtp.securite)) throw new Error("SMTP_SECURITE : tls, starttls ou clair");
  return {
    urlNoeud: env.URL_NOEUD ?? "https://sepolia-rollup.arbitrum.io/rpc",
    fichierReference: env.REFERENCE ?? "/reference/421614.json",
    ...(env.JOURNAL_SPONSORING ? { journalSponsoring: env.JOURNAL_SPONSORING } : {}),
    ...(env.ANNONCES ? { annonces: env.ANNONCES } : {}),
    annoncesDepuis: date(env.ANNONCES_DEPUIS, "ANNONCES_DEPUIS") ?? 0,
    delaiAnnonce: n("DELAI_ANNONCE", 86_400),
    intervalle: n("INTERVALLE", 300),
    confirmations: n("CONFIRMATIONS", 20),
    pasBlocs: n("PAS_BLOCS", 100_000),
    ...(env.BLOC_DEPART ? { blocDepart: BigInt(env.BLOC_DEPART) } : {}),
    ...(env.SURVEILLANCE_DEPUIS ? { surveillanceDepuis: date(env.SURVEILLANCE_DEPUIS, "SURVEILLANCE_DEPUIS") } : {}),
    fichierEtat: env.FICHIER_ETAT ?? "/var/lib/veilleur/etat.json",
    dossierAlertes: env.DOSSIER_ALERTES ?? "/var/log/veilleur",
    conservationMois: n("CONSERVATION_MOIS", 36),
    ...(env.URL_SPONSORING ? { urlSponsoring: env.URL_SPONSORING } : {}),
    ...(env.BUDGET_JOURNALIER_WEI ? { budgetJournalier: BigInt(env.BUDGET_JOURNALIER_WEI) } : {}),
    ...(smtp ? { smtp } : {}),
    destinataires: { signataires: liste(env.DESTINATAIRES_SIGNATAIRES), exploitation: liste(env.DESTINATAIRES_EXPLOITATION) },
    rappel: n("RAPPEL", 86_400),
    heureBilan: n("HEURE_BILAN", 6),
  };
}
