/**
 * Vecteurs publiés par les normes : les bibliothèques et nos calculs reproduisent
 * draft-ietf-hpke-pq-05 (HPKE, KEM MLKEM768-X25519), draft-connolly-cfrg-xwing-kem-11
 * (X-Wing, ML-KEM-768 de FIPS 203 + X25519), draft-ietf-jose-hpke-encrypt-22
 * (Recipient_structure), RFC 9901 (SD-JWT, sd_hash) et le CID d'IPFS. Hors ligne.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { ml_kem768_x25519 } from "@noble/post-quantum/hybrid.js";
import { AEAD_ChaCha20Poly1305, KDF_SHAKE256, KEM_MLKEM768_X25519 } from "@panva/hpke-noble";
import { SdJwtInstance } from "@sd-jwt/core";
import * as HPKE from "hpke";
import { bytesToHex, hexToBytes } from "viem";
import { condensatPresentation } from "../src/attestation.ts";
import { cidBrut } from "../src/cid.ts";
import { structureDestinataire } from "../src/enveloppe.ts";
import { SUITE } from "../src/hpke.ts";

const octets = (h: string) => hexToBytes(`0x${h}`);
const hex = (o: Uint8Array) => bytesToHex(o).slice(2);
const vecteur = (nom: string) => JSON.parse(readFileSync(new URL(`./vecteurs/${nom}`, import.meta.url), "utf8"));

describe("draft-ietf-hpke-pq-05, annexe A — MLKEM768-X25519, SHAKE256, ChaCha20Poly1305, mode de base", () => {
  const v = vecteur("hpke-pq-05-mlkem768-x25519-shake256.json");
  // Mêmes fabriques de KEM et de KDF que notre suite (hpke.ts) ; seul l'AEAD du vecteur diffère.
  const suite = new HPKE.CipherSuite(KEM_MLKEM768_X25519, KDF_SHAKE256, AEAD_ChaCha20Poly1305);

  it("identifiants de notre suite : KEM 0x647a, KDF 0x0011, AEAD 0x0002", () => {
    assert.deepEqual([SUITE.KEM.id, SUITE.KDF.id, SUITE.AEAD.id], [0x647a, 0x0011, 0x0002]);
    assert.deepEqual([v.kem_id, v.kdf_id], [0x647a, 0x0011]);
  });

  it("DeriveKeyPair(ikmR) redonne pkRm et la graine skRm", async () => {
    const cle = await suite.DeriveKeyPair(octets(v.ikmR), true);
    assert.equal(hex(await suite.SerializePublicKey(cle.publicKey)), v.pkRm);
    assert.equal(hex(await suite.SerializePrivateKey(cle.privateKey)), v.skRm);
  });

  it("Open(enc, ct, aad, info) redonne le clair (séquence 0)", async () => {
    const cle = await suite.DeriveKeyPair(octets(v.ikmR), false);
    const e = v.encryption0;
    const clair = await suite.Open(cle, octets(v.enc), octets(e.ct), { aad: octets(e.aad), info: octets(v.info) });
    assert.equal(hex(clair), e.pt);
  });
});

describe("draft-connolly-cfrg-xwing-kem-11, annexe C — même format que MLKEM768-X25519", () => {
  const v = vecteur("xwing-11-c1.json");

  it("la graine donne la clé publique ; encapsulation et décapsulation redonnent ct et ss", () => {
    const { publicKey, secretKey } = ml_kem768_x25519.keygen(octets(v.seed));
    assert.equal(hex(publicKey), v.pk);
    const { cipherText, sharedSecret } = ml_kem768_x25519.encapsulate(publicKey, octets(v.eseed));
    assert.deepEqual([hex(cipherText), hex(sharedSecret)], [v.ct, v.ss]);
    assert.equal(hex(ml_kem768_x25519.decapsulate(octets(v.ct), secretKey)), v.ss);
  });

  it("tailles de la suite : clé publique 1 216 octets, clé encapsulée 1 120 octets", () => {
    assert.deepEqual([v.pk.length / 2, v.ct.length / 2, SUITE.KEM.Npk, SUITE.KEM.Nenc], [1216, 1120, 1216, 1120]);
  });
});

describe("draft-ietf-jose-hpke-encrypt-22 §6.1.1 — Recipient_structure", () => {
  it("exemple publié pour A128GCM", () => {
    assert.equal(hex(structureDestinataire("A128GCM")), "4a4f53452d48504b452072637074ff4131323847434dff");
  });
});

describe("RFC 9901 — SD-JWT", () => {
  // §5.2 : SD-JWT+KB présenté au vérificateur ; annexe A.5 : clé de l'émetteur des exemples.
  const sdJwtKb = readFileSync(new URL("./vecteurs/rfc9901-presentation-5.2.txt", import.meta.url), "ascii").trim();
  const presentation = `${sdJwtKb.slice(0, sdJwtKb.lastIndexOf("~"))}~`; // sans le KB-JWT
  const jwkEmetteur = {
    kty: "EC",
    crv: "P-256",
    x: "b28d4MwZMjw8-00CG4xfnn9SLMVMM19SlqZpVb_uNtQ",
    y: "Xv5zWwuoaTgdS6hV43yI6gBwTnjukmFQQnJ_kCxzqk8",
  };

  it("§4.2.3 : condensat d'une divulgation", () => {
    const divulgation = "WyJfMjZiYzRMVC1hYzZxMktJNmNCVzVlcyIsICJmYW1pbHlfbmFtZSIsICJNw7ZiaXVzIl0";
    assert.equal(createHash("sha256").update(divulgation, "ascii").digest("base64url"), "X9yH0Ajrdm1Oij4tWso9UzzKJvPoDxwmuEcO3XAdRC0");
  });

  it("§4.3.1 et §5.2 : notre condensat de présentation est le sd_hash du KB-JWT de l'exemple", () => {
    const sdHash = "0_Af-2B-EhLWX5ydh_w2xzwmO6iM66B_2QCEanI4fUY";
    assert.equal(condensatPresentation(presentation), bytesToHex(new Uint8Array(Buffer.from(sdHash, "base64url"))));
  });

  it("§5.2 : @sd-jwt/core vérifie la présentation de l'exemple avec la clé de l'annexe A.5", async () => {
    const cle = await crypto.subtle.importKey("jwk", jwkEmetteur, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const instance = new SdJwtInstance({
      verifier: (donnees, signature) =>
        crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, cle, Buffer.from(signature, "base64url"), Buffer.from(donnees, "ascii")),
      hasher: (donnees, alg) => {
        assert.equal(alg, "sha-256");
        return new Uint8Array(createHash("sha256").update(typeof donnees === "string" ? donnees : Buffer.from(donnees)).digest());
      },
      hashAlg: "sha-256",
    });
    const { payload } = await instance.verify(presentation, { currentDate: 1_748_537_244 });
    assert.equal(payload.given_name, "John");
    assert.equal(payload.family_name, "Doe");
    assert.equal(payload.email, undefined, "champ non présenté");
  });
});

describe("CID IPFS d'un bloc brut (CIDv1, raw, SHA-256)", () => {
  it("bloc vide : CID connu", () => {
    assert.equal(cidBrut(new Uint8Array()), "bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku");
  });
  it("« phonetok » : CID calculé par Kubo 0.43.1", () => {
    assert.equal(cidBrut(new TextEncoder().encode("phonetok")), "bafkreifdis5qssnp7fntnwk7octvmfalwjxyx3fzopy5f3nzzixhxexbtu");
  });
  it("refuse un contenu de plus d'un bloc", () => {
    assert.throws(() => cidBrut(new Uint8Array(262_145)), /plus d'un bloc/);
  });
});
