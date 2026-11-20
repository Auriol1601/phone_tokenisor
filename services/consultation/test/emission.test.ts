import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { getAddress, type Address } from "viem";
import { hmacPourEmission } from "../src/emission.ts";
import { MagasinJetons } from "../src/jetons.ts";
import { Limiteur } from "../src/limiteur.ts";
import { HMAC_VECTEUR, IMEI_VECTEUR, PEPPER_TEST } from "./vecteur.ts";

const REVENDEUR = "0x00000000000000000000000000000000000000aa" as Address;
const AUTRE = "0x00000000000000000000000000000000000000bb" as Address;
const coffre = { hmac: (m: Buffer) => createHmac("sha256", PEPPER_TEST).update(m).digest() };
const PHASE1 = { imeiDeTestSeulement: true };

function magasinTemporaire(): MagasinJetons {
  return new MagasinJetons(join(mkdtempSync(join(tmpdir(), "jetons-")), "jetons-api.json"));
}

/** Registre factice : ensemble des adresses ayant le rôle REVENDEUR. */
function roles(...revendeurs: Address[]) {
  const ensemble = new Set(revendeurs.map((a) => a.toLowerCase()));
  return { estRevendeur: async (a: Address) => ensemble.has(a.toLowerCase()) };
}

const corps = (imei: string) => JSON.stringify({ imei });

describe("jetons d'API", () => {
  it("ne conserve que l'empreinte du jeton", () => {
    const fichier = join(mkdtempSync(join(tmpdir(), "jetons-")), "jetons-api.json");
    const magasin = new MagasinJetons(fichier);
    const jeton = magasin.creer(REVENDEUR, "essai");
    assert.match(jeton, /^ptk_[A-Za-z0-9_-]{43}$/);
    const contenu = readFileSync(fichier, "utf8");
    assert.ok(!contenu.includes(jeton.slice(4)), "jeton en clair absent du fichier");
    assert.equal(magasin.authentifier(jeton)?.revendeur, getAddress(REVENDEUR));
  });

  it("révocation : le jeton n'authentifie plus", () => {
    const magasin = magasinTemporaire();
    const jeton = magasin.creer(REVENDEUR, "");
    assert.equal(magasin.revoquer(REVENDEUR), 1);
    assert.equal(magasin.authentifier(jeton), null);
    assert.equal(magasin.revoquer(REVENDEUR), 0, "déjà révoqué");
  });

  it("refuse un jeton inconnu ou mal formé", () => {
    const magasin = magasinTemporaire();
    magasin.creer(REVENDEUR, "");
    assert.equal(magasin.authentifier("ptk_inconnu"), null);
    assert.equal(magasin.authentifier("n-importe-quoi"), null);
  });
});

describe("HMAC pour l'émission", () => {
  it("revendeur authentifié et autorisé : HMAC de référence", async () => {
    const magasin = magasinTemporaire();
    const jeton = magasin.creer(REVENDEUR, "");
    const r = await hmacPourEmission(`Bearer ${jeton}`, corps(IMEI_VECTEUR), magasin, roles(REVENDEUR), coffre, new Limiteur(30, 600), PHASE1);
    assert.ok(r.ok);
    assert.equal(r.hmac, HMAC_VECTEUR);
    assert.deepEqual({ ...r.audit, horodatage: "" }, { type: "hmac", horodatage: "", revendeur: getAddress(REVENDEUR), hmac: HMAC_VECTEUR });
    assert.ok(!JSON.stringify(r.audit).includes(IMEI_VECTEUR), "pas d'IMEI dans le journal");
  });

  it("401 sans jeton, avec un jeton inconnu ou révoqué", async () => {
    const magasin = magasinTemporaire();
    const jeton = magasin.creer(REVENDEUR, "");
    const appeler = (autorisation: string | undefined) =>
      hmacPourEmission(autorisation, corps(IMEI_VECTEUR), magasin, roles(REVENDEUR), coffre, new Limiteur(30, 600), PHASE1);
    for (const a of [undefined, "", jeton, `Bearer ptk_faux`, `Basic ${jeton}`]) {
      const r = await appeler(a);
      assert.ok(!r.ok && r.code === 401, String(a));
    }
    magasin.revoquer(REVENDEUR);
    const r = await appeler(`Bearer ${jeton}`);
    assert.ok(!r.ok && r.code === 401);
  });

  it("403 si l'adresse liée n'a plus le rôle REVENDEUR dans le registre", async () => {
    const magasin = magasinTemporaire();
    const jeton = magasin.creer(REVENDEUR, "");
    const r = await hmacPourEmission(`Bearer ${jeton}`, corps(IMEI_VECTEUR), magasin, roles(AUTRE), coffre, new Limiteur(30, 600), PHASE1);
    assert.ok(!r.ok && r.code === 403);
  });

  it("contrôle l'IMEI : 400, 422 ; corps invalide : 400", async () => {
    const magasin = magasinTemporaire();
    const jeton = magasin.creer(REVENDEUR, "");
    const appeler = (c: string) =>
      hmacPourEmission(`Bearer ${jeton}`, c, magasin, roles(REVENDEUR), coffre, new Limiteur(30, 600), PHASE1);
    for (const [c, code] of [
      [corps("002611200000017"), 400],
      [corps("490154203237518"), 422],
      ["{pas du json", 400],
      [JSON.stringify({ imei: 2611200000018 }), 400],
    ] as const) {
      const r = await appeler(c);
      assert.ok(!r.ok && r.code === code, c);
    }
  });

  it("limitation par revendeur", async () => {
    const magasin = magasinTemporaire();
    const jeton = magasin.creer(REVENDEUR, "");
    const limite = new Limiteur(2, 600);
    const appeler = () =>
      hmacPourEmission(`Bearer ${jeton}`, corps(IMEI_VECTEUR), magasin, roles(REVENDEUR), coffre, limite, PHASE1);
    assert.ok((await appeler()).ok);
    assert.ok((await appeler()).ok);
    const r = await appeler();
    assert.ok(!r.ok && r.code === 429 && (r.attente ?? 0) > 0);
  });
});
