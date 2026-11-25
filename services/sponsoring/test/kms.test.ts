/**
 * Pilote KMS (AWS KMS, clé ECC_SECG_P256K1).
 *
 * - Signature SigV4 : vecteur calculé indépendamment par botocore 1.44.11 (`SigV4Auth`).
 * - Contre un émulateur de l'API KMS (moto) si `URL_KMS_ESSAI` est défini : création d'une
 *   clé secp256k1, refus d'une clé P-256, signatures au format Ethereum. Un émulateur ne
 *   prouve pas la non-exportabilité : il vérifie le protocole et le format.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { hexToBytes, keccak256, recoverAddress, toHex } from "viem";
import { CoffreKms, entetesSigV4 } from "../src/coffre-kms.ts";
import { N_SECP256K1, rsDepuisDer, signatureEthereum } from "../src/signature.ts";

const URL_ESSAI = process.env.URL_KMS_ESSAI;
const IDENTIFIANTS = { cleAcces: "AKIDEXEMPLE", secret: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY" };

describe("signature SigV4 des requêtes KMS", () => {
  it("en-têtes et signature d'une requête GetPublicKey (vecteur fixe)", () => {
    const e = entetesSigV4(
      { region: "eu-west-3", url: "https://kms.eu-west-3.amazonaws.com", identifiants: IDENTIFIANTS },
      "GetPublicKey",
      '{"KeyId":"alias/sponsoring-v1"}',
      new Date("2026-11-25T12:00:00Z"),
    );
    assert.equal(e["x-amz-date"], "20261125T120000Z");
    assert.equal(e["x-amz-target"], "TrentService.GetPublicKey");
    assert.equal(e.host, "kms.eu-west-3.amazonaws.com");
    assert.equal(
      e.authorization,
      "AWS4-HMAC-SHA256 Credential=AKIDEXEMPLE/20261125/eu-west-3/kms/aws4_request, " +
        "SignedHeaders=content-type;host;x-amz-date;x-amz-target, " +
        "Signature=3ad423031bed18650a63cc1f1ac8ff28a046a4284880e28d32a6445fa31efbec",
    );
  });
});

describe("pilote KMS contre un émulateur", { skip: !URL_ESSAI && "URL_KMS_ESSAI non défini" }, () => {
  const creer = async (spec: string): Promise<string> => {
    const corps = JSON.stringify({ KeySpec: spec, KeyUsage: "SIGN_VERIFY" });
    const r = await fetch(URL_ESSAI!, {
      method: "POST",
      headers: entetesSigV4({ region: "eu-west-3", url: URL_ESSAI!, identifiants: IDENTIFIANTS }, "CreateKey", corps, new Date()),
      body: corps,
    });
    return ((await r.json()) as { KeyMetadata: { KeyId: string } }).KeyMetadata.KeyId;
  };

  // moto 5.2 n'implémente pas `MessageType: DIGEST` (documenté dans moto/kms/models.py) : il
  // hache de nouveau le condensat. AWS KMS, lui, le signe tel quel. Contre moto, on vérifie
  // donc la signature sur sha256(condensat) : protocole, DER, s bas, v et adresse depuis la
  // SubjectPublicKeyInfo. Le comportement DIGEST se vérifie sur le vrai KMS (décision 0021).
  it("clé secp256k1 : adresse, signatures DER mises au format Ethereum (s bas, v)", async () => {
    const coffre = new CoffreKms({ region: "eu-west-3", cle: await creer("ECC_SECG_P256K1"), identifiants: IDENTIFIANTS, url: URL_ESSAI! });
    await coffre.verifierCle();
    const adresse = await coffre.adresse();
    let hautes = 0;
    for (let i = 0; i < 20; i++) {
      const condensat = keccak256(toHex(`operation fictive ${i}`));
      const der = await coffre.signerDer(hexToBytes(condensat));
      const rs = rsDepuisDer(der);
      if (rs.s > N_SECP256K1 / 2n) hautes++;
      const signeParMoto = toHex(createHash("sha256").update(hexToBytes(condensat)).digest());
      const signature = await signatureEthereum(signeParMoto, rs, adresse);
      assert.equal(await recoverAddress({ hash: signeParMoto, signature }), adresse);
    }
    assert.ok(hautes > 0, "au moins une signature DER à s haut, corrigée (KMS ne normalise pas s)");
  });

  it("refuse une clé P-256", async () => {
    const coffre = new CoffreKms({ region: "eu-west-3", cle: await creer("ECC_NIST_P256"), identifiants: IDENTIFIANTS, url: URL_ESSAI! });
    await assert.rejects(coffre.signataire(), /KeySpec ECC_NIST_P256/);
  });
});
