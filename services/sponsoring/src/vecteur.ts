/**
 * Vecteur de signature du coffre pour la suite Foundry (`SponsoringCoffre.t.sol`) : une
 * opération fictive, son condensat EIP-712 et le `paymasterAndData` signé par le coffre.
 * Le test Solidity vérifie que `PaymasterRegistre` accepte cette signature.
 *
 *   node src/vecteur.ts <paymaster> <registre> <point d’entrée>   > contracts/deployments/sponsoring-coffre-421614.json
 *
 * Le coffre est celui de la configuration (coffre.ts). Aucune donnée personnelle : compte et
 * jeton fictifs.
 */
import { type Address, concat, encodeAbiParameters, encodeFunctionData, getAddress, parseAbiParameters, toHex } from "viem";
import { arbitrumSepolia } from "viem/chains";
import { ouvrirCoffre } from "./coffre.ts";
import { ABI_REGISTRE_SPONSORISE, condensat, type OperationPackee, STATUT } from "./regles.ts";

const [paymaster, registre, entryPoint] = process.argv.slice(2).map((a) => getAddress(a)) as [Address, Address, Address];
if (!paymaster || !registre || !entryPoint) {
  console.error("usage : vecteur.ts <paymaster> <registre> <point d'entrée>");
  process.exit(1);
}

const declarationDeVol = encodeFunctionData({ abi: ABI_REGISTRE_SPONSORISE, functionName: "modifierStatut", args: [7n, STATUT.vole] });
const u128 = (haut: bigint, bas: bigint) => concat([toHex(haut, { size: 16 }), toHex(bas, { size: 16 })]);
const op: OperationPackee = {
  sender: "0x00000000000000000000000000000000c0ffee01",
  nonce: 3n,
  initCode: "0x",
  callData: concat([
    "0x7bb37428",
    encodeAbiParameters(parseAbiParameters("address, uint256, bytes, uint8"), [registre, 0n, declarationDeVol, 0]),
  ]),
  accountGasLimits: u128(300_000n, 60_000n),
  preVerificationGas: 60_000n,
  gasFees: u128(0n, 300_000_000n),
  paymasterAndData: concat([paymaster, toHex(30_000n, { size: 16 }), toHex(0n, { size: 16 })]),
  signature: "0x",
};
const validAfter = 0;
const validUntil = 4_102_444_800; // 2100-01-01 : vecteur durable

const coffre = await ouvrirCoffre();
try {
  const aSigner = condensat(op, paymaster, arbitrumSepolia.id, validAfter, validUntil);
  const signature = await coffre.signataire.signer(aSigner);
  console.log(
    JSON.stringify(
      {
        description: "Signature du coffre (décision 0021), vérifiée par contracts/test/SponsoringCoffre.t.sol",
        coffre: coffre.signataire.description,
        chainId: arbitrumSepolia.id,
        paymaster,
        registre,
        entryPoint,
        signataire: coffre.signataire.adresse,
        sender: op.sender,
        nonce: op.nonce.toString(),
        callData: op.callData,
        accountGasLimits: op.accountGasLimits,
        preVerificationGas: op.preVerificationGas.toString(),
        gasFees: op.gasFees,
        validAfter,
        validUntil,
        condensat: aSigner,
        paymasterAndData: concat([op.paymasterAndData, toHex(validAfter, { size: 6 }), toHex(validUntil, { size: 6 }), signature]),
      },
      null,
      2,
    ),
  );
} finally {
  coffre.fermer();
}
