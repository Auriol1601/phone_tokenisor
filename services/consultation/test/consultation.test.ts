import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import type { Hex } from "viem";
import { consulter, type LecteurRegistre } from "../src/consultation.ts";
import { chiffreLuhn, normaliserImei } from "../src/imei.ts";
import { Limiteur } from "../src/limiteur.ts";
import type { Lecture } from "../src/registre.ts";
import { HMAC_VECTEUR, IMEI_VECTEUR, PEPPER_TEST } from "./vecteur.ts";

/** Coffre factice : HMAC par node:crypto, pour tester la logique sans HSM. */
const coffreFactice = { hmac: (m: Buffer) => createHmac("sha256", PEPPER_TEST).update(m).digest() };

/** Registre factice : HMAC → lecture. */
function registreFactice(entrees: Record<string, Lecture>): LecteurRegistre & { demandes: Hex[] } {
  const demandes: Hex[] = [];
  return {
    demandes,
    lire: async (h: Hex) => {
      demandes.push(h);
      return entrees[h] ?? { statut: "non_tokenise", idJeton: 0n };
    },
  };
}

const PHASE1 = { imeiDeTestSeulement: true };

describe("IMEI", () => {
  it("normalise et contrôle le chiffre de Luhn", () => {
    assert.equal(normaliserImei("00 2611 2000 0001-8"), IMEI_VECTEUR);
    assert.equal(normaliserImei("002611200000017"), null, "mauvais chiffre de contrôle");
    assert.equal(normaliserImei("00261120000001"), null, "14 chiffres");
    assert.equal(normaliserImei("00261120000001A"), null);
    assert.equal(normaliserImei("0026112000000180"), null, "16 chiffres");
  });

  it("calcule le chiffre de Luhn d'un IMEI réel connu", () => {
    // Exemple classique de la norme : 49015420323751 → 8.
    assert.equal(chiffreLuhn("49015420323751"), "8");
  });
});

describe("consultation", () => {
  it("le HMAC envoyé au registre est le vecteur de référence", async () => {
    const registre = registreFactice({});
    const r = await consulter(IMEI_VECTEUR, null, coffreFactice, registre, PHASE1);
    assert.ok(r.ok);
    assert.deepEqual(registre.demandes, [HMAC_VECTEUR]);
    assert.deepEqual(r.reponse, { statut: "non_tokenise" });
  });

  it("ne renvoie que le statut, jamais l'identifiant", async () => {
    const registre = registreFactice({ [HMAC_VECTEUR]: { statut: "vole", idJeton: 7n } });
    const r = await consulter(IMEI_VECTEUR, null, coffreFactice, registre, PHASE1);
    assert.ok(r.ok);
    assert.deepEqual(r.reponse, { statut: "vole" });
    assert.ok(!JSON.stringify(r.reponse).includes("7"));
  });

  it("contrôle de concordance avec le jeton présenté (CU2)", async () => {
    const registre = registreFactice({ [HMAC_VECTEUR]: { statut: "actif", idJeton: 7n } });
    const bon = await consulter(IMEI_VECTEUR, "7", coffreFactice, registre, PHASE1);
    const mauvais = await consulter(IMEI_VECTEUR, "8", coffreFactice, registre, PHASE1);
    assert.ok(bon.ok && mauvais.ok);
    assert.deepEqual(bon.reponse, { statut: "actif", concordant: true });
    assert.deepEqual(mauvais.reponse, { statut: "actif", concordant: false });
  });

  it("un téléphone non tokénisé ne concorde avec aucun jeton", async () => {
    const r = await consulter(IMEI_VECTEUR, "1", coffreFactice, registreFactice({}), PHASE1);
    assert.ok(r.ok);
    assert.deepEqual(r.reponse, { statut: "non_tokenise", concordant: false });
  });

  it("refuse les saisies invalides sans interroger le registre", async () => {
    const registre = registreFactice({});
    for (const [imei, jeton, code] of [
      ["002611200000017", null, 400],
      ["002611200000018", "0", 400],
      ["002611200000018", "-1", 400],
      ["002611200000018", "1e3", 400],
      ["490154203237518", null, 422], // IMEI réel valide : refusé en phase 1
    ] as const) {
      const r = await consulter(imei, jeton, coffreFactice, registre, PHASE1);
      assert.ok(!r.ok);
      assert.equal(r.code, code, `${imei} ${jeton}`);
    }
    assert.equal(registre.demandes.length, 0);
  });

  it("le journal d'audit ne contient ni IMEI ni identifiant", async () => {
    const registre = registreFactice({ [HMAC_VECTEUR]: { statut: "actif", idJeton: 123456n } });
    const r = await consulter(IMEI_VECTEUR, "123456", coffreFactice, registre, PHASE1);
    assert.ok(r.ok);
    const ligne = JSON.stringify(r.audit);
    assert.ok(!ligne.includes(IMEI_VECTEUR));
    assert.ok(!ligne.includes("123456"));
    assert.equal(r.audit.hmac, HMAC_VECTEUR);
    assert.equal(r.audit.concordant, true);
  });
});

describe("limitation de débit", () => {
  it("10 par minute et par client, puis attente", () => {
    const l = new Limiteur(10, 1000);
    const t = 1_000_000;
    for (let i = 0; i < 10; i++) assert.equal(l.consommer("a", t), 0);
    assert.ok(l.consommer("a", t) > 0, "11e refusée");
    assert.equal(l.consommer("b", t), 0, "autre client servi");
    assert.equal(l.consommer("a", t + 6_000), 0, "un jeton rechargé en 6 s");
  });

  it("plafond global contre l'attaque distribuée", () => {
    const l = new Limiteur(10, 5);
    const t = 1_000_000;
    for (let i = 0; i < 5; i++) assert.equal(l.consommer(`client-${i}`, t), 0);
    assert.ok(l.consommer("client-5", t) > 0);
  });
});
