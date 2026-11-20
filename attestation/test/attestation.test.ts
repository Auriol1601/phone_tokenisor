/**
 * Attestation SD-JWT : émission, présentation sélective, vérification et refus des
 * falsifications (dont la régression CVE-2026-62374 : divulgation altérée ignorée). Hors ligne.
 */
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { decodeJwt } from "@sd-jwt/core";
import type { Address, Hex } from "viem";
import {
  CHAMPS,
  champsReveles,
  clePubliqueSignature,
  condensatPresentation,
  emetteur,
  emettre,
  jwtSigne,
  nouvelleCleSignature,
  presenter,
  verifierAttestation,
} from "../src/attestation.ts";
import { attestationFictive } from "../src/fictif.ts";

const CHAINE = 421614;
const REVENDEUR: Address = "0xe8bC0db0A6258e621B6ddCc04B5FF93166F7a662";
const IMEI = "001234567890128";

const b64json = (valeur: unknown) => Buffer.from(JSON.stringify(valeur)).toString("base64url");
const deB64json = (texte: string) => JSON.parse(Buffer.from(texte, "base64url").toString("utf8"));

describe("attestation SD-JWT", () => {
  let cle: CryptoKeyPair;
  let clePublique: Hex;
  let sdJwt: string;
  let attendu: { clePublique: Hex; emetteur: string };

  before(async () => {
    cle = await nouvelleCleSignature();
    clePublique = await clePubliqueSignature(cle);
    sdJwt = await emettre(attestationFictive(IMEI), { chaine: CHAINE, adresse: REVENDEUR, cle });
    attendu = { clePublique, emetteur: emetteur(CHAINE, REVENDEUR) };
  });

  it("clé du revendeur : point P-256 non compressé de 65 octets, clé privée non extractible", () => {
    assert.match(clePublique, /^0x04[0-9a-f]{128}$/);
    assert.equal(cle.privateKey.extractable, false);
  });

  it("JWT signé ES256, type dc+sd-jwt, aucun champ en clair, une divulgation par champ", () => {
    const { header, payload } = decodeJwt<Record<string, unknown>, Record<string, unknown>>(jwtSigne(sdJwt));
    assert.deepEqual(header, { typ: "dc+sd-jwt", alg: "ES256" });
    assert.deepEqual(Object.keys(payload).sort(), ["_sd", "_sd_alg", "iss", "vct"]);
    assert.equal(payload.iss, `eip155:421614:${REVENDEUR}`);
    assert.equal((payload._sd as string[]).length, CHAMPS.length);
    assert.equal(sdJwt.split("~").length - 2, CHAMPS.length);
    const jwtClair = Buffer.from(jwtSigne(sdJwt).split(".")[1] ?? "", "base64url").toString();
    for (const secret of [IMEI, "FICTIF", "95000", "FNE-TEST"]) assert.ok(!jwtClair.includes(secret), `${secret} absent du JWT`);
  });

  it("présentation sélective : seuls les champs choisis sont révélés et vérifiés", async () => {
    const presentation = await presenter(sdJwt, ["modele", "date_vente", "facture"]);
    const revelee = await verifierAttestation(presentation, attendu);
    assert.deepEqual(champsReveles(revelee).sort(), ["date_vente", "facture", "modele"]);
    assert.equal(revelee.imei, undefined);
    assert.equal(revelee.acheteur, undefined);
    assert.equal(revelee.facture?.type, "FNE");
    assert.ok(!presentation.includes(Buffer.from(IMEI).toString("base64url")));
  });

  it("chaque champ se révèle seul ; aucun champ : seuls iss et vct", async () => {
    for (const champ of CHAMPS) {
      const revelee = await verifierAttestation(await presenter(sdJwt, [champ]), attendu);
      assert.deepEqual(champsReveles(revelee), [champ]);
    }
    const vide = await verifierAttestation(await presenter(sdJwt, []), attendu);
    assert.deepEqual(Object.keys(vide).sort(), ["iss", "vct"]);
  });

  it("refuse une autre clé et un autre émetteur", async () => {
    const presentation = await presenter(sdJwt, ["modele"]);
    const autre = await clePubliqueSignature(await nouvelleCleSignature());
    await assert.rejects(verifierAttestation(presentation, { ...attendu, clePublique: autre }));
    await assert.rejects(verifierAttestation(presentation, { ...attendu, emetteur: emetteur(CHAINE, "0x0000000000000000000000000000000000000001") }));
    await assert.rejects(verifierAttestation(presentation, { ...attendu, clePublique: "0x04f1c71f" }), /65 octets/);
  });

  it("refuse une divulgation modifiée (même sel, autre valeur) — régression CVE-2026-62374", async () => {
    const [jwt, ...divulgations] = (await presenter(sdJwt, ["imei"])).split("~");
    const [selImei, nom] = deB64json(divulgations[0] ?? "") as [string, string, string];
    const falsifiee = b64json([selImei, nom, "009999999999994"]);
    await assert.rejects(verifierAttestation(`${jwt}~${falsifiee}~`, attendu));
  });

  it("refuse une divulgation corrompue (octet modifié, UTF-8 invalide)", async () => {
    const [jwt, divulgation] = (await presenter(sdJwt, ["modele"])).split("~");
    const octets = Buffer.from(divulgation ?? "", "base64url");
    octets[octets.length - 3] = 0xff;
    await assert.rejects(verifierAttestation(`${jwt}~${octets.toString("base64url")}~`, attendu));
  });

  it("refuse une divulgation issue d'une autre attestation, et un doublon", async () => {
    const autre = await emettre(attestationFictive(IMEI), { chaine: CHAINE, adresse: REVENDEUR, cle });
    const etrangere = (await presenter(autre, ["prix"])).split("~")[1];
    const presentation = await presenter(sdJwt, ["modele"]);
    await assert.rejects(verifierAttestation(`${presentation}${etrangere}~`, attendu));
    const doublon = presentation.split("~")[1];
    await assert.rejects(verifierAttestation(`${presentation}${doublon}~`, attendu));
  });

  it("refuse un JWT dont la charge a été modifiée, et une présentation avec KB-JWT", async () => {
    const presentation = await presenter(sdJwt, ["modele"]);
    const [entete, charge, signature] = jwtSigne(presentation).split(".");
    const modifiee = b64json({ ...deB64json(charge ?? ""), vct: "urn:autre" });
    await assert.rejects(verifierAttestation(presentation.replace(`${entete}.${charge}.`, `${entete}.${modifiee}.`), attendu));
    assert.ok(signature);
    await assert.rejects(verifierAttestation(`${presentation}eyJhbGciOiJFUzI1NiJ9.e30.c2ln`, attendu), /sans KB-JWT/);
  });

  it("condensat de présentation : SHA-256 de la présentation, change avec les champs révélés", async () => {
    const a = await presenter(sdJwt, ["modele"]);
    const b = await presenter(sdJwt, ["modele", "prix"]);
    assert.match(condensatPresentation(a), /^0x[0-9a-f]{64}$/);
    assert.notEqual(condensatPresentation(a), condensatPresentation(b));
    assert.equal(condensatPresentation(a), condensatPresentation(a));
    assert.throws(() => condensatPresentation(`${a}eyJhbGciOiJFUzI1NiJ9.e30.c2ln`), /sans KB-JWT/);
  });
});
