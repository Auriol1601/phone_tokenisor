import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { encodeFunctionData, parseAbi, zeroAddress, type Address, type Hex } from "viem";
import { analyserRelais, FABRIQUE_SAFE_141, FABRIQUE_SIGNATAIRES_021, MODULES_RECUPERATION_PAR_DEFAUT, SINGLETON_SAFE_L2_141 } from "../src/relais.ts";

const MODULE = MODULES_RECUPERATION_PAR_DEFAUT[2]!;
const COMPTE: Address = "0x1111111111111111111111111111111111111111";
const REGISTRE: Address = "0x43bb930C544036027269B5Fb706b0088389D3524";
const ctx = { modules: MODULES_RECUPERATION_PAR_DEFAUT };

const abi = parseAbi([
  "function multiConfirmRecovery(address wallet, address[] newOwners, uint256 newThreshold, uint256 nonce, (address signer, bytes signature)[] signatures, bool execute)",
  "function finalizeRecovery(address wallet)",
  "function executeRecovery(address wallet, address[] newOwners, uint256 newThreshold)",
  "function cancelRecovery()",
  "function addGuardianWithThreshold(address guardian, uint256 threshold)",
  "function execTransaction(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, bytes signatures)",
  "function setup(address[] owners, uint256 threshold, address to, bytes data, address fallbackHandler, address paymentToken, uint256 payment, address paymentReceiver)",
  "function createProxyWithNonce(address singleton, bytes initializer, uint256 saltNonce)",
  "function createSigner(uint256 x, uint256 y, uint176 verifiers)",
  "function transferFrom(address de, address vers, uint256 idJeton)",
]);
const annuler = encodeFunctionData({ abi, functionName: "cancelRecovery" });
const tx = (to: Address, donnees: Hex, p: { valeur?: bigint; operation?: number; prix?: bigint } = {}) =>
  encodeFunctionData({
    abi,
    functionName: "execTransaction",
    args: [to, p.valeur ?? 0n, donnees, p.operation ?? 0, 0n, 0n, p.prix ?? 0n, zeroAddress, zeroAddress, "0x1234"],
  });
const setup = encodeFunctionData({ abi, functionName: "setup", args: [[COMPTE], 1n, zeroAddress, "0x", zeroAddress, zeroAddress, 0n, zeroAddress] });

describe("liste fermée des transactions relayées", () => {
  it("module : confirmations des gardiens et finalisation, au titre du compte récupéré", () => {
    const confirmer = encodeFunctionData({ abi, functionName: "multiConfirmRecovery", args: [COMPTE, [REGISTRE], 1n, 0n, [], true] });
    assert.deepEqual(analyserRelais(MODULE, confirmer, ctx), { ok: true, fonction: "multiConfirmRecovery", compte: COMPTE });
    const finaliser = encodeFunctionData({ abi, functionName: "finalizeRecovery", args: [COMPTE] });
    assert.deepEqual(analyserRelais(MODULE, finaliser, ctx), { ok: true, fonction: "finalizeRecovery", compte: COMPTE });
  });

  it("compte Safe : annulation ou gestion des gardiens par le module, sans valeur ni remboursement", () => {
    assert.deepEqual(analyserRelais(COMPTE, tx(MODULE, annuler), ctx), { ok: true, fonction: "execTransaction→cancelRecovery", compte: COMPTE });
    const ajout = encodeFunctionData({ abi, functionName: "addGuardianWithThreshold", args: [REGISTRE, 2n] });
    assert.ok(analyserRelais(COMPTE, tx(MODULE, ajout), ctx).ok);
  });

  it("fabriques : compte SafeL2 initialisé par setup(), signataire WebAuthn ; compte lu en simulation", () => {
    const creer = encodeFunctionData({ abi, functionName: "createProxyWithNonce", args: [SINGLETON_SAFE_L2_141, setup, 0n] });
    assert.deepEqual(analyserRelais(FABRIQUE_SAFE_141, creer, ctx), { ok: true, fonction: "createProxyWithNonce", compte: "retour" });
    const signataire = encodeFunctionData({ abi, functionName: "createSigner", args: [1n, 2n, 3n] });
    assert.deepEqual(analyserRelais(FABRIQUE_SIGNATAIRES_021, signataire, ctx), { ok: true, fonction: "createSigner", compte: "retour" });
  });

  const refusee = (vers: Address, donnees: Hex, motif: RegExp) => {
    const r = analyserRelais(vers, donnees, ctx);
    assert.ok(!r.ok, `refus attendu : ${motif}`);
    assert.match(r.erreur, motif);
  };

  it("refuse tout appel au registre ou à un contrat inconnu", () => {
    refusee(REGISTRE, encodeFunctionData({ abi, functionName: "transferFrom", args: [COMPTE, REGISTRE, 1n] }), /récupération/);
  });

  it("refuse les fonctions du module hors liste (executeRecovery, appelée par un gardien lui-même)", () => {
    refusee(MODULE, encodeFunctionData({ abi, functionName: "executeRecovery", args: [COMPTE, [REGISTRE], 1n] }), /fonction inconnue/);
  });

  it("refuse une transaction Safe avec valeur, appel délégué, remboursement, autre cible ou autre appel", () => {
    refusee(COMPTE, tx(MODULE, annuler, { valeur: 1n }), /ETH/);
    refusee(COMPTE, tx(MODULE, annuler, { operation: 1 }), /délégué/);
    refusee(COMPTE, tx(MODULE, annuler, { prix: 1n }), /remboursement/);
    refusee(COMPTE, tx(REGISTRE, annuler), /module de récupération/);
    refusee(COMPTE, tx(MODULE, encodeFunctionData({ abi, functionName: "finalizeRecovery", args: [COMPTE] })), /non prévu/);
  });

  it("refuse une fabrique Safe avec un autre singleton, ou sans setup()", () => {
    refusee(FABRIQUE_SAFE_141, encodeFunctionData({ abi, functionName: "createProxyWithNonce", args: [REGISTRE, setup, 0n] }), /singleton/);
    refusee(FABRIQUE_SAFE_141, encodeFunctionData({ abi, functionName: "createProxyWithNonce", args: [SINGLETON_SAFE_L2_141, "0x", 0n] }), /setup/);
  });
});
