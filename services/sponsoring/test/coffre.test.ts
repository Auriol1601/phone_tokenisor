/**
 * Clé de sponsoring dans un vrai SoftHSM2, dans un jeton PKCS#11 temporaire : génération
 * dans le coffre, non-exportabilité, signatures secp256k1 au format Ethereum.
 * Ignorés si SoftHSM2 n'est pas installé (exécuter dans le conteneur : voir README).
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { hexToBigInt, keccak256, recoverAddress, toHex } from "viem";
import type { CoffrePkcs11 } from "../src/coffre-pkcs11.ts";
import { N_SECP256K1 } from "../src/signature.ts";

const BIBLIOTHEQUE = process.env.PKCS11_LIB ?? "/usr/lib/softhsm/libsofthsm2.so";
const disponible = existsSync(BIBLIOTHEQUE);
const PIN = "pin-de-test-jetable";

describe("coffre SoftHSM2 de la clé de sponsoring (PKCS#11, secp256k1)", { skip: !disponible && "SoftHSM2 absent" }, () => {
  let coffre: CoffrePkcs11;

  before(async () => {
    // Import tardif : le module natif PKCS#11 n'est compilé que dans le conteneur.
    const { CoffrePkcs11 } = await import("../src/coffre-pkcs11.ts");
    const dossier = mkdtempSync(join(tmpdir(), "softhsm-"));
    writeFileSync(join(dossier, "softhsm2.conf"), `directories.tokendir = ${dossier}\nobjectstore.backend = file\n`);
    process.env.SOFTHSM2_CONF = join(dossier, "softhsm2.conf");
    execFileSync("softhsm2-util", ["--init-token", "--free", "--label", "essai", "--so-pin", "so-jetable", "--pin", PIN]);
    coffre = CoffrePkcs11.ouvrir(BIBLIOTHEQUE, "essai", PIN);
  });

  after(() => coffre?.fermer());

  it("génère la paire secp256k1 dans le coffre ; l'adresse est stable", () => {
    assert.equal(coffre.cleExiste(), false);
    const adresse = coffre.genererCle();
    assert.match(adresse, /^0x[0-9a-fA-F]{40}$/);
    assert.equal(coffre.adresse(), adresse);
    assert.equal(coffre.cleExiste(), true);
  });

  it("la clé privée n'est pas exportable et ne l'a jamais été", () => {
    assert.equal(coffre.cleNonExportable(), true);
  });

  it("refuse une seconde clé sous le même libellé", () => {
    assert.throws(() => coffre.genererCle(), /déjà présente/);
  });

  it("50 signatures : toutes en s bas et attribuées à l'adresse du coffre", async () => {
    const signataire = coffre.signataire();
    let hautesCorrigees = 0;
    for (let i = 0; i < 50; i++) {
      const condensat = keccak256(toHex(`operation fictive ${i}`));
      const brut = coffre.signerBrut(Buffer.from(condensat.slice(2), "hex"));
      if (hexToBigInt(`0x${brut.subarray(32).toString("hex")}`) > N_SECP256K1 / 2n) hautesCorrigees++;
      const signature = await signataire.signer(condensat);
      assert.ok(hexToBigInt(`0x${signature.slice(66, 130)}`) <= N_SECP256K1 / 2n);
      assert.equal(await recoverAddress({ hash: condensat, signature }), signataire.adresse);
    }
    // SoftHSM2 ne normalise pas s : environ la moitié des signatures brutes sont « hautes ».
    assert.ok(hautesCorrigees > 0, "au moins une signature brute à s haut, corrigée");
  });

  it("une rotation crée une seconde clé, d'une autre adresse", () => {
    const v2 = coffre.genererCle("sponsoring-v2");
    assert.notEqual(v2, coffre.adresse());
    assert.equal(coffre.cleNonExportable("sponsoring-v2"), true);
  });

  it("refuse un condensat qui n'a pas 32 octets", () => {
    assert.throws(() => coffre.signerBrut(Buffer.alloc(31)), /32 octets/);
  });
});
