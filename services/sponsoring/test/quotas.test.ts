/** Quotas, exemption de la déclaration de vol, budget global, blocage, persistance. */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { type Demande, Quotas, REGLES_PAR_DEFAUT } from "../src/quotas.ts";
import { STATUT } from "../src/regles.ts";

const T0 = Date.UTC(2026, 10, 25);
const H = 3600 * 1000;
const COMPTE = "0x00000000000000000000000000000000c0ffee01";
const d = (o: Partial<Demande> = {}): Demande => ({ compte: COMPTE, fonction: "modifierStatut", jeton: 1n, statutVise: STATUT.actif, coutMax: 1000n, ...o });

function signer(q: Quotas, demande: Demande, t: number) {
  const v = q.evaluer(demande, t);
  if (v.ok) q.enregistrer(demande, v.exempte, t);
  return v;
}

describe("quotas du sponsoring", () => {
  it("compte : 5 opérations par 24 h, puis refus avec délai ; de nouveau permis 24 h après", () => {
    const q = new Quotas();
    for (let i = 0; i < 5; i++) assert.ok(signer(q, d(), T0 + i * H).ok);
    const v = q.evaluer(d(), T0 + 5 * H);
    assert.ok(!v.ok && v.code === 429 && v.attente === 19 * 3600);
    assert.ok(signer(q, d(), T0 + 24 * H + 1).ok);
  });

  it("compte : 20 par 30 jours", () => {
    const q = new Quotas();
    for (let i = 0; i < 20; i++) assert.ok(signer(q, d(), T0 + i * 25 * H).ok);
    const v = q.evaluer(d(), T0 + 20 * 25 * H);
    assert.ok(!v.ok && v.code === 429);
  });

  it("déclaration de vol ou de perte : toujours sponsorisée ; le retour à actif compte", () => {
    const q = new Quotas();
    for (let i = 0; i < 5; i++) assert.ok(signer(q, d(), T0 + i).ok);
    assert.ok(!q.evaluer(d(), T0 + 10).ok);
    const vol = signer(q, d({ statutVise: STATUT.vole }), T0 + 11);
    assert.ok(vol.ok && vol.exempte);
    assert.ok(signer(q, d({ statutVise: STATUT.perdu }), T0 + 12).ok);
  });

  it("transferts d'un même jeton : 3 par 30 jours, quel que soit le compte", () => {
    const q = new Quotas();
    for (let i = 0; i < 3; i++) {
      assert.ok(signer(q, d({ compte: `0x${String(i).padStart(40, "0")}`, fonction: "transferFrom", jeton: 42n }), T0 + i).ok);
    }
    const v = q.evaluer(d({ compte: "0x0000000000000000000000000000000000000009", fonction: "transferFrom", jeton: 42n }), T0 + 5);
    assert.ok(!v.ok && /ce jeton/.test(v.erreur));
    assert.ok(q.evaluer(d({ fonction: "transferFrom", jeton: 43n }), T0 + 6).ok);
  });

  it("revendeur : 100 émissions par 24 h, alerte au-delà, pas de blocage automatique", () => {
    const q = new Quotas();
    const e = d({ fonction: "emettre", jeton: undefined, statutVise: undefined });
    for (let i = 0; i < 100; i++) assert.ok(signer(q, e, T0 + i).ok);
    for (let i = 0; i < 5; i++) {
      const v = q.evaluer(e, T0 + 200 + i);
      assert.ok(!v.ok && v.code === 429 && v.alerte?.includes("revendeur") && !v.blocage);
    }
  });

  it("budget global : la somme des coûts maximaux sur 24 h, même pour une déclaration de vol", () => {
    const q = new Quotas({ ...REGLES_PAR_DEFAUT, budgetJournalier: 2500n });
    assert.ok(signer(q, d({ coutMax: 2000n }), T0).ok);
    const v = q.evaluer(d({ statutVise: STATUT.vole, coutMax: 600n }), T0 + 1);
    assert.ok(!v.ok && v.code === 503);
    assert.ok(q.evaluer(d({ statutVise: STATUT.vole, coutMax: 600n }), T0 + 24 * H + 1).ok);
  });

  it("abus répété : 3 refus pour quota en 24 h, compte bloqué 30 jours ; déblocage manuel", () => {
    const q = new Quotas();
    for (let i = 0; i < 5; i++) signer(q, d(), T0 + i);
    assert.equal((q.evaluer(d(), T0 + 10) as { code: number }).code, 429);
    assert.equal((q.evaluer(d(), T0 + 11) as { code: number }).code, 429);
    const v = q.evaluer(d(), T0 + 12);
    assert.ok(!v.ok && v.code === 403 && v.blocage);
    // Même une déclaration de vol est refusée au compte bloqué : il paie alors lui-même.
    assert.equal((q.evaluer(d({ statutVise: STATUT.vole }), T0 + 13) as { code: number }).code, 403);
    assert.ok(q.bloque(COMPTE, T0 + 29 * 24 * H));
    assert.equal(q.bloque(COMPTE, T0 + 31 * 24 * H), null);
    assert.ok(q.debloquer(COMPTE, T0 + 14));
    assert.equal(q.bloque(COMPTE, T0 + 15), null);
  });

  it("état persisté : relu au redémarrage et après un blocage posé par l'administration", () => {
    const fichier = join(mkdtempSync(join(tmpdir(), "sponsoring-")), "etat.json");
    const service = new Quotas(REGLES_PAR_DEFAUT, fichier);
    for (let i = 0; i < 5; i++) signer(service, d(), T0 + i);
    assert.ok(!new Quotas(REGLES_PAR_DEFAUT, fichier).evaluer(d(), T0 + 10).ok, "quota conservé au redémarrage");
    new Quotas(REGLES_PAR_DEFAUT, fichier).bloquer("0x00000000000000000000000000000000000b0b01", 30, "revendeur abusif", T0 + 20);
    const v = service.evaluer(d({ compte: "0x00000000000000000000000000000000000B0B01".toLowerCase() }), T0 + 21);
    assert.ok(!v.ok && v.code === 403 && /revendeur abusif/.test(v.erreur));
  });
});
