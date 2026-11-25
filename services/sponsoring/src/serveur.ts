/**
 * Service de sponsoring du paymaster (phase 1, décision 0021).
 *
 *   POST /v1/sponsoriser   {"operation": {sender, nonce, initCode, callData, accountGasLimits,
 *                            preVerificationGas, gasFees, paymasterAndData, signature}}
 *     paymasterAndData = en-tête du paymaster seul : adresse ‖ gaz de validation ‖ gaz de postOp
 *     200 {"paymasterAndData":"0x…","validAfter":0,"validUntil":…,"signataire":"0x…"}
 *     400 mal formée · 403 compte bloqué · 422 non sponsorisable · 429 quota ou débit · 503 budget
 *   GET /sante   {"ok":true,"paymaster":…,"signataire":…,"chainId":…}
 *
 * Au démarrage, le service refuse de servir si la clé du coffre n'est pas le `SIGNATAIRE`
 * immuable du paymaster, ou si elle est exportable. Le registre est lu dans le paymaster.
 *
 * Variables : PAYMASTER, URL_NOEUD, PORT, COFFRE et celles du coffre (coffre.ts),
 * FICHIER_ETAT, JOURNAL, VALIDITE (s), LIMITE_CLIENT, LIMITE_TOTALE (par minute),
 * QUOTA_COMPTE_JOUR, QUOTA_COMPTE_MOIS, QUOTA_TRANSFERTS_JETON_MOIS, QUOTA_REVENDEUR_JOUR,
 * BUDGET_JOURNALIER_WEI, COUT_MAX_OPERATION_WEI.
 */
import { appendFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { getAddress, isAddress, isAddressEqual } from "viem";
import { ChaineViem } from "./chaine.ts";
import { ouvrirCoffre } from "./coffre.ts";
import { Limiteur } from "./limiteur.ts";
import { Quotas, REGLES_PAR_DEFAUT } from "./quotas.ts";
import { PLAFONDS_PAR_DEFAUT } from "./regles.ts";
import { type Contexte, sponsoriser } from "./sponsoring.ts";

const env = (nom: string, defaut?: string): string => {
  const v = process.env[nom] ?? defaut;
  if (v === undefined) throw new Error(`variable ${nom} manquante`);
  return v;
};
const nombre = (nom: string, defaut: number) => Number(env(nom, String(defaut)));
const grand = (nom: string, defaut: bigint) => BigInt(env(nom, defaut.toString()));

const paymasterBrut = env("PAYMASTER");
if (!isAddress(paymasterBrut)) throw new Error("PAYMASTER invalide");
const paymaster = getAddress(paymasterBrut);
const chaine = new ChaineViem(env("URL_NOEUD", "https://sepolia-rollup.arbitrum.io/rpc"));
await chaine.verifier();
const lu = await chaine.lirePaymaster(paymaster);

const coffre = await ouvrirCoffre();
if (!isAddressEqual(coffre.signataire.adresse, lu.signataire)) {
  coffre.fermer();
  throw new Error(`la clé du coffre (${coffre.signataire.adresse}) n'est pas le signataire du paymaster (${lu.signataire}) : refus de démarrer`);
}

const quotas = new Quotas(
  {
    ...REGLES_PAR_DEFAUT,
    compteParJour: nombre("QUOTA_COMPTE_JOUR", REGLES_PAR_DEFAUT.compteParJour),
    compteParMois: nombre("QUOTA_COMPTE_MOIS", REGLES_PAR_DEFAUT.compteParMois),
    transfertsParJetonParMois: nombre("QUOTA_TRANSFERTS_JETON_MOIS", REGLES_PAR_DEFAUT.transfertsParJetonParMois),
    revendeurParJour: nombre("QUOTA_REVENDEUR_JOUR", REGLES_PAR_DEFAUT.revendeurParJour),
    budgetJournalier: grand("BUDGET_JOURNALIER_WEI", REGLES_PAR_DEFAUT.budgetJournalier),
  },
  env("FICHIER_ETAT", "/var/lib/sponsoring/etat.json"),
);
const ctx: Contexte = {
  paymaster,
  registre: lu.registre,
  pointEntree: lu.entryPoint,
  chaine,
  signataire: coffre.signataire,
  quotas,
  plafonds: { ...PLAFONDS_PAR_DEFAUT, coutOperation: grand("COUT_MAX_OPERATION_WEI", PLAFONDS_PAR_DEFAUT.coutOperation) },
  validite: nombre("VALIDITE", 600),
};
const limiteur = new Limiteur(nombre("LIMITE_CLIENT", 10), nombre("LIMITE_TOTALE", 600));
const journal = env("JOURNAL", "/var/log/sponsoring/journal.jsonl");

/** Corps de la requête, limité à 16 Ko (un `initCode` avec gardiens fait quelques Ko). */
function lireCorps(req: IncomingMessage): Promise<string | null> {
  return new Promise((resoudre, rejeter) => {
    const morceaux: Buffer[] = [];
    let taille = 0;
    req.on("data", (m: Buffer) => {
      taille += m.length;
      if (taille > 16_384) {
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
  if (req.method === "GET" && url.pathname === "/sante") {
    return repondre(res, 200, { ok: true, paymaster, signataire: coffre.signataire.adresse, chainId: chaine.chainId });
  }
  if (req.method !== "POST" || url.pathname !== "/v1/sponsoriser") return repondre(res, 404, { erreur: "introuvable" });

  const attente = limiteur.consommer(req.socket.remoteAddress ?? "inconnu");
  if (attente > 0) return repondre(res, 429, { erreur: "trop de demandes" }, { "retry-after": String(attente) });
  try {
    const texte = await lireCorps(req);
    if (texte === null) return repondre(res, 413, { erreur: "corps trop long" });
    let corps: unknown;
    try {
      corps = JSON.parse(texte);
    } catch {
      return repondre(res, 400, { erreur: "JSON invalide" });
    }
    const r = await sponsoriser(corps, ctx);
    appendFileSync(journal, `${JSON.stringify(r.journal)}\n`);
    if (r.journal.alerte) console.error(`ALERTE : ${r.journal.alerte}`);
    if (!r.ok) return repondre(res, r.code, { erreur: r.erreur }, r.attente ? { "retry-after": String(r.attente) } : {});
    return repondre(res, 200, r.reponse);
  } catch (e) {
    console.error("sponsoring impossible :", (e as Error).message);
    return repondre(res, 503, { erreur: "nœud ou coffre indisponible" });
  }
});

const port = nombre("PORT", 8090);
serveur.listen(port, () =>
  console.log(`sponsoring : port ${port}, paymaster ${paymaster}, signataire ${coffre.signataire.adresse} (${coffre.signataire.description})`),
);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => serveur.close(() => (coffre.fermer(), process.exit(0))));
}
