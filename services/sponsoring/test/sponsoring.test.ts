/** Décision de sponsoring de bout en bout, avec une chaîne simulée et un signataire de test. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getAddress, hexToNumber, recoverAddress, size, slice } from "viem";
import { generatePrivateKey } from "viem/accounts";
import { Quotas } from "../src/quotas.ts";
import { condensat, PLAFONDS_PAR_DEFAUT, STATUT } from "../src/regles.ts";
import { type Contexte, sponsoriser } from "../src/sponsoring.ts";
import { ChaineSimulee, COMPTE, initCodeSafe, json, operation, PAYMASTER, REGISTRE, signataireLogiciel, statut, transfert, u128 } from "./outils.ts";

const T0 = Date.UTC(2026, 10, 25, 12);

function contexte(chaine = new ChaineSimulee()): Contexte {
  return {
    paymaster: PAYMASTER,
    registre: REGISTRE,
    chaine,
    signataire: signataireLogiciel(generatePrivateKey()),
    quotas: new Quotas(),
    plafonds: PLAFONDS_PAR_DEFAUT,
    validite: 600,
    maintenant: () => T0,
  };
}

describe("service de sponsoring", () => {
  it("signe une opération admise : fenêtre de 10 minutes, signature sur le condensat EIP-712", async () => {
    const ctx = contexte();
    const op = operation(transfert(5n));
    const r = await sponsoriser({ operation: json(op) }, ctx);
    assert.ok(r.ok);
    const pad = r.reponse.paymasterAndData;
    assert.equal(size(pad), 52 + 12 + 65);
    assert.equal(slice(pad, 0, 52), op.paymasterAndData);
    assert.equal(hexToNumber(slice(pad, 52, 58)), 0);
    assert.equal(hexToNumber(slice(pad, 58, 64)), T0 / 1000 + 600);
    const h = condensat(op, PAYMASTER, 421614, 0, T0 / 1000 + 600);
    assert.equal(await recoverAddress({ hash: h, signature: slice(pad, 64) }), ctx.signataire.adresse);
    assert.equal(r.journal.decision, "signee");
    assert.equal(r.journal.jeton, "5");
  });

  it("refuse un appel qui échouerait sur la chaîne, sans consommer le quota", async () => {
    const chaine = new ChaineSimulee();
    chaine.appelReussit = false;
    const ctx = contexte(chaine);
    for (let i = 0; i < 8; i++) {
      const r = await sponsoriser({ operation: json(operation(transfert(5n))) }, ctx);
      assert.ok(!r.ok && r.code === 422 && /échouerait/.test(r.erreur));
    }
    chaine.appelReussit = true;
    assert.ok((await sponsoriser({ operation: json(operation(transfert(5n))) }, ctx)).ok, "aucun quota consommé par les refus");
  });

  it("initCode cohérent avec l'état du compte", async () => {
    const chaine = new ChaineSimulee();
    const ctx = contexte(chaine);
    const avecDeploiement = operation(statut(1n, STATUT.vole), { initCode: initCodeSafe(), accountGasLimits: u128(900_000n, 60_000n) });
    const r1 = await sponsoriser({ operation: json(avecDeploiement) }, ctx);
    assert.ok(!r1.ok && /existe déjà/.test(r1.erreur));
    chaine.deployes.clear();
    assert.ok((await sponsoriser({ operation: json(avecDeploiement) }, ctx)).ok);
    const r2 = await sponsoriser({ operation: json(operation(transfert(1n))) }, ctx);
    assert.ok(!r2.ok && /non déployé/.test(r2.erreur));
  });

  it("quotas appliqués ; la déclaration de vol passe encore ; journal sans donnée hors chaîne", async () => {
    const ctx = contexte();
    for (let i = 0; i < 5; i++) assert.ok((await sponsoriser({ operation: json(operation(statut(1n, STATUT.actif))) }, ctx)).ok);
    const r = await sponsoriser({ operation: json(operation(statut(1n, STATUT.actif))) }, ctx);
    assert.ok(!r.ok && r.code === 429 && r.attente);
    assert.ok((await sponsoriser({ operation: json(operation(statut(1n, STATUT.vole))) }, ctx)).ok);
    assert.deepEqual(Object.keys(r.journal).sort(), ["code", "compte", "coutMaxWei", "decision", "fonction", "horodatage", "jeton", "motif", "signataire"]);
    assert.equal(r.journal.compte, getAddress(COMPTE));
  });

  it("refuse une opération mal formée ou non sponsorisable", async () => {
    const ctx = contexte();
    assert.equal((await sponsoriser({}, ctx) as { code: number }).code, 400);
    assert.equal((await sponsoriser({ operation: { sender: "0x12" } }, ctx) as { code: number }).code, 400);
    const r = await sponsoriser({ operation: json(operation(transfert(1n), { gasFees: u128(0n, 10n ** 12n) })) }, ctx);
    assert.ok(!r.ok && r.code === 422);
  });
});
