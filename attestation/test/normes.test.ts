/**
 * Vecteurs publiés par les normes : les bibliothèques et nos calculs reproduisent RFC 9180
 * (HPKE), RFC 9901 (SD-JWT, sd_hash) et le CID d'IPFS. Hors ligne.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { SdJwtInstance } from "@sd-jwt/core";
import * as HPKE from "hpke";
import { bytesToHex, hexToBytes } from "viem";
import { condensatPresentation } from "../src/attestation.ts";
import { cidBrut } from "../src/cid.ts";

describe("RFC 9180, annexe A.1 — DHKEM(X25519, HKDF-SHA256), HKDF-SHA256, AES-128-GCM, mode de base", () => {
  const v = {
    info: "4f6465206f6e2061204772656369616e2055726e",
    ikmR: "6db9df30aa07dd42ee5e8181afdb977e538f5e1fec8a06223f33f7013e525037",
    pkRm: "3948cfe0ad1ddb695d780e59077195da6c56506b027329794ab02bca80815c4d",
    enc: "37fda3567bdbd628e88668c3c8d7e97d1d1253b6d4ea6d44c150f741f1bf4431",
    pt: "4265617574792069732074727574682c20747275746820626561757479",
    aad: "436f756e742d30",
    ct: "f938558b5d72f1a23810b4be2ab4f84331acc02fc97babc53a52ae8218a355a96d8770ac83d07bea87e13c512a",
  };
  const octets = (h: string) => hexToBytes(`0x${h}`);
  const suite = new HPKE.CipherSuite(HPKE.KEM_DHKEM_X25519_HKDF_SHA256, HPKE.KDF_HKDF_SHA256, HPKE.AEAD_AES_128_GCM);

  it("DeriveKeyPair(ikmR) redonne pkRm", async () => {
    const cle = await suite.DeriveKeyPair(octets(v.ikmR), false);
    assert.equal(bytesToHex(await suite.SerializePublicKey(cle.publicKey)), `0x${v.pkRm}`);
  });

  it("Open(enc, ct, aad, info) redonne le clair (séquence 0)", async () => {
    const cle = await suite.DeriveKeyPair(octets(v.ikmR), false);
    const clair = await suite.Open(cle, octets(v.enc), octets(v.ct), { aad: octets(v.aad), info: octets(v.info) });
    assert.equal(bytesToHex(clair), `0x${v.pt}`);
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
