/** Règles d'acceptation (P1 hors chaîne, en-tête, fabrique, plafonds) et lecture de l'opération. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { concat, encodeFunctionData, getAddress, parseAbi, toHex } from "viem";
import { analyser, lireOperation, PLAFONDS_PAR_DEFAUT, STATUT } from "../src/regles.ts";
import { appelRegistre, emission, initCodeSafe, json, operation, PAYMASTER, PRIX_DE_BASE, REGISTRE, statut, transfert, u128 } from "./outils.ts";

const P = PLAFONDS_PAR_DEFAUT;
const analyse = (op: ReturnType<typeof operation>) => analyser(op, PAYMASTER, REGISTRE, PRIX_DE_BASE, P);
const refuse = (op: ReturnType<typeof operation>, motif: RegExp) => {
  const r = analyse(op);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.erreur, motif);
};

describe("règles du sponsoring", () => {
  it("accepte les quatre fonctions du registre et décode le jeton", () => {
    const t = analyse(operation(transfert(5n)));
    assert.ok(t.ok && t.appel.fonction === "transferFrom" && t.appel.jeton === 5n);
    const v = analyse(operation(statut(6n, STATUT.vole)));
    assert.ok(v.ok && v.appel.fonction === "modifierStatut" && v.appel.statutVise === STATUT.vole);
    const e = analyse(operation(emission()));
    assert.ok(e.ok && e.appel.fonction === "emettre");
    const d = analyse(operation(encodeFunctionData({ abi: parseAbi(["function detruire(uint256)"]), args: [9n] })));
    assert.ok(d.ok && d.appel.fonction === "detruire" && d.appel.jeton === 9n);
  });

  it("coût maximal = gaz total réservé × maxFeePerGas", () => {
    const r = analyse(operation(transfert(5n)));
    assert.ok(r.ok);
    assert.equal(r.appel.coutMax, (300_000n + 100_000n + 30_000n + 0n + 60_000n) * PRIX_DE_BASE * 3n);
  });

  it("P1 hors chaîne : cible, valeur, appel délégué, fonction, format du compte", () => {
    refuse(operation("0x", { callData: appelRegistre(transfert(1n), { cible: PAYMASTER }) }), /cible/);
    refuse(operation("0x", { callData: appelRegistre(transfert(1n), { valeur: 1n }) }), /valeur/);
    refuse(operation("0x", { callData: appelRegistre(transfert(1n), { operation: 1 }) }), /délégué/);
    const approve = encodeFunctionData({ abi: parseAbi(["function approve(address,uint256)"]), args: [PAYMASTER, 1n] });
    refuse(operation(approve), /non sponsorisée/);
    refuse(operation("0x", { callData: concat(["0x12345678", appelRegistre(transfert(1n)).slice(10) as `0x${string}`]) }), /executeUserOp/);
    // La variante « WithErrorString » est acceptée, comme sur la chaîne.
    assert.ok(analyse(operation("0x", { callData: appelRegistre(transfert(1n), { selecteur: "0x541d63c8" }) })).ok);
  });

  it("en-tête du paymaster : adresse, longueur, gaz de validation, postOp", () => {
    const entete = (pm: `0x${string}`, v: bigint, p: bigint) => concat([pm, toHex(v, { size: 16 }), toHex(p, { size: 16 })]);
    refuse(operation(transfert(1n), { paymasterAndData: entete(REGISTRE, 30_000n, 0n) }), /autre paymaster/);
    refuse(operation(transfert(1n), { paymasterAndData: concat([entete(PAYMASTER, 30_000n, 0n), "0x00"]) }), /52 octets/);
    refuse(operation(transfert(1n), { paymasterAndData: entete(PAYMASTER, P.paymaster + 1n, 0n) }), /paymaster au-delà/);
    refuse(operation(transfert(1n), { paymasterAndData: entete(PAYMASTER, 30_000n, 1n) }), /postOp/);
  });

  it("déploiement du compte : fabrique Safe v1.4.1 seulement, plafond de validation relevé", () => {
    assert.ok(analyse(operation(statut(1n, STATUT.vole), { initCode: initCodeSafe(), accountGasLimits: u128(900_000n, 60_000n) })).ok);
    refuse(operation(statut(1n, STATUT.vole), { initCode: concat([PAYMASTER, "0x1688f0b9"]) }), /fabrique/);
    refuse(operation(statut(1n, STATUT.vole), { accountGasLimits: u128(900_000n, 60_000n) }), /validation du compte/);
  });

  it("plafonds de gaz, de prix et de coût", () => {
    refuse(operation(transfert(1n), { accountGasLimits: u128(300_000n, P.appel + 1n) }), /exécution/);
    refuse(operation(transfert(1n), { preVerificationGas: P.preVerification + 1n }), /pré-vérification/);
    refuse(operation(transfert(1n), { gasFees: u128(0n, PRIX_DE_BASE * P.facteurPrix + 1n) }), /maxFeePerGas au-delà/);
    refuse(operation(transfert(1n), { gasFees: u128(PRIX_DE_BASE * 2n, PRIX_DE_BASE) }), /Priority/);
    const r = analyser(operation(transfert(1n)), PAYMASTER, REGISTRE, PRIX_DE_BASE, { ...P, coutOperation: 1n });
    assert.ok(!r.ok && /coût maximal/.test(r.erreur));
  });

  it("lecture de l'opération JSON : champs et tailles", () => {
    const op = operation(transfert(1n), { nonce: 7n });
    assert.deepEqual(lireOperation(json(op)), { ...op, sender: getAddress(op.sender) });
    assert.equal(lireOperation({ ...json(op), sender: "0x1234" }), null);
    assert.equal(lireOperation({ ...json(op), gasFees: "0x00" }), null);
    assert.equal(lireOperation({ ...json(op), callData: "abc" }), null);
    assert.equal(lireOperation({ ...json(op), nonce: undefined }), null);
    assert.equal(lireOperation(null), null);
  });
});
