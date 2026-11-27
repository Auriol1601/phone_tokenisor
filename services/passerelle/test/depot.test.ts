import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeEach, describe, it } from "node:test";
import { bytesToHex, type Address, type Hex } from "viem";
import { cidBrut } from "../../../attestation/src/cid.ts";
import { ENTETES_DEPOT, messageDepot } from "../../../attestation/src/ipfs.ts";
import { Compteurs } from "../src/compteurs.ts";
import { type ContexteDepot, defautEnveloppe, TAILLE_DEPOT_MAX, traiterDepot } from "../src/depot.ts";
import { maintenantFixe } from "./outils.ts";

/** Enveloppe réelle d'une attestation fictive (scénario du 2026-11-25, deux destinataires). */
const vecteur = JSON.parse(readFileSync(new URL("../../../scenario/resultats/attestation-421614.json", import.meta.url), "utf8")) as { enveloppe: string };
const ENVELOPPE = new Uint8Array(Buffer.from(vecteur.enveloppe, "base64"));
const REGISTRE: Address = "0x43bb930C544036027269B5Fb706b0088389D3524";
const REVENDEUR: Address = "0xe8bC0db0A6258e621B6ddCc04B5FF93166F7a662";

const paire = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
const clePublique = bytesToHex(new Uint8Array(await crypto.subtle.exportKey("raw", paire.publicKey)));

async function entetes(p: { octets?: Uint8Array; horodatage?: number; cle?: CryptoKey; revendeur?: Address } = {}) {
  const horodatage = p.horodatage ?? maintenantFixe();
  const message = messageDepot({ chaine: 421614, registre: REGISTRE, revendeur: p.revendeur ?? REVENDEUR, cid: cidBrut(p.octets ?? ENVELOPPE), horodatage });
  const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, p.cle ?? paire.privateKey, Uint8Array.from(message)));
  return {
    [ENTETES_DEPOT.revendeur]: p.revendeur ?? REVENDEUR,
    [ENTETES_DEPOT.horodatage]: String(horodatage),
    [ENTETES_DEPOT.signature]: Buffer.from(signature).toString("base64url"),
  };
}

let deposes: Uint8Array[];
let ctx: ContexteDepot;
beforeEach(() => {
  deposes = [];
  ctx = {
    chainId: 421614,
    registre: REGISTRE,
    cleRevendeur: async (a: Address): Promise<Hex> => (a === REVENDEUR ? clePublique : "0x"),
    deposer: async (o: Uint8Array) => (deposes.push(o), cidBrut(o)),
    compteurs: new Compteurs(),
    quotaParJour: 2,
    vues: new Map(),
    maintenant: maintenantFixe,
  };
});

describe("forme de l'enveloppe", () => {
  it("accepte une enveloppe réelle (JWE JSON, HPKE-9-KE)", () => {
    assert.equal(defautEnveloppe(ENVELOPPE), null);
  });
  it("refuse ce qui n'est pas une enveloppe chiffrée", () => {
    const texte = (s: string) => new TextEncoder().encode(s);
    assert.match(defautEnveloppe(texte("bonjour"))!, /JSON/);
    assert.match(defautEnveloppe(texte('{"imei":"001234567890128"}'))!, /champs inattendus/);
    const e = JSON.parse(new TextDecoder().decode(ENVELOPPE)) as Record<string, unknown>;
    assert.match(defautEnveloppe(texte(JSON.stringify({ ...e, ciphertext: "en clair !" })))!, /base64url/);
    assert.match(defautEnveloppe(texte(JSON.stringify({ ...e, recipients: [] })))!, /destinataires/);
  });
});

describe("dépôt signé par le revendeur", () => {
  it("dépose et rend le CID", async () => {
    const r = await traiterDepot(ENVELOPPE, await entetes(), ctx);
    assert.ok(r.ok);
    assert.equal(r.cid, cidBrut(ENVELOPPE));
    assert.equal(deposes.length, 1);
    assert.equal(r.journal.revendeur, REVENDEUR);
  });

  it("refuse un dépôt non signé (401), trop long (413), vide (400)", async () => {
    assert.equal(((await traiterDepot(ENVELOPPE, {}, ctx)) as { code: number }).code, 401);
    assert.equal(((await traiterDepot(new Uint8Array(TAILLE_DEPOT_MAX + 1), await entetes(), ctx)) as { code: number }).code, 413);
    assert.equal(((await traiterDepot(new Uint8Array(), await entetes(), ctx)) as { code: number }).code, 400);
    assert.equal(deposes.length, 0);
  });

  it("refuse un horodatage hors de la fenêtre de 5 minutes", async () => {
    const r = await traiterDepot(ENVELOPPE, await entetes({ horodatage: maintenantFixe() - 301 }), ctx);
    assert.ok(!r.ok && r.code === 401 && /fenêtre/.test(r.erreur));
  });

  it("refuse une adresse sans clé inscrite (non autorisé ou révoqué) : 403", async () => {
    const r = await traiterDepot(ENVELOPPE, await entetes({ revendeur: "0x000000000000000000000000000000000000dEaD" }), ctx);
    assert.ok(!r.ok && r.code === 403);
  });

  it("refuse la signature d'une autre clé, ou d'un autre contenu : 401", async () => {
    const autre = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const r = await traiterDepot(ENVELOPPE, await entetes({ cle: autre.privateKey }), ctx);
    assert.ok(!r.ok && r.code === 401 && /signature/.test(r.erreur));
    const autreContenu = new Uint8Array(ENVELOPPE);
    autreContenu[autreContenu.length - 3] ^= 1;
    const s = await traiterDepot(autreContenu, await entetes(), ctx);
    assert.ok(!s.ok && (s.code === 401 || s.code === 422));
  });

  it("refuse une enveloppe mal formée, même signée : 422", async () => {
    const octets = new TextEncoder().encode('{"imei":"001234567890128"}');
    const r = await traiterDepot(octets, await entetes({ octets }), ctx);
    assert.ok(!r.ok && r.code === 422);
  });

  it("refuse le rejeu d'un dépôt (409), puis le dépassement du quota (429)", async () => {
    const e = await entetes();
    assert.ok((await traiterDepot(ENVELOPPE, e, ctx)).ok);
    const rejeu = await traiterDepot(ENVELOPPE, e, ctx);
    assert.ok(!rejeu.ok && rejeu.code === 409);
    assert.ok((await traiterDepot(ENVELOPPE, await entetes({ horodatage: maintenantFixe() - 1 }), ctx)).ok);
    const quota = await traiterDepot(ENVELOPPE, await entetes({ horodatage: maintenantFixe() - 2 }), ctx);
    assert.ok(!quota.ok && quota.code === 429);
  });
});
