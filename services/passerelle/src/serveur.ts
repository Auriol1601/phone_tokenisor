/**
 * Passerelle de l'éditeur (phase 1, décisions 0023 et 0024) : seule porte d'entrée publique
 * côté serveur, sans clé de valeur.
 *
 *   GET  /sante
 *   POST /v1/attestations    dépôt d'une attestation chiffrée, signé par le revendeur
 *                            201 {"cid","secondFournisseur"} · 400 · 401 · 403 · 409 · 413 · 422 · 429
 *   GET  /ipfs/<cid>         lecture d'un bloc épinglé par l'éditeur (bloc brut)
 *   POST /rpc                bundler ERC-4337, JSON-RPC standard (point d'entrée v0.7)
 *   POST /v1/relais          transaction de récupération (liste fermée), payée sans remboursement
 *
 * Au démarrage, la passerelle refuse de servir si :
 *   - le nœud n'est pas Arbitrum Sepolia (phase 1) ;
 *   - le point d'entrée du paymaster n'est pas le v0.7 ;
 *   - l'adresse de relais est la clé de sponsoring, le propriétaire du paymaster, ou a un
 *     rôle dans le registre : elle ne doit avoir **aucun pouvoir** (art. 7 règle 4).
 *
 * Variables : PAYMASTER, URL_NOEUD, PORT, URL_IPFS_API, COFFRE et celles du coffre
 * (services/sponsoring/src/coffre.ts : JETON_PKCS11, LIBELLE_CLE…), FICHIER_ETAT, JOURNAL,
 * URL_EPINGLAGE et JETON_EPINGLAGE (second fournisseur, facultatif), MODULES_RECUPERATION,
 * QUOTA_DEPOTS_REVENDEUR_JOUR, QUOTA_OPERATIONS_COMPTE_JOUR, QUOTA_RELAIS_COMPTE_JOUR,
 * GAZ_RELAIS_MAX, BUDGET_RELAIS_JOUR_WEI, LIMITE_DEPOTS, LIMITE_RPC, LIMITE_RELAIS,
 * LIMITE_TOTALE (demandes par minute).
 */
import { appendFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { type Address, getAddress, type Hex, isAddress, isAddressEqual, keccak256, toHex, zeroHash } from "viem";
import { NoeudIpfs } from "../../../attestation/src/ipfs.ts";
import { ouvrirCoffre } from "../../sponsoring/src/coffre.ts";
import { Limiteur } from "../../sponsoring/src/limiteur.ts";
import { POINT_ENTREE_V07 } from "../../sponsoring/src/regles.ts";
import { Bundler } from "./bundler.ts";
import { ChaineViem } from "./chaine.ts";
import { Compteurs } from "./compteurs.ts";
import { TAILLE_DEPOT_MAX, traiterDepot } from "./depot.ts";
import { Emetteur } from "./emetteur.ts";
import { ServiceEpinglage } from "./epinglage.ts";
import { ERREURS, PLAFONDS_PAR_DEFAUT } from "./operations.ts";
import { relayer } from "./relayeur.ts";
import { MODULES_RECUPERATION_PAR_DEFAUT } from "./relais.ts";

const env = (nom: string, defaut?: string): string => {
  const v = process.env[nom] ?? defaut;
  if (v === undefined) throw new Error(`variable ${nom} manquante`);
  return v;
};
const nombre = (nom: string, defaut: number) => Number(env(nom, String(defaut)));
const maintenant = () => Math.floor(Date.now() / 1000);

// --- Chaîne, paymaster, registre ---
const paymasterBrut = env("PAYMASTER");
if (!isAddress(paymasterBrut)) throw new Error("PAYMASTER invalide");
const paymaster = getAddress(paymasterBrut);
const chaine = new ChaineViem(env("URL_NOEUD", "https://sepolia-rollup.arbitrum.io/rpc"));
await chaine.verifier();
const [signataireSponsoring, registre, pointEntree, proprietairePaymaster] = await Promise.all([
  chaine.lire<Address>(paymaster, "SIGNATAIRE"),
  chaine.lire<Address>(paymaster, "REGISTRE"),
  chaine.lire<Address>(paymaster, "ENTRY_POINT"),
  chaine.lire<Address>(paymaster, "owner"),
]);
if (!isAddressEqual(pointEntree, POINT_ENTREE_V07)) throw new Error(`point d'entrée ${pointEntree} : v0.7 attendu`);

// --- Adresse de relais : clé en coffre, sans aucun pouvoir ---
const coffre = await ouvrirCoffre();
const relais = coffre.signataire.adresse;
const refuser = (motif: string): never => {
  coffre.fermer();
  throw new Error(`adresse de relais ${relais} : ${motif} — refus de démarrer`);
};
if (isAddressEqual(relais, signataireSponsoring)) refuser("c'est la clé de sponsoring du paymaster");
if (isAddressEqual(relais, proprietairePaymaster)) refuser("c'est le propriétaire du paymaster");
const roles: [string, Hex][] = [
  ["administrateur", zeroHash],
  ["METTEUR_A_JOUR", keccak256(toHex("METTEUR_A_JOUR"))],
  ["GESTIONNAIRE_REVENDEURS", keccak256(toHex("GESTIONNAIRE_REVENDEURS"))],
  ["REVENDEUR", await chaine.lire<Hex>(registre, "REVENDEUR")],
];
for (const [nom, role] of roles) if (await chaine.aLeRole(registre, role, relais)) refuser(`elle a le rôle ${nom} dans le registre`);

// --- État, journal, services ---
const compteurs = new Compteurs(env("FICHIER_ETAT", "/var/lib/passerelle/etat.json"));
const fichierJournal = env("JOURNAL", "/var/log/passerelle/journal.jsonl");
const journal = (entree: object) => appendFileSync(fichierJournal, `${JSON.stringify(entree)}\n`);
const ipfs = new NoeudIpfs(env("URL_IPFS_API", "http://127.0.0.1:5001"));
const epinglage = process.env.URL_EPINGLAGE ? new ServiceEpinglage(process.env.URL_EPINGLAGE, env("JETON_EPINGLAGE")) : null;
const emetteur = new Emetteur(chaine, coffre.signataire);
const modules = (process.env.MODULES_RECUPERATION?.split(",").map((m) => getAddress(m.trim())) ?? MODULES_RECUPERATION_PAR_DEFAUT);

const bundler = new Bundler({
  chaine,
  emetteur,
  pointEntree,
  paymaster,
  plafonds: PLAFONDS_PAR_DEFAUT,
  compteurs,
  quotaParCompteParJour: nombre("QUOTA_OPERATIONS_COMPTE_JOUR", 30),
  journal,
  maintenant,
});
const ctxRelais = {
  chaine,
  emetteur,
  compteurs,
  modules,
  quotaParCompteParJour: nombre("QUOTA_RELAIS_COMPTE_JOUR", 10),
  gazMax: BigInt(env("GAZ_RELAIS_MAX", "1000000")),
  budgetJournalier: BigInt(env("BUDGET_RELAIS_JOUR_WEI", "500000000000000")),
  journal,
  maintenant,
};
// Clé du revendeur lue dans le registre, gardée une minute : une révocation prend effet dans la minute.
const clesLues = new Map<Address, { cle: Hex; jusqua: number }>();
const ctxDepot = {
  chainId: chaine.chainId,
  registre,
  async cleRevendeur(adresse: Address): Promise<Hex> {
    const lue = clesLues.get(adresse);
    if (lue && lue.jusqua > maintenant()) return lue.cle;
    const cle = await chaine.cleRevendeur(registre, adresse);
    clesLues.set(adresse, { cle, jusqua: maintenant() + 60 });
    if (clesLues.size > 10_000) clesLues.clear();
    return cle;
  },
  deposer: (octets: Uint8Array) => ipfs.deposer(octets),
  compteurs,
  quotaParJour: nombre("QUOTA_DEPOTS_REVENDEUR_JOUR", 200),
  vues: new Map<string, number>(),
  maintenant,
};
const limiteurs = {
  depot: new Limiteur(nombre("LIMITE_DEPOTS", 30), nombre("LIMITE_TOTALE", 1200)),
  rpc: new Limiteur(nombre("LIMITE_RPC", 120), nombre("LIMITE_TOTALE", 1200)),
  relais: new Limiteur(nombre("LIMITE_RELAIS", 10), nombre("LIMITE_TOTALE", 1200)),
};

// --- HTTP ---
/**
 * Corps de la requête, limité à `max` octets. Au-delà, le reste est lu et jeté pour que la
 * réponse 413 parte ; une longueur annoncée trop grande est refusée sans rien lire.
 */
function lireCorps(req: IncomingMessage, max: number): Promise<Buffer | null> {
  if (Number(req.headers["content-length"] ?? 0) > max) {
    req.resume();
    return Promise.resolve(null);
  }
  return new Promise((resoudre, rejeter) => {
    const morceaux: Buffer[] = [];
    let taille = 0;
    req.on("data", (m: Buffer) => {
      taille += m.length;
      if (taille <= max) morceaux.push(m);
    });
    req.on("end", () => resoudre(taille > max ? null : Buffer.concat(morceaux)));
    req.on("error", rejeter);
  });
}

/** Sérialise d'abord : une erreur de sérialisation laisse encore répondre 503. */
function repondre(res: ServerResponse, code: number, corps: object, entetes: Record<string, string> = {}): void {
  const texte = JSON.stringify(corps, (_, v) => (typeof v === "bigint" ? `0x${v.toString(16)}` : v));
  res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...entetes });
  res.end(texte);
}

const client = (req: IncomingMessage) => req.socket.remoteAddress ?? "inconnu";
const CID_BRUT = /^bafkrei[a-z2-7]{52}$/;

