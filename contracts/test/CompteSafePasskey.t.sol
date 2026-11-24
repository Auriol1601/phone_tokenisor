// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Vm} from "forge-std/Vm.sol";
import {IEntryPoint, PackedUserOperation} from "@openzeppelin/contracts/interfaces/IERC4337.sol";
import {BaseRegistre} from "./utils/BaseRegistre.sol";
import {
    CompteSafePasskey, ISafe, ISafeWebAuthnSharedSigner
} from "./utils/CompteSafePasskey.sol";
import {PaymasterRegistre} from "../src/PaymasterRegistre.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {RegistreJetons} from "../src/RegistreJetons.sol";

/// @notice Compte Safe protégé par passkey + paymaster, sur une copie d'Arbitrum Sepolia :
///         vrais contrats Safe et vrai point d'entrée v0.7, registre et paymaster déployés
///         dans la copie. Ignoré si ARBITRUM_SEPOLIA_RPC_URL n'est pas défini.
/// @dev Le précompilé P-256 n'existe pas dans l'EVM locale de Foundry : la vérification
///      passe ici par le vérificateur Solidity de secours (FCL). Sur la chaîne, le
///      précompilé est utilisé.
contract CompteSafePasskeyTest is BaseRegistre {
    using CompteSafePasskey for CompteSafePasskey.Passkey;
    using CompteSafePasskey for PackedUserOperation;

    IEntryPoint internal constant EP = CompteSafePasskey.ENTRY_POINT_V07;

    PaymasterRegistre internal paymaster;
    address internal editeur = makeAddr("editeur");
    address internal sponsor;
    uint256 internal cleSponsor;
    address payable internal bundler = payable(makeAddr("bundler"));

    CompteSafePasskey.Passkey internal passkeyA;
    CompteSafePasskey.Passkey internal passkeyB;
    address internal compteA;
    address internal compteB;
    uint256 internal idJeton;

    function setUp() public override {
        string memory rpc = vm.envOr("ARBITRUM_SEPOLIA_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);
        super.setUp();

        (sponsor, cleSponsor) = makeAddrAndKey("sponsor");
        paymaster = new PaymasterRegistre(EP, address(registre), sponsor, editeur);
        vm.deal(editeur, 1 ether);
        vm.prank(editeur);
        paymaster.deposer{value: 0.1 ether}();

        passkeyA = CompteSafePasskey.nouvellePasskey(1);
        passkeyB = CompteSafePasskey.nouvellePasskey(2);
        compteA = passkeyA.adresse(0);
        compteB = passkeyB.adresse(0);

        // Le revendeur émet vers l'adresse du compte, avant même son déploiement.
        idJeton = _emettre(compteA, 42);
    }

    // --- Construction des opérations ---

    function _op(CompteSafePasskey.Passkey memory p, address compte, bytes memory donnees)
        internal
        view
        returns (PackedUserOperation memory)
    {
        bytes memory codeInit = compte.code.length == 0 ? p.initCode(0) : bytes("");
        return CompteSafePasskey.operation(
            compte, codeInit, address(registre), donnees, 1_000_000, 150_000, 50_000, uint128(block.basefee * 2 + 1)
        );
    }

    function _sponsoriser(PackedUserOperation memory op, uint256 cle) internal view {
        op.paymasterAndData = CompteSafePasskey.entetePaymaster(address(paymaster), 60_000, 0);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(cle, paymaster.condensatASigner(op, 0, 0));
        op.paymasterAndData = abi.encodePacked(op.paymasterAndData, uint48(0), uint48(0), r, s, v);
    }

    function _soumettre(PackedUserOperation memory op) internal {
        PackedUserOperation[] memory ops = new PackedUserOperation[](1);
        ops[0] = op;
        vm.prank(bundler, bundler);
        EP.handleOps(ops, bundler);
    }

    function _declarer(RegistreJetons.Statut s) internal pure returns (bytes memory) {
        return abi.encodeCall(RegistreJetons.modifierStatut, (1, s));
    }

    // --- Tests ---

    function test_compteConfigureAvecLaPasskey() public {
        PackedUserOperation memory op = _op(passkeyA, compteA, _declarer(RegistreJetons.Statut.Vole));
        _sponsoriser(op, cleSponsor);
        op.signature = op.signer(passkeyA);
        _soumettre(op);

        address[] memory proprietaires = ISafe(compteA).getOwners();
        assertEq(proprietaires.length, 1);
        assertEq(proprietaires[0], CompteSafePasskey.WEBAUTHN_SHARED_SIGNER_021);
        assertEq(ISafe(compteA).getThreshold(), 1);
        assertTrue(ISafe(compteA).isModuleEnabled(CompteSafePasskey.SAFE_4337_MODULE_030));
        ISafeWebAuthnSharedSigner.Signer memory config = ISafeWebAuthnSharedSigner(
            CompteSafePasskey.WEBAUTHN_SHARED_SIGNER_021
        ).getConfiguration(compteA);
        assertEq(config.x, passkeyA.x);
        assertEq(config.y, passkeyA.y);
        assertEq(config.verifiers, CompteSafePasskey.verificateurs());
    }

    /// @notice Parcours sponsorisé : déploiement + déclaration de vol, retour actif, cession.
    ///         Le compte ne détient aucun ETH à aucun moment.
    function test_parcoursSponsorise() public {
        uint256 depotAvant = paymaster.solde();

        PackedUserOperation memory op = _op(passkeyA, compteA, _declarer(RegistreJetons.Statut.Vole));
        _sponsoriser(op, cleSponsor);
        op.signature = op.signer(passkeyA);
        vm.recordLogs();
        _soumettre(op);
        _verifierSucces();
        assertGt(compteA.code.length, 0, "compte deploye");
        assertEq(uint8(registre.jeton(idJeton).statut), uint8(RegistreJetons.Statut.Vole));

        op = _op(passkeyA, compteA, _declarer(RegistreJetons.Statut.Actif));
        _sponsoriser(op, cleSponsor);
        op.signature = op.signer(passkeyA);
        _soumettre(op);

        op = _op(passkeyA, compteA, abi.encodeCall(IERC721.transferFrom, (compteA, compteB, idJeton)));
        _sponsoriser(op, cleSponsor);
        op.signature = op.signer(passkeyA);
        _soumettre(op);

        assertEq(registre.ownerOf(idJeton), compteB);
        assertEq(compteA.balance, 0, "le compte n'a jamais eu d'ETH");
        assertEq(EP.balanceOf(compteA), 0);
        assertLt(paymaster.solde(), depotAvant, "le paymaster a paye");
        assertGt(bundler.balance, 0, "le bundler est rembourse");
    }

    /// @notice Mode de repli (décision 0004) : sans paymaster, le compte paie lui-même.
    function test_repliSansPaymaster() public {
        vm.deal(compteA, 0.01 ether);
        uint256 depotAvant = paymaster.solde();

        PackedUserOperation memory op = _op(passkeyA, compteA, _declarer(RegistreJetons.Statut.Vole));
        op.signature = op.signer(passkeyA);
        _soumettre(op);

        op = _op(passkeyA, compteA, abi.encodeCall(IERC721.transferFrom, (compteA, compteB, idJeton)));
        op.signature = op.signer(passkeyA);
        vm.expectRevert(); // un jeton volé ne se transfère pas : l'opération échoue, sans annuler le lot
        this.soumettreEtExigerSucces(op);

        op = _op(passkeyA, compteA, _declarer(RegistreJetons.Statut.Actif));
        op.signature = op.signer(passkeyA);
        _soumettre(op);
        op = _op(passkeyA, compteA, abi.encodeCall(IERC721.transferFrom, (compteA, compteB, idJeton)));
        op.signature = op.signer(passkeyA);
        _soumettre(op);

        assertEq(registre.ownerOf(idJeton), compteB);
        assertLt(compteA.balance + EP.balanceOf(compteA), 0.01 ether, "le compte a paye");
        assertEq(paymaster.solde(), depotAvant, "le paymaster n'a rien paye");
    }

    function soumettreEtExigerSucces(PackedUserOperation memory op) external {
        vm.recordLogs();
        _soumettre(op);
        _verifierSucces();
    }

    function test_refuseUneAutrePasskey() public {
        PackedUserOperation memory op = _op(passkeyA, compteA, _declarer(RegistreJetons.Statut.Vole));
        _sponsoriser(op, cleSponsor);
        op.signature = op.signer(passkeyB);
        vm.expectRevert(abi.encodeWithSelector(IEntryPoint.FailedOp.selector, 0, "AA24 signature error"));
        _soumettre(op);
    }

    function test_refuseUnSponsorEtranger() public {
        (, uint256 autreCle) = makeAddrAndKey("intrus");
        PackedUserOperation memory op = _op(passkeyA, compteA, _declarer(RegistreJetons.Statut.Vole));
        _sponsoriser(op, autreCle);
        op.signature = op.signer(passkeyA);
        vm.expectRevert(abi.encodeWithSelector(IEntryPoint.FailedOp.selector, 0, "AA34 signature error"));
        _soumettre(op);
    }

    function test_paymasterRefuseUneAutreCible() public {
        PackedUserOperation memory op = CompteSafePasskey.operation(
            compteA, passkeyA.initCode(0), bundler, "", 1_000_000, 150_000, 50_000, uint128(block.basefee * 2 + 1)
        );
        _sponsoriser(op, cleSponsor);
        op.signature = op.signer(passkeyA);
        vm.expectRevert(
            abi.encodeWithSelector(
                IEntryPoint.FailedOpWithRevert.selector,
                0,
                "AA33 reverted",
                abi.encodeWithSelector(PaymasterRegistre.AppelNonSponsorise.selector)
            )
        );
        _soumettre(op);
    }

    function test_seulLeDetenteurDeclare() public {
        // Le compte B (autre passkey) ne peut pas déclarer volé le jeton du compte A.
        PackedUserOperation memory op = _op(passkeyB, compteB, _declarer(RegistreJetons.Statut.Vole));
        _sponsoriser(op, cleSponsor);
        op.signature = op.signer(passkeyB);
        vm.recordLogs();
        _soumettre(op);
        vm.expectRevert(bytes("operation echouee"));
        this.verifierSuccesExterne();
        assertEq(uint8(registre.jeton(idJeton).statut), uint8(RegistreJetons.Statut.Actif));
    }

    function verifierSuccesExterne() external view {
        _verifierSucces();
    }

    /// @dev Lit l'événement UserOperationEvent : un échec de l'appel n'annule pas handleOps.
    function _verifierSucces() internal view {
        bytes32 signature = keccak256("UserOperationEvent(bytes32,address,address,uint256,bool,uint256,uint256)");
        Vm.Log[] memory journaux = vm.getRecordedLogs();
        for (uint256 i; i < journaux.length; i++) {
            if (journaux[i].emitter == address(EP) && journaux[i].topics[0] == signature) {
                (, bool succes,,) = abi.decode(journaux[i].data, (uint256, bool, uint256, uint256));
                require(succes, "operation echouee");
                return;
            }
        }
        revert("UserOperationEvent absent");
    }
}
