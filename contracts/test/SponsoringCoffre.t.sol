// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {IEntryPoint, PackedUserOperation} from "@openzeppelin/contracts/interfaces/IERC4337.sol";
import {PaymasterRegistre} from "../src/PaymasterRegistre.sol";

/// @notice La signature produite par le coffre de la clé de sponsoring (décision 0021) est
///         acceptée par `PaymasterRegistre`.
/// @dev Vecteur `deployments/sponsoring-coffre-421614.json`, produit par
///      `services/sponsoring/src/vecteur.ts` : la clé secp256k1 a été générée dans SoftHSM2
///      (PKCS#11) et n'en est jamais sortie. Le paymaster est installé à l'adresse du vecteur
///      (celle d'Arbitrum Sepolia), avec les mêmes immuables, et la chaîne est fixée à
///      421614 : le domaine EIP-712 est donc celui du paymaster réel. Sans réseau.
contract SponsoringCoffreTest is Test {
    uint256 internal constant N_SECP256K1 = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;

    PaymasterRegistre internal paymaster;
    IEntryPoint internal entryPoint;
    PackedUserOperation internal op;
    bytes32 internal condensat;
    uint48 internal validUntil;
    address internal signataire;

    function setUp() public {
        string memory v = vm.readFile("deployments/sponsoring-coffre-421614.json");
        vm.chainId(vm.parseJsonUint(v, ".chainId"));
        entryPoint = IEntryPoint(vm.parseJsonAddress(v, ".entryPoint"));
        signataire = vm.parseJsonAddress(v, ".signataire");
        address adresse = vm.parseJsonAddress(v, ".paymaster");
        deployCodeTo(
            "PaymasterRegistre.sol:PaymasterRegistre",
            abi.encode(entryPoint, vm.parseJsonAddress(v, ".registre"), signataire, makeAddr("safe")),
            adresse
        );
        paymaster = PaymasterRegistre(adresse);

        op.sender = vm.parseJsonAddress(v, ".sender");
        op.nonce = vm.parseJsonUint(v, ".nonce");
        op.callData = vm.parseJsonBytes(v, ".callData");
        op.accountGasLimits = vm.parseJsonBytes32(v, ".accountGasLimits");
        op.preVerificationGas = vm.parseJsonUint(v, ".preVerificationGas");
        op.gasFees = vm.parseJsonBytes32(v, ".gasFees");
        op.paymasterAndData = vm.parseJsonBytes(v, ".paymasterAndData");
        condensat = vm.parseJsonBytes32(v, ".condensat");
        validUntil = uint48(vm.parseJsonUint(v, ".validUntil"));
    }

    function _valider(PackedUserOperation memory o) internal returns (uint256 validationData) {
        vm.prank(address(entryPoint));
        (, validationData) = paymaster.validatePaymasterUserOp(o, bytes32(0), 1e15);
    }

    function _signatureValide(uint256 validationData) internal pure returns (bool) {
        return uint160(validationData) == 0;
    }

    function test_CondensatDuServiceEgalAuCondensatDuPaymaster() public view {
        assertEq(paymaster.condensatASigner(op, 0, validUntil), condensat);
        assertEq(paymaster.SIGNATAIRE(), signataire);
    }

    function test_SignatureDuCoffreAcceptee() public {
        uint256 v = _valider(op);
        assertTrue(_signatureValide(v), "signature du coffre acceptee");
        assertEq(uint48(v >> 160), validUntil, "validUntil transmis");
        assertEq(uint48(v >> 208), 0, "validAfter transmis");
    }

    function test_OperationModifieeApresSignatureRefusee() public {
        PackedUserOperation memory o = op;
        o.nonce += 1;
        assertFalse(_signatureValide(_valider(o)));
    }

    /// @dev Pourquoi le service normalise `s` : la même signature, sous sa forme « haute »
    ///      (s' = n − s, v inversé), est mathématiquement valide mais refusée par OpenZeppelin.
    function test_SignatureEnSHautRefusee() public {
        PackedUserOperation memory o = op;
        bytes memory pad = o.paymasterAndData;
        uint256 debut = pad.length - 65;
        bytes32 s;
        assembly {
            s := mload(add(add(pad, 32), add(debut, 32)))
        }
        bytes32 sHaut = bytes32(N_SECP256K1 - uint256(s));
        for (uint256 i; i < 32; ++i) {
            pad[debut + 32 + i] = sHaut[i];
        }
        pad[pad.length - 1] = pad[pad.length - 1] == bytes1(0x1b) ? bytes1(0x1c) : bytes1(0x1b);
        o.paymasterAndData = pad;
        assertGt(uint256(sHaut), N_SECP256K1 / 2);
        assertFalse(_signatureValide(_valider(o)));
    }
}
