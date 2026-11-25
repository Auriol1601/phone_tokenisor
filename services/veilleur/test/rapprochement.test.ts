/** Rapprochement de la dépense du paymaster avec le journal du sponsoring (0021 § 5). */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Hex } from "viem";
import { analyser, nouvelleVeille } from "../src/regles.ts";
import { cleLigne, type LigneJournal, rapprocher } from "../src/rapprochement.ts";
import { ev, lecture, REF, T0 } from "./outils.ts";

const COMPTE = "0x85AAC4c22E18E461157d11Db7c1Ecf77A2006684";
const H1: Hex = `0x${"11".repeat(32)}`;
const H2: Hex = `0x${"22".repeat(32)}`;
const ligne = (o: Partial<LigneJournal> = {}): LigneJournal => ({
  horodatage: new Date((T0 - 30) * 1000).toISOString(),
  decision: "signee",
  code: 200,
  compte: COMPTE,
  coutMaxWei: "29400000000000",
  validUntil: T0 + 570,
  ...o,
});
const depense = (o = {}) => ({ userOpHash: H1, compte: COMPTE as `0x${string}`, paymaster: REF.paymaster, coutReel: 4_430_000_000_000n, horodatage: T0, ...o });
const operation = (hash: Hex, o = {}) =>
  ev("UserOperationEvent", { userOpHash: hash, sender: COMPTE, paymaster: REF.paymaster, nonce: 0n, success: true, actualGasCost: 4_430_000_000_000n, actualGasUsed: 200_000n }, { contrat: REF.entryPoint, horodatage: T0, ...o });

describe("rapprochement", () => {
  it("par userOpHash", () => {
    const r = rapprocher(depense(), [ligne({ userOpHash: H2 }), ligne({ userOpHash: H1 })], new Set());
    assert.ok(r.ligne && r.mode === "userOpHash" && r.ligne.userOpHash === H1);
  });

  it("une ligne munie d'un autre userOpHash ne sert pas de fenêtre", () => {
    assert.equal(rapprocher(depense(), [ligne({ userOpHash: H2 })], new Set()).ligne, null);
  });

  it("par fenêtre pour une ligne ancienne : même compte, signature valide, coût réel ≤ coût maximal, ligne non utilisée", () => {
    const l = ligne();
    assert.equal((rapprocher(depense(), [l], new Set()) as { mode: string }).mode, "fenetre");
    assert.equal(rapprocher(depense(), [l], new Set([cleLigne(l)])).ligne, null, "déjà utilisée");
    assert.equal(rapprocher(depense({ compte: REF.multisig }), [l], new Set()).ligne, null, "autre compte");
    assert.equal(rapprocher(depense({ horodatage: T0 + 900 }), [l], new Set()).ligne, null, "signature expirée");
    assert.equal(rapprocher(depense({ horodatage: T0 - 600 }), [l], new Set()).ligne, null, "ligne postérieure à la dépense");
    assert.equal(rapprocher(depense({ coutReel: 10n ** 15n }), [l], new Set()).ligne, null, "coût réel au-delà du coût signé");
    assert.equal(rapprocher(depense(), [ligne({ decision: "refusee" })], new Set()).ligne, null, "refus");
  });

  it("deux dépenses pour une seule ligne : la seconde est critique (clé utilisée hors du service)", () => {
    const v = nouvelleVeille(T0 - 3600);
    const cs = analyser(lecture({ evenements: [operation(H1), operation(H2)], journal: { lignes: [ligne()], illisibles: 0 } }), v);
    assert.deepEqual(cs.map((c) => c.niveau), ["info", "critique"]);
    assert.match(cs[1]!.objet, /SANS SIGNATURE AU JOURNAL/);
    assert.match(cs[1]!.reflexe!, /0021 § 7/);
    assert.equal(v.depenses.length, 1);
  });

  it("dépense de l'ancien paymaster sans ligne : critique aussi", () => {
    const cs = analyser(lecture({ evenements: [operation(H1, { args: { userOpHash: H1, sender: COMPTE, paymaster: REF.paymasterPrecedent, nonce: 0n, success: true, actualGasCost: 1n, actualGasUsed: 1n } })] }), nouvelleVeille(T0 - 3600));
    assert.equal(cs[0]!.niveau, "critique");
    assert.match(cs[0]!.objet, /paymaster précédent/);
  });

  it("instance publique (sans journal) : dépense consignée en info, sans rapprochement", () => {
    const cs = analyser(lecture({ evenements: [operation(H1)], journal: null }), nouvelleVeille(T0 - 3600));
    assert.deepEqual(cs.map((c) => c.niveau), ["info"]);
    assert.match(cs[0]!.objet, /non rapprochée/);
  });
});