async function rpc(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const erreurRpc = (id: unknown, code: number, message: string, http = 200) =>
    repondre(res, http, { jsonrpc: "2.0", id: id ?? null, error: { code, message } });
  const corps = await lireCorps(req, 65_536);
  if (corps === null) return erreurRpc(null, ERREURS.parametres, "requête trop longue", 413);
  let demande: { id?: unknown; method?: unknown; params?: unknown };
  try {
    demande = JSON.parse(corps.toString("utf8")) as typeof demande;
  } catch {
    return erreurRpc(null, -32700, "JSON invalide");
  }
  if (typeof demande !== "object" || demande === null || Array.isArray(demande) || typeof demande.method !== "string") {
    return erreurRpc(null, -32600, "requête JSON-RPC unique attendue");
  }
  const r = await bundler.traiter(demande.method, demande.params);
  if (!r.ok) return erreurRpc(demande.id, r.code, r.message, r.http ?? 200);
  repondre(res, 200, { jsonrpc: "2.0", id: demande.id ?? null, result: r.resultat });
}

const serveur = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  try {
    if (req.method === "GET" && url.pathname === "/sante") {
      const [solde, ipfsOk] = await Promise.all([chaine.solde(relais), ipfs.sante()]);
      return repondre(res, 200, { ok: ipfsOk, chainId: chaine.chainId, relais, soldeRelais: solde.toString(), pointEntree, paymaster, registre, ipfs: ipfsOk, secondFournisseur: !!epinglage });
    }
    if (req.method === "GET" && url.pathname.startsWith("/ipfs/")) {
      const attente = limiteurs.depot.consommer(client(req));
      if (attente > 0) return repondre(res, 429, { erreur: "trop de demandes" }, { "retry-after": String(attente) });
      const cid = decodeURIComponent(url.pathname.slice("/ipfs/".length));
      if (!CID_BRUT.test(cid)) return repondre(res, 400, { erreur: "CIDv1 brut (bafkrei…) attendu" });
      const octets = await ipfs.lireLocal(cid);
      if (!octets) return repondre(res, 404, { erreur: "bloc non épinglé par l'éditeur" });
      res.writeHead(200, { "content-type": "application/vnd.ipld.raw", "cache-control": "public, max-age=31536000, immutable", etag: `"${cid}"` });
      return res.end(octets);
    }
    if (req.method !== "POST") return repondre(res, 404, { erreur: "introuvable" });

    if (url.pathname === "/rpc") {
      const attente = limiteurs.rpc.consommer(client(req));
      if (attente > 0) return repondre(res, 429, { jsonrpc: "2.0", id: null, error: { code: ERREURS.limite, message: "trop de demandes" } }, { "retry-after": String(attente) });
      return await rpc(req, res);
    }
    if (url.pathname === "/v1/attestations") {
      const attente = limiteurs.depot.consommer(client(req));
      if (attente > 0) return repondre(res, 429, { erreur: "trop de demandes" }, { "retry-after": String(attente) });
      const corps = await lireCorps(req, TAILLE_DEPOT_MAX);
      if (corps === null) {
        journal({ horodatage: new Date().toISOString(), type: "depot", decision: "refuse", motif: "dépôt trop long" });
        return repondre(res, 413, { erreur: `dépôt au-delà de ${TAILLE_DEPOT_MAX} octets` });
      }
      const r = await traiterDepot(new Uint8Array(corps), req.headers, ctxDepot);
      let secondFournisseur = "non configuré";
      if (r.ok && epinglage) {
        try {
          secondFournisseur = await epinglage.epingler(r.cid, `attestation-${r.cid.slice(-8)}`);
        } catch (e) {
          secondFournisseur = "échec";
          console.error(`ALERTE : second fournisseur, épinglage de ${r.cid} impossible : ${(e as Error).message}`);
        }
      }
      journal(r.ok ? { ...r.journal, secondFournisseur } : r.journal);
      if (!r.ok) return repondre(res, r.code, { erreur: r.erreur }, r.attente ? { "retry-after": String(r.attente) } : {});
      return repondre(res, 201, { cid: r.cid, secondFournisseur });
    }
    if (url.pathname === "/v1/relais") {
      const attente = limiteurs.relais.consommer(client(req));
      if (attente > 0) return repondre(res, 429, { erreur: "trop de demandes" }, { "retry-after": String(attente) });
      const corps = await lireCorps(req, 32_768);
      if (corps === null) return repondre(res, 413, { erreur: "corps trop long" });
      let json: unknown;
      try {
        json = JSON.parse(corps.toString("utf8"));
      } catch {
        return repondre(res, 400, { erreur: "JSON invalide" });
      }
      const r = await relayer(json, ctxRelais);
      if (!r.ok) return repondre(res, r.code, { erreur: r.erreur }, r.attente ? { "retry-after": String(r.attente) } : {});
      return repondre(res, 200, r.reponse);
    }
    return repondre(res, 404, { erreur: "introuvable" });
  } catch (e) {
    console.error("passerelle :", (e as Error).message);
    if (!res.headersSent) repondre(res, 503, { erreur: "nœud, coffre ou IPFS indisponible" });
  }
});

const port = nombre("PORT", 8070);
serveur.listen(port, () =>
  console.log(`passerelle : port ${port}, relais ${relais} (${coffre.signataire.description}), paymaster ${paymaster}, registre ${registre}`),
);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => serveur.close(() => (coffre.fermer(), process.exit(0))));
}
