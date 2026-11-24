// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {BaseRegistre} from "./utils/BaseRegistre.sol";
import {CompteSafePasskey, ISafeProxyFactory} from "./utils/CompteSafePasskey.sol";
import {PreuvePossession} from "./utils/PreuvePossession.sol";
import {RegistreJetons} from "../src/RegistreJetons.sol";

interface IGestionnaireRepliSafe {
    function getMessageHashForSafe(address safe, bytes memory message) external view returns (bytes32);
}

/// @notice Preuve de possession (CU1) par un compte Safe protégé par passkey, vérifiée par
///         un tiers en lecture seule (décision 0012). Copie d'Arbitrum Sepolia : vrais
///         contrats Safe. Ignoré si ARBITRUM_SEPOLIA_RPC_URL n'est pas défini.
/// @dev Sans précompilé P-256 dans l'EVM locale, la passkey est vérifiée par le
///      vérificateur Solidity de secours (FCL) ; sur la chaîne, par le précompilé.
contract PreuvePossessionTest is BaseRegistre {
    using CompteSafePasskey for CompteSafePasskey.Passkey;

    CompteSafePasskey.Passkey internal passkeyA;
    CompteSafePasskey.Passkey internal passkeyB;
    address internal compteA;
    address internal compteB;
    uint256 internal idJeton;

    string internal constant VERIFICATEUR = "https://verificateur.phonetok.test";

    function setUp() public override {
        string memory rpc = vm.envOr("ARBITRUM_SEPOLIA_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);
        super.setUp();

        passkeyA = CompteSafePasskey.nouvellePasskey(1);
        passkeyB = CompteSafePasskey.nouvellePasskey(2);
        compteA = _deployer(passkeyA, 0);
        compteB = _deployer(passkeyB, 0);
        idJeton = _emettre(compteA, 42);
    }

    // --- Outils ---

    /// @dev N'importe qui peut déployer un compte par la fabrique Safe (ici sans ERC-4337).
    function _deployer(CompteSafePasskey.Passkey memory p, uint256 sel) internal returns (address compte) {
        compte = ISafeProxyFactory(CompteSafePasskey.SAFE_PROXY_FACTORY_141)
            .createProxyWithNonce(CompteSafePasskey.SAFE_L2_141, p.initialiseur(), sel);
        assertEq(compte, p.adresse(sel));
    }

    /// @dev Défi tiré par le vérificateur après lecture de ownerOf.
    function _defi(uint256 id, uint256 graineNonce) internal view returns (PreuvePossession.Defi memory) {
        return PreuvePossession.Defi({
            idJeton: id,
            detenteur: registre.ownerOf(id),
            nonce: keccak256(abi.encode("nonce", graineNonce)),
            echeance: uint64(block.timestamp + 5 minutes),
            verificateur: VERIFICATEUR,
            divulgation: bytes32(0)
        });
    }

    function _condensat(PreuvePossession.Defi memory d) internal view returns (bytes32) {
        return PreuvePossession.condensat(d, address(registre), block.chainid);
    }

    function _verifier(PreuvePossession.Defi memory d, bytes memory signature)
        internal
        view
        returns (PreuvePossession.Verdict)
    {
        return PreuvePossession.verifier(d, address(registre), signature, block.timestamp);
    }

    function _assertVerdict(PreuvePossession.Verdict obtenu, PreuvePossession.Verdict attendu) internal pure {
        assertEq(uint8(obtenu), uint8(attendu), "verdict");
    }

    // --- Format ---

    /// @notice Le condensat calculé localement est bien celui du gestionnaire de repli du Safe.
    function test_messageSafeConformeAuGestionnaireDeRepli() public view {
        bytes32 c = _condensat(_defi(idJeton, 1));
        assertEq(
            CompteSafePasskey.messageSafe(c, compteA),
            IGestionnaireRepliSafe(compteA).getMessageHashForSafe(compteA, abi.encode(c))
        );
    }

    function test_typeEip712() public pure {
        assertEq(
            PreuvePossession.TYPE_DEFI,
            keccak256(
                "PreuveDePossession(uint256 idJeton,address detenteur,bytes32 nonce,uint64 echeance,string verificateur,bytes32 divulgation)"
            )
        );
    }

    // --- Preuve acceptée ---

    function test_preuveValide() public view {
        PreuvePossession.Defi memory d = _defi(idJeton, 1);
        bytes memory signature = CompteSafePasskey.signerMessage(_condensat(d), compteA, passkeyA);
        _assertVerdict(_verifier(d, signature), PreuvePossession.Verdict.Valide);
        // Vérification ERC-1271 brute, telle que la ferait viem ou cast.
        (bool ok, bytes memory retour) =
            compteA.staticcall(abi.encodeWithSignature("isValidSignature(bytes32,bytes)", _condensat(d), signature));
        assertTrue(ok);
        assertEq(bytes4(retour), bytes4(0x1626ba7e));
    }

    /// @notice La divulgation sélective (0006) se lie au défi par son condensat.
    function test_preuveLieeAUneDivulgation() public view {
        PreuvePossession.Defi memory d = _defi(idJeton, 1);
        d.divulgation = sha256("presentation SD-JWT fictive");
        bytes memory signature = CompteSafePasskey.signerMessage(_condensat(d), compteA, passkeyA);
        _assertVerdict(_verifier(d, signature), PreuvePossession.Verdict.Valide);
        d.divulgation = sha256("autre presentation");
        _assertVerdict(_verifier(d, signature), PreuvePossession.Verdict.SignatureInvalide);
    }

    // --- Cas refusés ---

    function test_refuseUneAutrePasskey() public view {
        PreuvePossession.Defi memory d = _defi(idJeton, 1);
        bytes memory signature = CompteSafePasskey.signerMessage(_condensat(d), compteA, passkeyB);
        _assertVerdict(_verifier(d, signature), PreuvePossession.Verdict.SignatureInvalide);
    }

    /// @notice B signe correctement pour lui-même, mais ne détient pas le jeton.
    function test_refuseUnAutreCompte() public view {
        PreuvePossession.Defi memory d = _defi(idJeton, 1);
        d.detenteur = compteB;
        bytes memory signature = CompteSafePasskey.signerMessage(_condensat(d), compteB, passkeyB);
        _assertVerdict(_verifier(d, signature), PreuvePossession.Verdict.AutreDetenteur);
    }

    /// @notice Même passkey, deux comptes : la signature du second ne vaut pas pour le
    ///         premier. C'est l'enveloppe SafeMessage (domaine = compte) qui l'empêche, sans
    ///         ERC-7739.
    function test_refuseLeRejeuEntreComptesDeLaMemePasskey() public {
        address compteA2 = _deployer(passkeyA, 1);
        PreuvePossession.Defi memory d = _defi(idJeton, 1);
        bytes memory signature = CompteSafePasskey.signerMessage(_condensat(d), compteA2, passkeyA);
        _assertVerdict(_verifier(d, signature), PreuvePossession.Verdict.SignatureInvalide);
    }

    function test_refuseUnDefiExpire() public {
        PreuvePossession.Defi memory d = _defi(idJeton, 1);
        bytes memory signature = CompteSafePasskey.signerMessage(_condensat(d), compteA, passkeyA);
        vm.warp(d.echeance + 1);
        _assertVerdict(_verifier(d, signature), PreuvePossession.Verdict.Expire);
    }

    /// @notice Une preuve ancienne ne répond pas à un nouveau défi (nouveau nonce).
    function test_refuseLeRejeu() public view {
        PreuvePossession.Defi memory ancien = _defi(idJeton, 1);
        bytes memory signature = CompteSafePasskey.signerMessage(_condensat(ancien), compteA, passkeyA);
        PreuvePossession.Defi memory nouveau = _defi(idJeton, 2);
        _assertVerdict(_verifier(nouveau, signature), PreuvePossession.Verdict.SignatureInvalide);
    }

    /// @notice Chaque champ du défi et du domaine est couvert par la signature.
    function test_chaqueChampEstSigne() public {
        PreuvePossession.Defi memory d = _defi(idJeton, 1);
        bytes32 condensatRef = _condensat(d);
        bytes memory signature = CompteSafePasskey.signerMessage(condensatRef, compteA, passkeyA);

        PreuvePossession.Defi memory m = _defi(idJeton, 1);
        m.verificateur = "https://autre-verificateur.test";
        _assertVerdict(_verifier(m, signature), PreuvePossession.Verdict.SignatureInvalide);
        m = _defi(idJeton, 1);
        m.echeance += 1;
        _assertVerdict(_verifier(m, signature), PreuvePossession.Verdict.SignatureInvalide);

        // Un autre jeton du même compte.
        uint256 autreId = _emettre(compteA, 43);
        m = _defi(autreId, 1);
        _assertVerdict(_verifier(m, signature), PreuvePossession.Verdict.SignatureInvalide);

        // Un autre registre, une autre chaîne.
        assertNotEq(PreuvePossession.condensat(d, address(0xBEEF), block.chainid), condensatRef);
        assertNotEq(PreuvePossession.condensat(d, address(registre), 42161), condensatRef);
    }

    function test_jetonVoleSignale() public {
        vm.prank(compteA);
        registre.modifierStatut(idJeton, RegistreJetons.Statut.Vole);
        PreuvePossession.Defi memory d = _defi(idJeton, 1);
        bytes memory signature = CompteSafePasskey.signerMessage(_condensat(d), compteA, passkeyA);
        _assertVerdict(_verifier(d, signature), PreuvePossession.Verdict.JetonVole);
    }

    function test_jetonPerduSignale() public {
        vm.prank(compteA);
        registre.modifierStatut(idJeton, RegistreJetons.Statut.Perdu);
        PreuvePossession.Defi memory d = _defi(idJeton, 1);
        bytes memory signature = CompteSafePasskey.signerMessage(_condensat(d), compteA, passkeyA);
        _assertVerdict(_verifier(d, signature), PreuvePossession.Verdict.JetonPerdu);
    }

    /// @notice Après cession, la preuve de l'ancien détenteur ne vaut plus ; le nouveau prouve.
    function test_jetonCede() public {
        PreuvePossession.Defi memory d = _defi(idJeton, 1);
        bytes memory signature = CompteSafePasskey.signerMessage(_condensat(d), compteA, passkeyA);
        vm.prank(compteA);
        IERC721(address(registre)).transferFrom(compteA, compteB, idJeton);
        _assertVerdict(_verifier(d, signature), PreuvePossession.Verdict.AutreDetenteur);

        d = _defi(idJeton, 2);
        assertEq(d.detenteur, compteB);
        signature = CompteSafePasskey.signerMessage(_condensat(d), compteB, passkeyB);
        _assertVerdict(_verifier(d, signature), PreuvePossession.Verdict.Valide);
    }

    function test_jetonInconnu() public view {
        PreuvePossession.Defi memory d = _defi(idJeton, 1);
        d.idJeton = 999;
        bytes memory signature = CompteSafePasskey.signerMessage(_condensat(d), compteA, passkeyA);
        _assertVerdict(_verifier(d, signature), PreuvePossession.Verdict.JetonInconnu);
    }

    // --- Compte pas encore déployé (ERC-6492) ---

    /// @notice Le jeton est émis vers un compte jamais utilisé : la preuve est enveloppée
    ///         (ERC-6492) et le vérificateur simule le déploiement dans son appel.
    function test_compteNonDeploye_Erc6492() public {
        CompteSafePasskey.Passkey memory passkeyC = CompteSafePasskey.nouvellePasskey(3);
        address compteC = passkeyC.adresse(0);
        uint256 id = _emettre(compteC, 44);
        assertEq(compteC.code.length, 0);

        PreuvePossession.Defi memory d = _defi(id, 1);
        bytes memory signature = CompteSafePasskey.signerMessage(_condensat(d), compteC, passkeyC);

        // Sans enveloppe : aucun code à interroger, refus.
        _assertVerdict(_verifier(d, signature), PreuvePossession.Verdict.SignatureInvalide);

        // Avec enveloppe, comme dans un eth_call : l'état est rétabli ensuite.
        bytes memory enveloppe = CompteSafePasskey.envelopperErc6492(passkeyC, 0, signature);
        uint256 instantane = vm.snapshotState();
        _assertVerdict(
            PreuvePossession.verifierErc6492(d, address(registre), enveloppe, block.timestamp),
            PreuvePossession.Verdict.Valide
        );
        vm.revertToState(instantane);
        assertEq(compteC.code.length, 0, "rien n'est deploye");

        // Enveloppe d'une autre passkey : le compte simulé n'est pas le détenteur.
        bytes memory intrus = CompteSafePasskey.envelopperErc6492(
            passkeyB, 7, CompteSafePasskey.signerMessage(_condensat(d), compteC, passkeyB)
        );
        instantane = vm.snapshotState();
        _assertVerdict(
            PreuvePossession.verifierErc6492(d, address(registre), intrus, block.timestamp),
            PreuvePossession.Verdict.SignatureInvalide
        );
        vm.revertToState(instantane);
    }

    /// @notice Une enveloppe ERC-6492 reste acceptée une fois le compte déployé.
    function test_erc6492SurCompteDeploye() public {
        PreuvePossession.Defi memory d = _defi(idJeton, 1);
        bytes memory enveloppe = CompteSafePasskey.envelopperErc6492(
            passkeyA, 0, CompteSafePasskey.signerMessage(_condensat(d), compteA, passkeyA)
        );
        _assertVerdict(
            PreuvePossession.verifierErc6492(d, address(registre), enveloppe, block.timestamp),
            PreuvePossession.Verdict.Valide
        );
    }
}
