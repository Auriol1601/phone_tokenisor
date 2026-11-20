/**
 * Tests du coffre sur un vrai SoftHSM2, dans un jeton PKCS#11 temporaire.
 * Ignorés si SoftHSM2 n'est pas installé (exécuter dans le conteneur : voir README).
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import type { Coffre } from "../src/coffre.ts";
import { HMAC_VECTEUR, IMEI_VECTEUR, PEPPER_TEST } from "./vecteur.ts";

const BIBLIOTHEQUE = process.env.PKCS11_LIB ?? "/usr/lib/softhsm/libsofthsm2.so";
const disponible = existsSync(BIBLIOTHEQUE);
const PIN = "pin-de-test-jetable";

describe("coffre SoftHSM2 (PKCS#11)", { skip: !disponible && "SoftHSM2 absent" }, () => {
  let coffre: Coffre;

  before(async () => {
    // Import tardif : le module natif PKCS#11 n'est compilé que dans le conteneur.
    const { Coffre } = await import("../src/coffre.ts");
    // Jeton jetable, isolé du jeton « phonetok » du service.
    const dossier = mkdtempSync(join(tmpdir(), "softhsm-"));
    writeFileSync(join(dossier, "softhsm2.conf"), `directories.tokendir = ${dossier}\nobjectstore.backend = file\n`);
    process.env.SOFTHSM2_CONF = join(dossier, "softhsm2.conf");
    execFileSync("softhsm2-util", ["--init-token", "--free", "--label", "essai", "--so-pin", "so-jetable", "--pin", PIN]);
    coffre = Coffre.ouvrir(BIBLIOTHEQUE, "essai", PIN);
  });

  after(() => coffre?.fermer());

  it("pepper de test importé : même HMAC qu'OpenSSL et Solidity", () => {
    coffre.importerCle(Buffer.from(PEPPER_TEST, "ascii"));
    const h = coffre.hmac(Buffer.from(IMEI_VECTEUR, "ascii"));
    assert.equal(`0x${h.toString("hex")}`, HMAC_VECTEUR);
  });

  it("la valeur du pepper ne peut pas être lue", () => {
    assert.equal(coffre.cleNonExportable(), true);
  });

  it("refuse un second pepper sous le même libellé", () => {
    assert.throws(() => coffre.importerCle(Buffer.from("autre", "ascii")), /déjà présente/);
  });

  it("pepper généré dans le coffre (production) : non exportable, HMAC différent", () => {
    coffre.genererCle("pepper-genere");
    assert.equal(coffre.cleNonExportable("pepper-genere"), true);
    const h = coffre.hmac(Buffer.from(IMEI_VECTEUR, "ascii"), "pepper-genere");
    assert.equal(h.length, 32);
    assert.notEqual(`0x${h.toString("hex")}`, HMAC_VECTEUR);
  });
});
