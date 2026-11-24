// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {IEntryPoint, IEntryPointStake, PackedUserOperation} from "@openzeppelin/contracts/interfaces/IERC4337.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Paymaster} from "@openzeppelin/contracts/account/paymaster/Paymaster.sol";
import {BaseRegistre} from "./utils/BaseRegistre.sol";
import {ISafe4337Module} from "./utils/CompteSafePasskey.sol";
import {PaymasterRegistre} from "../src/PaymasterRegistre.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {RegistreJetons} from "../src/RegistreJetons.sol";

/// @notice Règles du paymaster, sans réseau : l'adresse du point d'entrée est simulée.
contract PaymasterRegistreTest is BaseRegistre {
    PaymasterRegistre internal paymaster;
    IEntryPoint internal entryPoint = IEntryPoint(makeAddr("entryPoint"));
    address internal editeur = makeAddr("editeur");
    uint256 internal cleSponsor;
    address internal sponsor;
    address internal compte = makeAddr("compte");

    function setUp() public override {
        super.setUp();
        (sponsor, cleSponsor) = makeAddrAndKey("sponsor");
        paymaster = new PaymasterRegistre(entryPoint, address(registre), sponsor, editeur);
    }

    function _op(address cible, bytes memory donnees, uint8 operation)
        internal
        view
        returns (PackedUserOperation memory op)
    {
        op.sender = compte;
        op.callData = abi.encodeCall(ISafe4337Module.executeUserOp, (cible, 0, donnees, operation));
        op.accountGasLimits = bytes32((uint256(500_000) << 128) | 100_000);
        op.preVerificationGas = 50_000;
        op.gasFees = bytes32(uint256(1 gwei));
        op.paymasterAndData = abi.encodePacked(address(paymaster), uint128(60_000), uint128(0));
    }

    function _signerSponsor(PackedUserOperation memory op, uint256 cle, uint48 validUntil) internal view {
        bytes32 condensat = paymaster.condensatASigner(op, 0, validUntil);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(cle, condensat);
        op.paymasterAndData = abi.encodePacked(op.paymasterAndData, uint48(0), validUntil, r, s, v);
    }

    function _valider(PackedUserOperation memory op) internal returns (uint256 validationData) {
        vm.prank(address(entryPoint));
        (, validationData) = paymaster.validatePaymasterUserOp(op, bytes32(0), 0);
    }

    function _statut(RegistreJetons.Statut s) internal pure returns (bytes memory) {
        return abi.encodeCall(RegistreJetons.modifierStatut, (1, s));
    }

    function test_sponsoriseLesFonctionsDuRegistre() public {
        bytes[4] memory appels = [
            abi.encodeCall(RegistreJetons.emettre, (alice, bytes32(uint256(1)), CID)),
            abi.encodeCall(IERC721.transferFrom, (alice, bob, 1)),
            _statut(RegistreJetons.Statut.Vole),
            abi.encodeCall(RegistreJetons.detruire, (1))
        ];
        for (uint256 i; i < appels.length; i++) {
            PackedUserOperation memory op = _op(address(registre), appels[i], 0);
            _signerSponsor(op, cleSponsor, 0);
            assertEq(_valider(op), 0, "operation sponsorisee");
        }
    }

    function test_validUntilTransmis() public {
        PackedUserOperation memory op = _op(address(registre), _statut(RegistreJetons.Statut.Vole), 0);
        _signerSponsor(op, cleSponsor, 1_000);
        // validationData = validAfter (48 bits) ‖ validUntil (48 bits) ‖ échec (160 bits).
        assertEq(_valider(op), uint256(1_000) << 160);
    }

    function test_refuseUneSignatureEtrangere() public {
        (, uint256 autreCle) = makeAddrAndKey("intrus");
        PackedUserOperation memory op = _op(address(registre), _statut(RegistreJetons.Statut.Vole), 0);
        _signerSponsor(op, autreCle, 0);
        assertEq(_valider(op), 1, "SIG_VALIDATION_FAILED");
    }

    function test_refuseUneOperationModifieeApresSignature() public {
        PackedUserOperation memory op = _op(address(registre), _statut(RegistreJetons.Statut.Vole), 0);
        _signerSponsor(op, cleSponsor, 0);
        op.preVerificationGas += 1;
        assertEq(_valider(op), 1);
    }

    function test_refuseSansSignature() public {
        PackedUserOperation memory op = _op(address(registre), _statut(RegistreJetons.Statut.Vole), 0);
        assertEq(_valider(op), 1);
    }

    function test_refuseUneAutreCible() public {
        PackedUserOperation memory op = _op(makeAddr("autre"), _statut(RegistreJetons.Statut.Vole), 0);
        _signerSponsor(op, cleSponsor, 0);
        vm.expectRevert(PaymasterRegistre.AppelNonSponsorise.selector);
        _valider(op);
    }

    function test_refuseUnAppelDelegue() public {
        PackedUserOperation memory op = _op(address(registre), _statut(RegistreJetons.Statut.Vole), 1);
        _signerSponsor(op, cleSponsor, 0);
        vm.expectRevert(PaymasterRegistre.AppelNonSponsorise.selector);
        _valider(op);
    }

    function test_refuseUneFonctionNonSponsorisee() public {
        bytes[3] memory appels = [
            abi.encodeCall(RegistreJetons.autoriserRevendeur, (alice, CLE_REVENDEUR)),
            abi.encodeWithSignature("approve(address,uint256)", alice, 1),
            abi.encodeWithSignature("setApprovalForAll(address,bool)", alice, true)
        ];
        for (uint256 i; i < appels.length; i++) {
            assertFalse(paymaster.appelAutorise(_op(address(registre), appels[i], 0).callData));
        }
    }

    function test_refuseUneValeur() public view {
        bytes memory callData = abi.encodeCall(
            ISafe4337Module.executeUserOp, (address(registre), 1, _statut(RegistreJetons.Statut.Vole), 0)
        );
        assertFalse(paymaster.appelAutorise(callData));
    }

    function test_refuseUnAutreFormatDeCompte() public view {
        bytes memory callData = abi.encodeWithSignature(
            "execute(address,uint256,bytes)", address(registre), 0, _statut(RegistreJetons.Statut.Vole)
        );
        assertFalse(paymaster.appelAutorise(callData));
        assertFalse(paymaster.appelAutorise(hex"7bb374"));
    }

    function test_seulLePointDEntreeValide() public {
        PackedUserOperation memory op = _op(address(registre), _statut(RegistreJetons.Statut.Vole), 0);
        vm.expectRevert(abi.encodeWithSelector(Paymaster.PaymasterUnauthorized.selector, address(this)));
        paymaster.validatePaymasterUserOp(op, bytes32(0), 0);
    }

    function test_seulLEditeurRetire() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        vm.prank(alice);
        paymaster.retirer(payable(alice), 1);
    }

    function test_pointDEntreeImmuable() public view {
        assertEq(address(paymaster.entryPoint()), address(entryPoint));
        assertEq(address(paymaster.ENTRY_POINT()), address(entryPoint));
    }

    /// @dev Mise en jeu (ERC-7562) : réservée à l'éditeur, transmise telle quelle au point d'entrée.
    function test_miseEnJeuReserveeALEditeur() public {
        vm.deal(alice, 1 ether);
        vm.startPrank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        paymaster.ajouterMise{value: 1 ether}(1 days);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        paymaster.debloquerMise();
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        paymaster.retirerMise(payable(alice));
        vm.stopPrank();

        vm.etch(address(entryPoint), hex"00");
        bytes[3] memory appels = [
            abi.encodeCall(IEntryPointStake.addStake, (1 days)),
            abi.encodeCall(IEntryPointStake.unlockStake, ()),
            abi.encodeCall(IEntryPointStake.withdrawStake, (payable(editeur)))
        ];
        for (uint256 i = 0; i < appels.length; i++) {
            vm.mockCall(address(entryPoint), appels[i], "");
        }
        vm.deal(editeur, 1 ether);
        vm.startPrank(editeur);
        vm.expectCall(address(entryPoint), 1 ether, appels[0]);
        paymaster.ajouterMise{value: 1 ether}(1 days);
        vm.expectCall(address(entryPoint), appels[1]);
        paymaster.debloquerMise();
        vm.expectCall(address(entryPoint), appels[2]);
        paymaster.retirerMise(payable(editeur));
        vm.stopPrank();
    }

    function test_refuseLesAdressesNulles() public {
        vm.expectRevert(PaymasterRegistre.AdresseNulle.selector);
        new PaymasterRegistre(IEntryPoint(address(0)), address(registre), sponsor, editeur);
        vm.expectRevert(PaymasterRegistre.AdresseNulle.selector);
        new PaymasterRegistre(entryPoint, address(0), sponsor, editeur);
        vm.expectRevert(PaymasterRegistre.AdresseNulle.selector);
        new PaymasterRegistre(entryPoint, address(registre), address(0), editeur);
    }
}
