/**
 * Service de consultation de statut par IMEI (phase 1, décisions 0001 et 0013).
 *
 *   GET /v1/statut?imei=<15 chiffres>[&jeton=<identifiant>]
 *     200 {"statut":"non_tokenise"|"actif"|"vole"|"perdu"[,"concordant":true|false]}
 *     400 IMEI ou identifiant invalide · 422 IMEI réel (phase 1) · 429 trop de demandes
 *   POST /v1/hmac   (revendeurs seulement, voir emission.ts et décision 0014)
 *   GET /sante
 *
 * Variables : PKCS11_LIB, JETON_PKCS11, FICHIER_PIN, REGISTRE, URL_NOEUD, PORT,
 * JOURNAL_AUDIT, LIMITE_CLIENT, LIMITE_TOTALE, FICHIER_JETONS, LIMITE_REVENDEUR.
 */
import { appendFileSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { isAddress } from "viem";
import { Coffre } from "./coffre.ts";
import { consulter } from "./consultation.ts";
import { hmacPourEmission } from "./emission.ts";
import { MagasinJetons } from "./jetons.ts";
import { Limiteur } from "./limiteur.ts";
import { Registre } from "./registre.ts";

const env = (nom: string, defaut?: string): string => {
  const v = process.env[nom] ?? defaut;
  if (v === undefined) throw new Error(`variable ${nom} manquante`);
  return v;
};

const adresseRegistre = env("REGISTRE", "0x43bb930C544036027269B5Fb706b0088389D3524");
if (!isAddress(adresseRegistre)) throw new Error("REGISTRE invalide");
const registre = new Registre(adresseRegistre, env("URL_NOEUD", "https://sepolia-rollup.arbitrum.io/rpc"));
await registre.verifierChaine();

const coffre = Coffre.ouvrir(
  env("PKCS11_LIB", "/usr/lib/softhsm/libsofthsm2.so"),
  env("JETON_PKCS11", "phonetok"),
  readFileSync(env("FICHIER_PIN", "/var/lib/softhsm/pin-utilisateur"), "utf8").trim(),
);
if (!coffre.trouverCle()) throw new Error("clé du pepper absente : lancer d'abord initialiser.ts");
if (!coffre.cleNonExportable()) throw new Error("la clé du pepper est exportable : refus de démarrer");

const limiteur = new Limiteur(Number(env("LIMITE_CLIENT", "10")), Number(env("LIMITE_TOTALE", "600")));
const limiteurRevendeurs = new Limiteur(Number(env("LIMITE_REVENDEUR", "30")), Number(env("LIMITE_TOTALE", "600")));
const magasin = new MagasinJetons(env("FICHIER_JETONS", "/var/lib/consultation/jetons-api.json"));
const journal = env("JOURNAL_AUDIT", "/var/log/consultation/audit.jsonl");
const PHASE1 = { imeiDeTestSeulement: true };

/** Corps de la requête, limité à 1 Ko. */
function lireCorps(req: IncomingMessage): Promise<string | null> {
  return new Promise((resoudre, rejeter) => {
    const morceaux: Buffer[] = [];
    let taille = 0;
    req.on("data", (m: Buffer) => {
      taille += m.length;
      if (taille > 1024) {
        resoudre(null);
        req.destroy();
      } else morceaux.push(m);
    });
    req.on("end", () => resoudre(Buffer.concat(morceaux).toString("utf8")));
    req.on("error", rejeter);
  });
}

function repondre(res: ServerResponse, code: number, corps: object, entetes: Record<string, string> = {}): void {
  res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...entetes });
  res.end(JSON.stringify(corps));
}

const serveur = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (req.method === "GET" && url.pathname === "/sante") return repondre(res, 200, { ok: true });
  if (req.method === "POST" && url.pathname === "/v1/hmac") {
    try {
      const corps = await lireCorps(req);
      if (corps === null) return repondre(res, 413, { erreur: "corps trop long" });
      const r = await hmacPourEmission(
        req.headers.authorization, corps, magasin, registre, coffre, limiteurRevendeurs, PHASE1,
      );
      if (!r.ok) {
        const entetes: Record<string, string> = r.attente ? { "retry-after": String(r.attente) } : {};
        return repondre(res, r.code, { erreur: r.erreur }, entetes);
      }
      appendFileSync(journal, `${JSON.stringify(r.audit)}\n`);
      return repondre(res, 200, { hmac: r.hmac });
    } catch (e) {
      console.error("calcul du HMAC impossible :", (e as Error).message);
      return repondre(res, 503, { erreur: "registre ou coffre indisponible" });
    }
  }
  if (req.method !== "GET" || url.pathname !== "/v1/statut") return repondre(res, 404, { erreur: "introuvable" });

  const attente = limiteur.consommer(req.socket.remoteAddress ?? "inconnu");
  if (attente > 0) return repondre(res, 429, { erreur: "trop de demandes" }, { "retry-after": String(attente) });

  try {
    const r = await consulter(url.searchParams.get("imei") ?? "", url.searchParams.get("jeton"), coffre, registre, PHASE1);
    if (!r.ok) return repondre(res, r.code, { erreur: r.erreur });
    appendFileSync(journal, `${JSON.stringify(r.audit)}\n`);
    return repondre(res, 200, r.reponse);
  } catch (e) {
    console.error("consultation impossible :", (e as Error).message);
    return repondre(res, 503, { erreur: "registre ou coffre indisponible" });
  }
});

const port = Number(env("PORT", "8080"));
serveur.listen(port, () => console.log(`consultation : port ${port}, registre ${adresseRegistre}`));
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => serveur.close(() => (coffre.fermer(), process.exit(0))));
}
