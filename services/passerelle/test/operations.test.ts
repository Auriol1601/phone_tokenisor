import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { encodeErrorResult, parseAbi } from "viem";
import { getUserOperationHash } from "viem/account-abstraction";
import { hashOperation } from "../../sponsoring/src/regles.ts";
import { estimerPreVerification, donneesLot, gazDonnees, preVerificationRequise } from "../src/gaz.ts";
import { analyserOperation, deplier, ERREURS, lireOperationRpc, motifEchec, PLAFONDS_PAR_DEFAUT, versRpc } from "../src/operations.ts";
import { COMPTE, operationType, PAYMASTER, POINT_ENTREE } from "./outils.ts";

const ctx = (prixDeBase = 20_000_000n) => ({ paymaster: PAYMASTER, prixDeBase, plafonds: PLAFONDS_PAR_DEFAUT });

describe("format JSON-RPC v0.7", () => {
  it("aller et retour : « packed » → déplié → « packed », à l'identique", () => {
    for (const op of [operationType(), operationType({ paymaster: null }), { ...operationType(), initCode: `0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67${"12".repeat(100)}` as const }]) {
      assert.deepEqual(lireOperationRpc(versRpc(op)), op);
    }
  });

  it("le userOpHash est celui de viem (getUserOperationHash, v0.7)", () => {
    const op = operationType();
    const d = deplier(op);
    const attendu = getUserOperationHash({
      chainId: 421614,
      entryPointAddress: POINT_ENTREE,
      entryPointVersion: "0.7",
      userOperation: {
        sender: d.sender,
        nonce: d.nonce,
        callData: d.callData,
        callGasLimit: d.callGasLimit,
        verificationGasLimit: d.verificationGasLimit,
        preVerificationGas: d.preVerificationGas,
        maxFeePerGas: d.maxFeePerGas,
        maxPriorityFeePerGas: d.maxPriorityFeePerGas,
        paymaster: d.paymaster,
        paymasterVerificationGasLimit: d.paymasterVerificationGasLimit,
        paymasterPostOpGasLimit: d.paymasterPostOpGasLimit,
        paymasterData: d.paymasterData,
        signature: d.signature,
      },
    });
    assert.equal(hashOperation(op, op.paymasterAndData, POINT_ENTREE, 421614), attendu);
  });

  it("refuse les opérations mal formées", () => {
    const rpc = versRpc(operationType());
    assert.equal(lireOperationRpc({ ...rpc, sender: "0x1234" }), null);
    assert.equal(lireOperationRpc({ ...rpc, nonce: "0x01" }), null, "quantité avec zéro de tête");
    assert.equal(lireOperationRpc({ ...rpc, callGasLimit: `0x1${"0".repeat(32)}` }), null, "au-delà de 128 bits");
    assert.equal(lireOperationRpc({ ...rpc, paymasterPostOpGasLimit: undefined }), null, "paymaster sans ses limites");
    const { signature: _s, ...sansSignature } = rpc;
    assert.equal(lireOperationRpc(sansSignature), null);
    assert.equal(lireOperationRpc([rpc]), null);
  });
});

describe("règles de la passerelle", () => {
  it("accepte notre paymaster, ou aucun (le compte paie)", () => {
    const a = analyserOperation(operationType(), ctx());
    assert.ok(a.ok && a.mode === "sponsorisee");
    const b = analyserOperation(operationType({ paymaster: null }), ctx());
    assert.ok(b.ok && b.mode === "compte");
  });

  it("refuse un autre paymaster", () => {
    const r = analyserOperation(operationType({ paymaster: COMPTE }), ctx());
    assert.ok(!r.ok && r.code === ERREURS.paymasterRefuse);
  });

  it("refuse un prix sous le prix de base, ou démesuré", () => {
    const bas = analyserOperation(operationType({ prixMax: 19_999_999n }), ctx());
    assert.ok(!bas.ok && /prix de base/.test(bas.message));
    const haut = analyserOperation(operationType({ prixMax: 200_000_001n }), ctx());
    assert.ok(!haut.ok && /10 fois/.test(haut.message));
  });

  it("refuse les limites de gaz au-delà des plafonds", () => {
    const r = analyserOperation(operationType({ preVerification: 300_001n }), ctx());
    assert.ok(!r.ok && /preVerificationGas/.test(r.message));
  });
});

describe("preVerificationGas", () => {
  it("gaz des données : 4 par octet nul, 16 sinon", () => {
    assert.equal(gazDonnees("0x00ff0001"), 4n + 16n + 4n + 16n);
  });

  it("l'estimation du client, faite avant les signatures, couvre toujours l'exigence de la passerelle", async () => {
    const finale = operationType();
    const avantSignature = { ...finale, paymasterAndData: finale.paymasterAndData.slice(0, 2 + 52 * 2) as `0x${string}`, signature: "0x" as const };
    const estimee = await estimerPreVerification(avantSignature, {
      pointEntree: POINT_ENTREE,
      beneficiaire: COMPTE,
      longueurSignature: 400,
      longueurPaymasterAndData: 129,
      gazL1: async () => 1_000n,
    });
    const exigee = preVerificationRequise(donneesLot({ ...finale, preVerificationGas: estimee }, COMPTE), 1_000n);
    assert.ok(estimee >= exigee, `${estimee} ≥ ${exigee}`);
    assert.ok(estimee - exigee < 30_000n, "sans excès démesuré");
  });
});

describe("motif d'un refus du point d'entrée", () => {
  const abi = parseAbi(["error FailedOp(uint256 opIndex, string reason)", "error FailedOpWithRevert(uint256 opIndex, string reason, bytes inner)"]);
  it("AA3x : le paymaster ; sinon le compte", () => {
    const pm = motifEchec(encodeErrorResult({ abi, errorName: "FailedOp", args: [0n, "AA34 signature error"] }), "");
    assert.deepEqual(pm, { code: ERREURS.paymaster, message: "refusée par le point d'entrée : AA34 signature error" });
    const compte = motifEchec(encodeErrorResult({ abi, errorName: "FailedOpWithRevert", args: [0n, "AA23 reverted", "0x"] }), "");
    assert.equal(compte.code, ERREURS.compte);
    assert.match(compte.message, /AA23/);
  });
});
