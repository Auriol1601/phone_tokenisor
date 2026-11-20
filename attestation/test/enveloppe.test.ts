/**
 * Chiffrement multi-destinataires (décisions 0002, 0006) : le propriétaire et le revendeur
 * déchiffrent, un tiers non ; toute altération est refusée ; rien de lisible en clair. Hors ligne.
 */
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { emettre, jwtSigne, nouvelleCleSignature } from "../src/attestation.ts";
import { cidBrut } from "../src/cid.ts";
import {
  chiffrer,
  clePubliqueChiffrement,
  dechiffrer,
  empreinteEnveloppe,
  empreinteJwt,
  lireEnveloppe,
  nouvelleCleChiffrement,
  type CleChiffrement,
} from "../src/enveloppe.ts";
import { attestationFictive } from "../src/fictif.ts";

const IMEI = "001234567890128";

describe("enveloppe chiffrée de l'attestation", () => {
  let sdJwt: string;
  let proprietaire: CleChiffrement;
  let revendeur: CleChiffrement;
  let tiers: CleChiffrement;
  let enveloppe: Uint8Array;

  const modifier = (f: (e: Record<string, unknown>) => void): Uint8Array => {
    const e = JSON.parse(new TextDecoder().decode(enveloppe)) as Record<string, unknown>;
    f(e);
    return new TextEncoder().encode(JSON.stringify(e));
  };

  before(async () => {
    sdJwt = await emettre(attestationFictive(IMEI), {
      chaine: 421614,
      adresse: "0xe8bC0db0A6258e621B6ddCc04B5FF93166F7a662",
      cle: await nouvelleCleSignature(),
    });
    [proprietaire, revendeur, tiers] = await Promise.all([nouvelleCleChiffrement(), nouvelleCleChiffrement(), nouvelleCleChiffrement()]);
    enveloppe = await chiffrer(sdJwt, [await clePubliqueChiffrement(proprietaire), await clePubliqueChiffrement(revendeur)]);
  });

  it("clés X25519 privées non extractibles, clés publiques de 32 octets", async () => {
    assert.equal(proprietaire.privateKey.extractable, false);
    assert.equal((await clePubliqueChiffrement(proprietaire)).length, 32);
  });

  it("le propriétaire et le revendeur déchiffrent l'attestation complète", async () => {
    assert.equal(await dechiffrer(enveloppe, proprietaire), sdJwt);
    assert.equal(await dechiffrer(enveloppe, revendeur), sdJwt);
  });

  it("un tiers ne déchiffre pas", async () => {
    await assert.rejects(dechiffrer(enveloppe, tiers), /aucune entrée/);
  });

  it("rien de lisible en clair : ni champ, ni divulgation, ni identifiant de destinataire", async () => {
    const texte = new TextDecoder().decode(enveloppe);
    for (const secret of [IMEI, "FICTIF", "FNE-TEST", jwtSigne(sdJwt).slice(0, 40), sdJwt.split("~")[1] ?? "x"]) {
      assert.ok(!texte.includes(secret), `${secret.slice(0, 20)}… absent`);
    }
    const { enveloppe: e } = lireEnveloppe(enveloppe);
    assert.deepEqual(Object.keys(e).sort(), ["ciphertext", "iv", "protected", "recipients", "tag"]);
    for (const r of e.recipients) assert.deepEqual(Object.keys(r.header).sort(), ["alg", "ek"]);
  });

  it("l'en-tête porte l'empreinte du JWT signé ; deux chiffrements diffèrent", async () => {
    assert.equal(empreinteEnveloppe(enveloppe), empreinteJwt(jwtSigne(sdJwt)));
    const autre = await chiffrer(sdJwt, [await clePubliqueChiffrement(proprietaire)]);
    assert.notEqual(cidBrut(autre), cidBrut(enveloppe));
    assert.equal(await dechiffrer(autre, proprietaire), sdJwt);
  });

  it("refuse un contenu chiffré ou une étiquette modifiés", async () => {
    const contenu = modifier((e) => {
      const octets = Buffer.from(e.ciphertext as string, "base64url");
      octets[0] = (octets[0] ?? 0) ^ 1;
      e.ciphertext = octets.toString("base64url");
    });
    await assert.rejects(dechiffrer(contenu, proprietaire), /altérée/);
    const etiquette = modifier((e) => {
      e.tag = Buffer.alloc(16).toString("base64url");
    });
    await assert.rejects(dechiffrer(etiquette, revendeur), /altérée/);
  });

  it("refuse un en-tête protégé modifié (autre empreinte annoncée)", async () => {
    const entete = modifier((e) => {
      const h = JSON.parse(Buffer.from(e.protected as string, "base64url").toString());
      h.empreinte = empreinteJwt("autre.jwt.signe");
      e.protected = Buffer.from(JSON.stringify(h)).toString("base64url");
    });
    await assert.rejects(dechiffrer(entete, proprietaire));
  });

  it("refuse un algorithme de destinataire inconnu", async () => {
    const alg = modifier((e) => {
      (e.recipients as { header: { alg: string } }[])[0]!.header.alg = "ECDH-ES+A256KW";
    });
    await assert.rejects(dechiffrer(alg, proprietaire), /algorithme de destinataire/);
  });
});
