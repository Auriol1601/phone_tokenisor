/** `userOpHash` du journal : identique au calcul indépendant de viem (point d'entrée v0.7). */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hexToBigInt, slice } from "viem";
import { getUserOperationHash } from "viem/account-abstraction";
import { generatePrivateKey } from "viem/accounts";
import { Quotas } from "../src/quotas.ts";
import { hashOperation, PLAFONDS_PAR_DEFAUT, POINT_ENTREE_V07 } from "../src/regles.ts";
import { sponsoriser } from "../src/sponsoring.ts";
import { ChaineSimulee, initCodeSafe, json, operation, PAYMASTER, REGISTRE, signataireLogiciel, statut, transfert, u128 } from "./outils.ts";

const T0 = Date.UTC(2026, 10, 25, 12);

describe("userOpHash du journal", () => {
  for (const [nom, op, chaine] of [
    ["cession, compte déployé", operation(transfert(5n)), new ChaineSimulee()],
    [
      "déclaration de vol avec déploiement",
      operation(statut(1n, 1), { initCode: initCodeSafe(), accountGasLimits: u128(900_000n, 60_000n) }),
      (() => {
        const c = new ChaineSimulee();
        c.deployes.clear();
        return c;
      })(),
    ],
  ] as const) {
    it(`${nom} : égal à getUserOperationHash (viem, v0.7)`, async () => {
      const r = await sponsoriser(
        { operation: json(op) },
        {
          paymaster: PAYMASTER,
          registre: REGISTRE,
          chaine,
          signataire: signataireLogiciel(generatePrivateKey()),
          quotas: new Quotas(),
          plafonds: PLAFONDS_PAR_DEFAUT,
          validite: 600,
          maintenant: () => T0,
        },
      );
      assert.ok(r.ok, r.ok ? "" : r.erreur);
      const pad = r.reponse.paymasterAndData;
      const avecFabrique = op.initCode !== "0x";
      const attendu = getUserOperationHash({
        chainId: 421614,
        entryPointAddress: POINT_ENTREE_V07,
        entryPointVersion: "0.7",
        userOperation: {
          sender: op.sender,
          nonce: op.nonce,
          ...(avecFabrique ? { factory: slice(op.initCode, 0, 20), factoryData: slice(op.initCode, 20) } : {}),
          callData: op.callData,
          verificationGasLimit: hexToBigInt(slice(op.accountGasLimits, 0, 16)),
          callGasLimit: hexToBigInt(slice(op.accountGasLimits, 16, 32)),
          preVerificationGas: op.preVerificationGas,
          maxPriorityFeePerGas: hexToBigInt(slice(op.gasFees, 0, 16)),
          maxFeePerGas: hexToBigInt(slice(op.gasFees, 16, 32)),
          paymaster: slice(pad, 0, 20),
          paymasterVerificationGasLimit: hexToBigInt(slice(pad, 20, 36)),
          paymasterPostOpGasLimit: hexToBigInt(slice(pad, 36, 52)),
          paymasterData: slice(pad, 52),
          signature: "0x",
        },
      });
      assert.equal(r.journal.userOpHash, attendu);
      assert.equal(hashOperation(op, pad, POINT_ENTREE_V07, 421614), attendu);
    });
  }
});
