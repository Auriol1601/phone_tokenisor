/**
 * Chiffrement multi-destinataires (décisions 0002, 0006) : le propriétaire et le revendeur
 * déchiffrent, un tiers non ; toute altération est refusée ; rien de lisible en clair. Hors ligne.
 */
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import * as HPKE from "hpke";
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
  structureDestinataire,
  type CleChiffrement,
} from "../src/enveloppe.ts";
import { attestationFictive } from "../src/fictif.ts";
import { SUITE } from "../src/hpke.ts";
import { cleDepuisGraine, nouvelleGraine } from "../src/sauvegarde.ts";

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

  it("clés MLKEM768-X25519 privées non extractibles, clés publiques de 1 216 octets", async () => {
    assert.equal(proprietaire.privateKey.extractable, false);
    assert.equal(proprietaire.privateKey.algorithm.name, "MLKEM768-X25519");
    assert.equal((await clePubliqueChiffrement(proprietaire)).length, 1216);
  });

  it("entrées HPKE-9-KE : clé encapsulée de 1 120 octets, CEK scellée de 48 octets ; un seul bloc IPFS", () => {
    const { enveloppe: e } = lireEnveloppe(enveloppe);
    for (const r of e.recipients) {
      assert.equal(r.header.alg, "HPKE-9-KE");
      assert.equal(Buffer.from(r.header.ek, "base64url").length, 1120);
      assert.equal(Buffer.from(r.encrypted_key, "base64url").length, 48);
    }
    assert.ok(enveloppe.length < 8_000, `${enveloppe.length} octets`);
    cidBrut(enveloppe); // refuse plus d'un bloc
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

  it("refuse un algorithme de destinataire inconnu ou l'ancien format X25519 seul", async () => {
    for (const inconnu of ["ECDH-ES+A256KW", "HPKE-X25519-SHA256-A256GCM"]) {
      const alg = modifier((e) => {
        (e.recipients as { header: { alg: string } }[])[0]!.header.alg = inconnu;
      });
      await assert.rejects(dechiffrer(alg, proprietaire), /algorithme de destinataire/);
    }
  });

  it("une entrée transplantée d'une autre enveloppe ne déchiffre pas le contenu", async () => {
    const autre = lireEnveloppe(await chiffrer(sdJwt, [await clePubliqueChiffrement(proprietaire)])).enveloppe;
    const greffe = modifier((e) => {
      e.recipients = autre.recipients;
    });
    await assert.rejects(dechiffrer(greffe, proprietaire), /altérée/);
  });
});

/**
 * Interopérabilité : le WebCrypto natif (OpenSSL 3.5, Node ≥ 24.22) et noble produisent et
 * ouvrent les mêmes octets. Sauté si le moteur n'a pas MLKEM768-X25519.
 */
const natif = (globalThis.SubtleCrypto as unknown as { supports?: (op: string, alg: string) => boolean }).supports?.(
  "generateKey",
  "MLKEM768-X25519",
);
describe("interopérabilité avec le WebCrypto natif", { skip: !natif && "WebCrypto sans MLKEM768-X25519 (Node < 24.22)" }, () => {
  const suiteNative = () => new HPKE.CipherSuite(HPKE.KEM_MLKEM768_X25519, HPKE.KDF_SHAKE256, HPKE.AEAD_AES_256_GCM);
  const info = structureDestinataire("A256GCM");

  it("même graine, même clé publique", async () => {
    const graine = nouvelleGraine();
    const nat = await suiteNative().DeriveKeyPair(graine, false);
    const nob = await cleDepuisGraine(graine);
    assert.deepEqual(await suiteNative().SerializePublicKey(nat.publicKey), await clePubliqueChiffrement(nob));
  });

  it("enveloppe chiffrée par noble, entrée ouverte et contenu déchiffré par le natif", async () => {
    const sdJwt = await emettre(attestationFictive(IMEI), {
      chaine: 421614,
      adresse: "0xe8bC0db0A6258e621B6ddCc04B5FF93166F7a662",
      cle: await nouvelleCleSignature(),
    });
    const nat = await suiteNative().GenerateKeyPair(false);
    const { enveloppe: e } = lireEnveloppe(await chiffrer(sdJwt, [await suiteNative().SerializePublicKey(nat.publicKey)]));
    const r = e.recipients[0]!;
    const cek = await suiteNative().Open(nat, Buffer.from(r.header.ek, "base64url"), Buffer.from(r.encrypted_key, "base64url"), { info });
    const cle = await crypto.subtle.importKey("raw", Uint8Array.from(cek), "AES-GCM", false, ["decrypt"]);
    const clair = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: Buffer.from(e.iv, "base64url"), additionalData: Buffer.from(e.protected, "ascii") },
      cle,
      Buffer.concat([Buffer.from(e.ciphertext, "base64url"), Buffer.from(e.tag, "base64url")]),
    );
    assert.equal(Buffer.from(clair).toString("ascii"), sdJwt);
  });

  it("CEK scellée par le natif, ouverte par noble", async () => {
    const nob = await nouvelleCleChiffrement();
    const cek = crypto.getRandomValues(new Uint8Array(32));
    const s = suiteNative();
    const { encapsulatedSecret, ciphertext } = await s.Seal(await s.DeserializePublicKey(await clePubliqueChiffrement(nob)), cek, { info });
    assert.deepEqual(await SUITE.Open(nob, encapsulatedSecret, ciphertext, { info }), cek);
  });
});
