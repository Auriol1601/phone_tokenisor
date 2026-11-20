// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {Vm} from "forge-std/Vm.sol";
import {IEntryPoint, PackedUserOperation} from "@openzeppelin/contracts/interfaces/IERC4337.sol";
import {BaseRegistre} from "./utils/BaseRegistre.sol";
import {CompteSafePasskey, ISafe} from "./utils/CompteSafePasskey.sol";
import {
    RecuperationGardiens,
    ISocialRecoveryModule,
    ISafeTransactions
} from "./utils/RecuperationGardiens.sol";
import {PreuvePossession} from "./utils/PreuvePossession.sol";
import {PaymasterRegistre} from "../src/PaymasterRegistre.sol";
import {RegistreJetons} from "../src/RegistreJetons.sol";

/// @notice Récupération par gardiens d'un compte Safe protégé par passkey (décisions 0002,
///         0007 et 0015), sur une copie d'Arbitrum Sepolia : vrais contrats Safe, vrai point
///         d'entrée v0.7, vrai module de récupération de Candide (v0.2.0, délai de garde de
///         3 minutes). Ignoré si ARBITRUM_SEPOLIA_RPC_URL n'est pas défini.
///
///         Gardiens (seuil 2 sur 3) : le compte Safe d'un proche (passkey, ERC-1271), le
///         signataire WebAuthn d'un appareil de secours (ERC-1271) et le service de
///         récupération de l'éditeur (clé ECDSA). Un relais quelconque soumet les
///         transactions et paie le gaz.
/// @dev Sans précompilé P-256 dans l'EVM locale, les passkeys sont vérifiées par le
///      vérificateur Solidity de secours (FCL).
contract RecuperationGardiensTest is BaseRegistre {
    using CompteSafePasskey for CompteSafePasskey.Passkey;
    using CompteSafePasskey for PackedUserOperation;

    IEntryPoint internal constant EP = CompteSafePasskey.ENTRY_POINT_V07;
    ISocialRecoveryModule internal constant MODULE = RecuperationGardiens.MODULE_3_MINUTES;
    uint256 internal constant DELAI = 3 minutes;
    uint256 internal constant SEUIL = 2;
    address internal constant SENTINELLE = address(0x1);

    PaymasterRegistre internal paymaster;
    address internal editeur = makeAddr("editeur");
    address internal sponsor;
    uint256 internal cleSponsor;
    address payable internal bundler = payable(makeAddr("bundler"));
    /// @dev N'importe qui : relaie les transactions de récupération et paie leur gaz.
    address internal relais = makeAddr("relais");

    CompteSafePasskey.Passkey internal passkeyPerdue;
    CompteSafePasskey.Passkey internal nouvellePasskey;
    address internal compte;
    uint256 internal idJeton;

    CompteSafePasskey.Passkey internal passkeyProche;
    address internal compteProche;
    CompteSafePasskey.Passkey internal passkeySecours;
    address internal secours;
    address internal gardienEditeur;
    uint256 internal cleGardienEditeur;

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

        passkeyPerdue = CompteSafePasskey.nouvellePasskey(11);
        nouvellePasskey = CompteSafePasskey.nouvellePasskey(12);
        passkeyProche = CompteSafePasskey.nouvellePasskey(13);
        passkeySecours = CompteSafePasskey.nouvellePasskey(14);

        // Le proche a son propre compte PhoneTok ; l'appareil de secours n'est qu'un
        // signataire WebAuthn, déployé seulement s'il doit confirmer.
        compteProche = RecuperationGardiens.deployer(passkeyProche.initialiseur(), 0);
        secours = RecuperationGardiens.signataire(passkeySecours);
        (gardienEditeur, cleGardienEditeur) = makeAddrAndKey("service-de-recuperation");

        compte = RecuperationGardiens.deployer(_initialiseur(passkeyPerdue), 0);
        idJeton = _emettre(compte, 42);
    }

    // --- Outils ---

    function _gardiens() internal view returns (address[] memory g) {
        g = new address[](3);
        (g[0], g[1], g[2]) = (compteProche, secours, gardienEditeur);
    }

    function _initialiseur(CompteSafePasskey.Passkey memory p) internal view returns (bytes memory) {
        return RecuperationGardiens.initialiseur(p, MODULE, _gardiens(), SEUIL);
    }

    function _proprietaires(CompteSafePasskey.Passkey memory p) internal view returns (address[] memory n) {
        n = new address[](1);
        n[0] = RecuperationGardiens.signataire(p);
    }

    function _condensat(address c, address[] memory nouveaux) internal view returns (bytes32) {
        return MODULE.getRecoveryHash(c, nouveaux, 1, MODULE.nonce(c));
    }

    /// @dev Le proche confirme avec la passkey de son propre compte (ERC-1271, SafeMessage).
    function _parProche(bytes32 h) internal view returns (ISocialRecoveryModule.SignatureData memory) {
        return ISocialRecoveryModule.SignatureData(compteProche, CompteSafePasskey.signerMessage(h, compteProche, passkeyProche));
    }

    /// @dev L'appareil de secours signe directement (signataire WebAuthn, ERC-1271).
    function _parSecours(bytes32 h) internal view returns (ISocialRecoveryModule.SignatureData memory) {
        return ISocialRecoveryModule.SignatureData(secours, CompteSafePasskey.signatureWebAuthn(h, passkeySecours));
    }

    /// @dev Le service de l'éditeur signe avec sa clé ECDSA (en production : KMS ou HSM).
    function _parEditeur(bytes32 h) internal view returns (ISocialRecoveryModule.SignatureData memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(cleGardienEditeur, h);
        return ISocialRecoveryModule.SignatureData(gardienEditeur, abi.encodePacked(r, s, v));
    }

    function _deux(ISocialRecoveryModule.SignatureData memory a, ISocialRecoveryModule.SignatureData memory b)
        internal
        pure
        returns (ISocialRecoveryModule.SignatureData[] memory s)
    {
        s = new ISocialRecoveryModule.SignatureData[](2);
        (s[0], s[1]) = (a, b);
        RecuperationGardiens.trier(s);
    }

    /// @dev Le relais soumet les confirmations et lance le délai de garde.
    function _lancer(address c, address[] memory nouveaux, ISocialRecoveryModule.SignatureData[] memory s) internal {
        uint256 n = MODULE.nonce(c);
        vm.prank(relais);
        MODULE.multiConfirmRecovery(c, nouveaux, 1, n, s, true);
    }

    function _recuperer(address c, CompteSafePasskey.Passkey memory nouvelle) internal returns (address signataire) {
        address[] memory nouveaux = _proprietaires(nouvelle);
        bytes32 h = _condensat(c, nouveaux);
        _lancer(c, nouveaux, _deux(_parProche(h), _parEditeur(h)));
        vm.warp(block.timestamp + DELAI);
        vm.startPrank(relais);
        MODULE.finalizeRecovery(c);
        signataire = RecuperationGardiens.creerSignataire(nouvelle);
        vm.stopPrank();
    }

    function _op(address c, bytes memory donnees) internal view returns (PackedUserOperation memory op) {
        op = CompteSafePasskey.operation(
            c, "", address(registre), donnees, 1_000_000, 150_000, 50_000, uint128(block.basefee * 2 + 1)
        );
        op.paymasterAndData = CompteSafePasskey.entetePaymaster(address(paymaster), 60_000, 0);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(cleSponsor, paymaster.condensatASigner(op, 0, 0));
        op.paymasterAndData = abi.encodePacked(op.paymasterAndData, uint48(0), uint48(0), r, s, v);
    }

    function _soumettre(PackedUserOperation memory op) internal {
        PackedUserOperation[] memory ops = new PackedUserOperation[](1);
        ops[0] = op;
        vm.prank(bundler, bundler);
        EP.handleOps(ops, bundler);
    }

    function _declarerVol() internal pure returns (bytes memory) {
        return abi.encodeCall(RegistreJetons.modifierStatut, (1, RegistreJetons.Statut.Vole));
    }

    function _defi() internal view returns (PreuvePossession.Defi memory) {
        return PreuvePossession.Defi({
            idJeton: idJeton,
            detenteur: registre.ownerOf(idJeton),
            nonce: keccak256("nonce"),
            echeance: uint64(block.timestamp + 5 minutes),
            verificateur: "https://acquereur.phonetok.test",
            divulgation: bytes32(0)
        });
    }

    function _verdict(PreuvePossession.Defi memory d, bytes memory signature) internal view returns (uint8) {
        return uint8(PreuvePossession.verifier(d, address(registre), signature, block.timestamp));
    }

    // --- Création du compte ---

    function test_compteCreeAvecSesGardiens() public view {
        address[] memory proprietaires = ISafe(compte).getOwners();
        assertEq(proprietaires.length, 1);
        assertEq(proprietaires[0], CompteSafePasskey.WEBAUTHN_SHARED_SIGNER_021, "passkey via le signataire partage");
        assertTrue(ISafe(compte).isModuleEnabled(CompteSafePasskey.SAFE_4337_MODULE_030));
        assertTrue(ISafe(compte).isModuleEnabled(address(MODULE)));
        assertEq(MODULE.VERSION(), "0.2.0");
        assertEq(MODULE.threshold(compte), SEUIL);
        assertEq(MODULE.getGuardians(compte).length, 3);
        assertTrue(MODULE.isGuardian(compte, compteProche));
        assertTrue(MODULE.isGuardian(compte, secours));
        assertTrue(MODULE.isGuardian(compte, gardienEditeur));
        assertEq(MODULE.getRecoveryRequest(compte).executableAt, 0, "aucune recuperation en cours");
    }

    /// @notice Le condensat EIP-712 que signent les gardiens se calcule hors chaîne.
    function test_condensatCalculeLocalement() public view {
        address[] memory nouveaux = _proprietaires(nouvellePasskey);
        uint256 n = MODULE.nonce(compte);
        bytes32 domaine = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("Social Recovery Module"),
                keccak256("0.2.0"),
                block.chainid,
                address(MODULE)
            )
        );
        bytes32 structure = keccak256(
            abi.encode(
                keccak256("ExecuteRecovery(address wallet,address[] newOwners,uint256 newThreshold,uint256 nonce)"),
                compte,
                keccak256(abi.encodePacked(nouveaux)),
                uint256(1),
                n
            )
        );
        assertEq(
            keccak256(abi.encodePacked(bytes1(0x19), bytes1(0x01), domaine, structure)),
            MODULE.getRecoveryHash(compte, nouveaux, 1, n)
        );
    }

    // --- Récupération ---

    /// @notice Passkey perdue → deux gardiens → délai de garde → nouvelle passkey
    ///         propriétaire du compte → preuve de possession et opérations sponsorisées.
    function test_recuperationParDeuxGardiens() public {
        address[] memory nouveaux = _proprietaires(nouvellePasskey);
        bytes32 h = _condensat(compte, nouveaux);
        _lancer(compte, nouveaux, _deux(_parProche(h), _parEditeur(h)));

        ISocialRecoveryModule.RecoveryRequest memory demande = MODULE.getRecoveryRequest(compte);
        assertEq(demande.executableAt, block.timestamp + DELAI, "delai de garde");
        assertEq(demande.guardiansApprovalCount, 2);
        assertEq(demande.newOwners[0], nouveaux[0]);

        vm.expectRevert(bytes("SM: recovery period still pending"));
        MODULE.finalizeRecovery(compte);

        vm.warp(block.timestamp + DELAI);
        vm.prank(relais);
        MODULE.finalizeRecovery(compte);
        address[] memory proprietaires = ISafe(compte).getOwners();
        assertEq(proprietaires.length, 1);
        assertEq(proprietaires[0], nouveaux[0], "la nouvelle passkey est proprietaire");
        assertEq(ISafe(compte).getThreshold(), 1);

        // Le signataire de la nouvelle passkey est déployé par n'importe qui.
        vm.prank(relais);
        assertEq(RecuperationGardiens.creerSignataire(nouvellePasskey), nouveaux[0]);

        // Preuve de possession (0012) : valide avec la nouvelle passkey, refusée avec l'ancienne.
        PreuvePossession.Defi memory d = _defi();
        bytes32 c = PreuvePossession.condensat(d, address(registre), block.chainid);
        assertEq(
            _verdict(d, RecuperationGardiens.signerMessage(c, compte, nouvellePasskey, nouveaux[0])),
            uint8(PreuvePossession.Verdict.Valide)
        );
        assertEq(
            _verdict(d, CompteSafePasskey.signerMessage(c, compte, passkeyPerdue)),
            uint8(PreuvePossession.Verdict.SignatureInvalide)
        );

        // Opération ERC-4337 sponsorisée signée par la nouvelle passkey.
        PackedUserOperation memory op = _op(compte, _declarerVol());
        op.signature = RecuperationGardiens.signerOperation(op, nouvellePasskey, nouveaux[0]);
        _soumettre(op);
        assertEq(uint8(registre.jeton(idJeton).statut), uint8(RegistreJetons.Statut.Vole));

        // L'ancienne passkey n'a plus aucun pouvoir.
        op = _op(compte, abi.encodeCall(RegistreJetons.modifierStatut, (1, RegistreJetons.Statut.Actif)));
        op.signature = op.signer(passkeyPerdue);
        vm.expectRevert(abi.encodeWithSelector(IEntryPoint.FailedOp.selector, 0, "AA24 signature error"));
        _soumettre(op);
    }

    /// @notice Sans l'éditeur (art. 7 règle 3) : le proche et l'appareil de secours suffisent.
    function test_recuperationSansLEditeur() public {
        vm.prank(relais);
        RecuperationGardiens.creerSignataire(passkeySecours);
        address[] memory nouveaux = _proprietaires(nouvellePasskey);
        bytes32 h = _condensat(compte, nouveaux);
        _lancer(compte, nouveaux, _deux(_parProche(h), _parSecours(h)));
        vm.warp(block.timestamp + DELAI);
        MODULE.finalizeRecovery(compte);
        assertEq(ISafe(compte).getOwners()[0], nouveaux[0]);
    }

    /// @notice Un seul gardien, fût-il l'éditeur, ne peut rien.
    function test_unSeulGardienNeSuffitPas() public {
        address[] memory nouveaux = _proprietaires(nouvellePasskey);
        bytes32 h = _condensat(compte, nouveaux);
        ISocialRecoveryModule.SignatureData[] memory seul = new ISocialRecoveryModule.SignatureData[](1);
        seul[0] = _parEditeur(h);
        uint256 n = MODULE.nonce(compte);

        vm.prank(relais);
        vm.expectRevert(bytes("SM: confirmed signatures less than threshold"));
        MODULE.multiConfirmRecovery(compte, nouveaux, 1, n, seul, true);

        // Confirmation enregistrée, mais l'exécution reste refusée.
        vm.prank(relais);
        MODULE.multiConfirmRecovery(compte, nouveaux, 1, n, seul, false);
        vm.expectRevert(bytes("SM: confirmed signatures less than threshold"));
        MODULE.executeRecovery(compte, nouveaux, 1);

        // Le gardien lui-même, en direct : même refus.
        vm.prank(gardienEditeur);
        vm.expectRevert(bytes("SM: confirmed signatures less than threshold"));
        MODULE.confirmRecovery(compte, nouveaux, 1, n, true);

        assertEq(MODULE.getRecoveryRequest(compte).executableAt, 0);
        assertEq(ISafe(compte).getOwners()[0], CompteSafePasskey.WEBAUTHN_SHARED_SIGNER_021);
    }

    /// @notice Pendant le délai de garde, le propriétaire annule une demande frauduleuse avec
    ///         sa passkey ; les confirmations recueillies ne valent plus.
    function test_annulationParLeProprietaire() public {
        CompteSafePasskey.Passkey memory imposteur = CompteSafePasskey.nouvellePasskey(99);
        address[] memory nouveaux = _proprietaires(imposteur);
        bytes32 h = _condensat(compte, nouveaux);
        uint256 nonceInitial = MODULE.nonce(compte);
        ISocialRecoveryModule.SignatureData[] memory s = _deux(_parProche(h), _parEditeur(h));
        _lancer(compte, nouveaux, s);
        assertGt(MODULE.getRecoveryRequest(compte).executableAt, 0);

        // Transaction Safe signée par la passkey actuelle, relayée : le relais paie le gaz.
        bytes memory annuler = abi.encodeCall(ISocialRecoveryModule.cancelRecovery, ());
        bytes32 t = RecuperationGardiens.condensatTransaction(compte, address(MODULE), annuler);
        bytes memory signature =
            RecuperationGardiens.signerTransaction(t, passkeyPerdue, CompteSafePasskey.WEBAUTHN_SHARED_SIGNER_021);
        vm.prank(relais);
        RecuperationGardiens.relayer(compte, address(MODULE), annuler, signature);

        assertEq(MODULE.getRecoveryRequest(compte).executableAt, 0, "demande annulee");
        vm.warp(block.timestamp + DELAI);
        vm.expectRevert(bytes("SM: no ongoing recovery"));
        MODULE.finalizeRecovery(compte);

        // Les confirmations recueillies ne se rejouent pas (nonce invalidé).
        vm.prank(relais);
        vm.expectRevert(bytes("SM: invalid nonce"));
        MODULE.multiConfirmRecovery(compte, nouveaux, 1, nonceInitial, s, true);
        assertEq(ISafe(compte).getOwners()[0], CompteSafePasskey.WEBAUTHN_SHARED_SIGNER_021);
    }

    /// @notice Une signature d'un tiers ne peut pas annuler la récupération.
    function test_annulationParUnTiersRefusee() public {
        bytes memory annuler = abi.encodeCall(ISocialRecoveryModule.cancelRecovery, ());
        bytes32 t = RecuperationGardiens.condensatTransaction(compte, address(MODULE), annuler);
        bytes memory signature = RecuperationGardiens.signerTransaction(
            t, CompteSafePasskey.nouvellePasskey(99), CompteSafePasskey.WEBAUTHN_SHARED_SIGNER_021
        );
        vm.prank(relais);
        vm.expectRevert(bytes("GS024"));
        RecuperationGardiens.relayer(compte, address(MODULE), annuler, signature);
    }

    /// @notice Le paymaster reste limité au registre (0007) : l'annulation passe par une
    ///         transaction Safe relayée, pas par une opération sponsorisée.
    function test_paymasterNeSponsorisePasLaRecuperation() public {
        PackedUserOperation memory op = CompteSafePasskey.operation(
            compte,
            "",
            address(MODULE),
            abi.encodeCall(ISocialRecoveryModule.cancelRecovery, ()),
            1_000_000,
            150_000,
            50_000,
            uint128(block.basefee * 2 + 1)
        );
        op.paymasterAndData = CompteSafePasskey.entetePaymaster(address(paymaster), 60_000, 0);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(cleSponsor, paymaster.condensatASigner(op, 0, 0));
        op.paymasterAndData = abi.encodePacked(op.paymasterAndData, uint48(0), uint48(0), r, s, v);
        op.signature = op.signer(passkeyPerdue);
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

    function test_confirmationsInvalidesRefusees() public {
        address[] memory nouveaux = _proprietaires(nouvellePasskey);
        bytes32 h = _condensat(compte, nouveaux);
        uint256 n = MODULE.nonce(compte);

        // Un non-gardien.
        (address intrus, uint256 cleIntrus) = makeAddrAndKey("intrus");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(cleIntrus, h);
        ISocialRecoveryModule.SignatureData[] memory sig =
            _deux(_parProche(h), ISocialRecoveryModule.SignatureData(intrus, abi.encodePacked(r, s, v)));
        vm.prank(relais);
        vm.expectRevert(bytes("SM: Signer not a guardian"));
        MODULE.multiConfirmRecovery(compte, nouveaux, 1, n, sig, true);

        // Un gardien qui a signé pour un autre nouveau propriétaire.
        address[] memory autres = _proprietaires(CompteSafePasskey.nouvellePasskey(99));
        bytes32 hAutre = _condensat(compte, autres);
        sig = _deux(_parProche(h), _parEditeur(hAutre));
        vm.prank(relais);
        vm.expectRevert(bytes("SM: Invalid guardian signature"));
        MODULE.multiConfirmRecovery(compte, nouveaux, 1, n, sig, true);

        // Le proche signe avec la passkey d'un autre compte que le sien.
        ISocialRecoveryModule.SignatureData memory faux = _parProche(h);
        faux.signature = CompteSafePasskey.signerMessage(h, compteProche, CompteSafePasskey.nouvellePasskey(99));
        sig = _deux(faux, _parEditeur(h));
        vm.prank(relais);
        vm.expectRevert(bytes("SM: Invalid guardian signature"));
        MODULE.multiConfirmRecovery(compte, nouveaux, 1, n, sig, true);

        // Confirmations non triées.
        sig = _deux(_parProche(h), _parEditeur(h));
        (sig[0], sig[1]) = (sig[1], sig[0]);
        vm.prank(relais);
        vm.expectRevert(bytes("SM: duplicate signers/invalid ordering"));
        MODULE.multiConfirmRecovery(compte, nouveaux, 1, n, sig, true);
    }

    /// @notice Un compte jamais déployé (jeton émis vers son adresse CREATE2) reste
    ///         récupérable : ses données d'initialisation sont publiques, n'importe qui le
    ///         déploie, puis les gardiens agissent.
    function test_compteJamaisDeployeRecuperable() public {
        CompteSafePasskey.Passkey memory perdue = CompteSafePasskey.nouvellePasskey(21);
        bytes memory init = _initialiseur(perdue);
        address prevu = RecuperationGardiens.adresse(init, 0);
        uint256 id = _emettre(prevu, 43);
        assertEq(prevu.code.length, 0);

        vm.prank(relais);
        assertEq(RecuperationGardiens.deployer(init, 0), prevu);
        address signataire = _recuperer(prevu, nouvellePasskey);
        assertEq(ISafe(prevu).getOwners()[0], signataire);

        PackedUserOperation memory op =
            _op(prevu, abi.encodeCall(RegistreJetons.modifierStatut, (id, RegistreJetons.Statut.Vole)));
        op.signature = RecuperationGardiens.signerOperation(op, nouvellePasskey, signataire);
        _soumettre(op);
        assertEq(uint8(registre.jeton(id).statut), uint8(RegistreJetons.Statut.Vole));
    }

    /// @notice Après la récupération, le propriétaire remplace un gardien (transactions Safe
    ///         signées par la nouvelle passkey et relayées).
    function test_nouveauProprietaireRemplaceUnGardien() public {
        address signataire = _recuperer(compte, nouvellePasskey);
        address[] memory liste = MODULE.getGuardians(compte);
        address precedent = SENTINELLE;
        for (uint256 i; liste[i] != secours; i++) {
            precedent = liste[i];
        }
        address nouveauGardien = makeAddr("nouvel-appareil-de-secours");

        bytes memory retirer = abi.encodeCall(ISocialRecoveryModule.revokeGuardianWithThreshold, (precedent, secours, 2));
        bytes32 t = RecuperationGardiens.condensatTransaction(compte, address(MODULE), retirer);
        vm.prank(relais);
        RecuperationGardiens.relayer(
            compte, address(MODULE), retirer, RecuperationGardiens.signerTransaction(t, nouvellePasskey, signataire)
        );
        bytes memory ajouter = abi.encodeCall(ISocialRecoveryModule.addGuardianWithThreshold, (nouveauGardien, 2));
        t = RecuperationGardiens.condensatTransaction(compte, address(MODULE), ajouter);
        vm.prank(relais);
        RecuperationGardiens.relayer(
            compte, address(MODULE), ajouter, RecuperationGardiens.signerTransaction(t, nouvellePasskey, signataire)
        );

        assertFalse(MODULE.isGuardian(compte, secours));
        assertTrue(MODULE.isGuardian(compte, nouveauGardien));
        assertEq(MODULE.threshold(compte), 2);
        assertEq(MODULE.getGuardians(compte).length, 3);
    }

    /// @notice Les journaux de la récupération suffisent à un observateur (application du
    ///         propriétaire, gardiens) pour alerter pendant le délai de garde.
    function test_evenementDeLancementPourAlerter() public {
        address[] memory nouveaux = _proprietaires(nouvellePasskey);
        bytes32 h = _condensat(compte, nouveaux);
        vm.recordLogs();
        _lancer(compte, nouveaux, _deux(_parProche(h), _parEditeur(h)));
        Vm.Log[] memory journaux = vm.getRecordedLogs();
        bytes32 signature = keccak256("RecoveryExecuted(address,bytes32,address[],uint256,uint256,uint64,uint256)");
        bool trouve;
        for (uint256 i; i < journaux.length; i++) {
            if (journaux[i].emitter == address(MODULE) && journaux[i].topics[0] == signature) {
                assertEq(address(uint160(uint256(journaux[i].topics[1]))), compte);
                trouve = true;
            }
        }
        assertTrue(trouve, "RecoveryExecuted emis");
    }

    /// @notice Le relais n'a aucun rôle dans le compte : il ne fait que payer le gaz.
    function test_relaisSansAucunRole() public view {
        assertFalse(ISafeTransactions(compte).isOwner(relais));
        assertFalse(MODULE.isGuardian(compte, relais));
    }
}
