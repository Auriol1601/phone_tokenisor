/**
 * Passage d'une signature brute de coffre à la signature Ethereum : `s` bas, `v`, DER,
 * clé publique PKCS#11 et SubjectPublicKeyInfo (KMS). Sans coffre : des clés de test.
 */
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { describe, it } from "node:test";
import { hexToBigInt, keccak256, recoverAddress, toHex } from "viem";
import { generatePrivateKey, privateKeyToAccount, sign } from "viem/accounts";
import {
  adresseDuPoint,
  N_SECP256K1,
  pointDepuisEcPoint,
  pointDepuisSpki,
  rsDepuisBrut,
  rsDepuisDer,
  signatureEthereum,
} from "../src/signature.ts";

/** Encodage DER minimal d'une signature, comme le rend un KMS. */
function der(r: bigint, s: bigint): Buffer {
  const entier = (v: bigint) => {
    let b = Buffer.from(v.toString(16).padStart(64, "0"), "hex");
    while (b.length > 1 && b[0] === 0 && b[1]! < 0x80) b = b.subarray(1);
    if (b[0]! >= 0x80) b = Buffer.concat([Buffer.from([0]), b]);
    return Buffer.concat([Buffer.from([0x02, b.length]), b]);
  };
  const corps = Buffer.concat([entier(r), entier(s)]);
  return Buffer.concat([Buffer.from([0x30, corps.length]), corps]);
}

const condensat = keccak256(toHex("operation fictive"));

describe("signature Ethereum depuis une signature de coffre", () => {
  it("s haut ramené en s bas ; v trouvé ; adresse récupérée", async () => {
    for (let i = 0; i < 20; i++) {
      const cle = generatePrivateKey();
      const compte = privateKeyToAccount(cle);
      const { r, s } = await sign({ hash: condensat, privateKey: cle });
      const rs = { r: hexToBigInt(r), s: hexToBigInt(s) };
      // Un coffre peut rendre l'une ou l'autre forme : les deux donnent la même signature.
      const basse = await signatureEthereum(condensat, rs, compte.address);
      const haute = await signatureEthereum(condensat, { r: rs.r, s: N_SECP256K1 - rs.s }, compte.address);
      assert.equal(haute, basse);
      assert.ok(hexToBigInt(`0x${basse.slice(66, 130)}`) <= N_SECP256K1 / 2n, "s bas");
      assert.equal(await recoverAddress({ hash: condensat, signature: basse }), compte.address);
    }
  });

  it("refuse une signature d'une autre clé", async () => {
    const cle = generatePrivateKey();
    const { r, s } = await sign({ hash: condensat, privateKey: cle });
    const autre = privateKeyToAccount(generatePrivateKey()).address;
    await assert.rejects(signatureEthereum(condensat, { r: hexToBigInt(r), s: hexToBigInt(s) }, autre), /ne correspond pas/);
  });

  it("refuse r ou s hors de l'ordre de la courbe", async () => {
    const a = privateKeyToAccount(generatePrivateKey()).address;
    await assert.rejects(signatureEthereum(condensat, { r: 0n, s: 1n }, a), /ordre/);
    await assert.rejects(signatureEthereum(condensat, { r: 1n, s: N_SECP256K1 }, a), /ordre/);
  });

  it("DER (KMS) et brut (PKCS#11) donnent r et s", async () => {
    const cle = generatePrivateKey();
    const { r, s } = await sign({ hash: condensat, privateKey: cle });
    const rs = { r: hexToBigInt(r), s: hexToBigInt(s) };
    assert.deepEqual(rsDepuisDer(der(rs.r, rs.s)), rs);
    assert.deepEqual(rsDepuisDer(der(rs.r, N_SECP256K1 - rs.s)), { r: rs.r, s: N_SECP256K1 - rs.s });
    assert.deepEqual(rsDepuisBrut(Buffer.from(`${r.slice(2)}${s.slice(2)}`, "hex")), rs);
    assert.throws(() => rsDepuisDer(Buffer.concat([der(rs.r, rs.s), Buffer.from([0])])), /longueur/);
    assert.throws(() => rsDepuisBrut(Buffer.alloc(63)), /64 octets/);
  });

  it("clé publique : SubjectPublicKeyInfo secp256k1 et CKA_EC_POINT donnent la même adresse", () => {
    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "secp256k1" });
    const spki = publicKey.export({ format: "der", type: "spki" });
    const point = pointDepuisSpki(spki);
    const d = privateKey.export({ format: "jwk" }).d!;
    const attendue = privateKeyToAccount(toHex(Buffer.from(d, "base64url"))).address;
    assert.equal(adresseDuPoint(point), attendue);
    const enveloppe = Buffer.concat([Buffer.from([0x04, 0x41]), point]);
    assert.equal(adresseDuPoint(pointDepuisEcPoint(enveloppe)), attendue);
    assert.equal(adresseDuPoint(pointDepuisEcPoint(point)), attendue);
  });

  it("refuse une clé publique P-256 (autre courbe)", () => {
    const { publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    assert.throws(() => pointDepuisSpki(publicKey.export({ format: "der", type: "spki" })), /secp256k1/);
  });
});
