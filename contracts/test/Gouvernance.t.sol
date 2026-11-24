// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {IEntryPoint} from "@openzeppelin/contracts/interfaces/IERC4337.sol";
import {RegistreJetons} from "../src/RegistreJetons.sol";
import {PaymasterRegistre} from "../src/PaymasterRegistre.sol";
import {Gouvernance} from "../script/utils/Gouvernance.sol";
import {RegistreJetonsV2} from "./MiseAJour.t.sol";
import {ImeiFictif} from "./utils/ImeiFictif.sol";

/// @notice Gouvernance du registre (décision 0005) : timelock d'OpenZeppelin de 7 jours,
///         piloté par la Safe de l'éditeur, ici représentée par une simple adresse (la vraie
///         Safe 2 sur 3 est testée sur une copie d'Arbitrum Sepolia, GouvernanceSafe.t.sol).
///         Le contrat de test joue l'adresse de déploiement.
contract GouvernanceTest is Test {
    uint256 internal constant DELAI = 7 days;
    bytes32 internal constant EMPLACEMENT_IMPLEMENTATION =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;
    /// @dev États attendus par TimelockController (bit de l'état `Ready`, puis `Waiting|Ready`).
    bytes32 internal constant ETAT_PRET = bytes32(uint256(1) << 2);

    RegistreJetons internal registre;
    TimelockController internal timelock;
    PaymasterRegistre internal paymaster;
    Gouvernance.Deploiement internal d;

    address internal multisig = makeAddr("multisig");
    address internal sponsor = makeAddr("sponsor");
    address internal revendeur = makeAddr("revendeur");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal quiconque = makeAddr("quiconque");
    IEntryPoint internal entryPoint = IEntryPoint(makeAddr("entryPoint"));

    bytes internal constant CLE_REVENDEUR = hex"04aabbccdd";
    string internal constant CID = "bafybeigdyrztfictifcidattestationchiffree";

    function setUp() public {
        timelock = Gouvernance.deployerTimelock(DELAI, multisig);
        address implementation = address(new RegistreJetons());
        registre = RegistreJetons(
            address(
                new ERC1967Proxy(
                    implementation,
                    abi.encodeCall(RegistreJetons.initialize, (address(timelock), multisig, address(timelock)))
                )
            )
        );
        paymaster = new PaymasterRegistre(entryPoint, address(registre), sponsor, multisig);
        d = Gouvernance.Deploiement(multisig, timelock, registre, implementation, paymaster);
    }

    // ---------------------------------------------------------------------
    // Configuration
    // ---------------------------------------------------------------------

    function test_ConfigurationDuDeploiementReel() public view {
        Gouvernance.verifierRoles(d, DELAI, address(this));

        assertEq(timelock.getMinDelay(), 7 days);
        assertTrue(timelock.hasRole(timelock.EXECUTOR_ROLE(), address(0)), "execution ouverte a tous");
        assertFalse(timelock.hasRole(timelock.PROPOSER_ROLE(), address(timelock)));
        assertEq(registre.getRoleAdmin(registre.METTEUR_A_JOUR()), registre.METTEUR_A_JOUR());
        assertEq(registre.getRoleAdmin(registre.GESTIONNAIRE_REVENDEURS()), registre.DEFAULT_ADMIN_ROLE());
        assertEq(registre.getRoleAdmin(registre.REVENDEUR()), registre.GESTIONNAIRE_REVENDEURS());
        assertEq(paymaster.owner(), multisig);
    }

    function test_ConfigurationFaibleRefusee() public {
        address[] memory trois = new address[](3);
        (trois[0], trois[1], trois[2]) = (makeAddr("s1"), makeAddr("s2"), makeAddr("s3"));
        address[] memory deux = new address[](2);
        (deux[0], deux[1]) = (trois[0], trois[1]);

        vm.expectRevert(bytes("Gouvernance : seuil d'au moins 2 signatures"));
        this.exiger(Gouvernance.Configuration(trois, 1, DELAI, 0), false);
        vm.expectRevert(bytes("Gouvernance : plus de signataires que le seuil (perte d'une cle toleree)"));
        this.exiger(Gouvernance.Configuration(deux, 2, DELAI, 0), false);
        vm.expectRevert(bytes("Gouvernance : delai d'au moins 7 jours hors testnet"));
        this.exiger(Gouvernance.Configuration(trois, 2, DELAI - 1, 0), false);

        this.exiger(Gouvernance.Configuration(trois, 2, DELAI, 0), false);
        this.exiger(Gouvernance.Configuration(trois, 2, 5 minutes, 0), true); // démonstration
    }

    function exiger(Gouvernance.Configuration memory c, bool testnet) external pure {
        Gouvernance.exigerConfiguration(c, testnet);
    }

    // ---------------------------------------------------------------------
    // Mise à jour sous timelock
    // ---------------------------------------------------------------------

    function test_MiseAJourVisiblePuisExecuteeApresLeDelai() public {
        uint256 id = _emettre(alice, 1);
        RegistreJetonsV2 v2 = new RegistreJetonsV2();
        bytes memory donnees = Gouvernance.donneesMiseAJour(address(v2));
        bytes32 sel = Gouvernance.selMiseAJour(address(v2));
        bytes32 op = timelock.hashOperation(address(registre), 0, donnees, bytes32(0), sel);

        // Visible : l'événement publie la cible et l'appel complet, donc l'implémentation visée.
        vm.expectEmit(address(timelock));
        emit TimelockController.CallScheduled(op, 0, address(registre), 0, donnees, bytes32(0), DELAI);
        _programmer(address(registre), donnees, sel);
        assertTrue(timelock.isOperationPending(op));
        assertEq(timelock.getTimestamp(op), block.timestamp + DELAI);

        vm.warp(block.timestamp + DELAI);
        _executer(address(registre), donnees, sel); // par n'importe qui

        assertEq(_implementation(), address(v2));
        assertEq(RegistreJetonsV2(address(registre)).version(), "2");
        assertTrue(timelock.isOperationDone(op));
        assertEq(registre.ownerOf(id), alice);
        assertEq(registre.cleRevendeur(revendeur), CLE_REVENDEUR);
    }

    function test_ExecutionAvantLeDelaiRefusee() public {
        bytes memory donnees = Gouvernance.donneesMiseAJour(address(new RegistreJetonsV2()));
        bytes32 op = timelock.hashOperation(address(registre), 0, donnees, bytes32(0), 0);
        _programmer(address(registre), donnees, 0);

        vm.warp(block.timestamp + DELAI - 1);
        vm.expectRevert(
            abi.encodeWithSelector(TimelockController.TimelockUnexpectedOperationState.selector, op, ETAT_PRET)
        );
        _executer(address(registre), donnees, 0);
    }

    function test_DelaiInferieurAuMinimumRefuse() public {
        bytes memory donnees = Gouvernance.donneesMiseAJour(address(new RegistreJetonsV2()));
        vm.expectRevert(abi.encodeWithSelector(TimelockController.TimelockInsufficientDelay.selector, DELAI - 1, DELAI));
        vm.prank(multisig);
        timelock.schedule(address(registre), 0, donnees, bytes32(0), 0, DELAI - 1);
    }

    function test_SeuleLaSafeProgramme() public {
        bytes memory donnees = Gouvernance.donneesMiseAJour(address(new RegistreJetonsV2()));
        address[3] memory intrus = [address(this), quiconque, sponsor];
        for (uint256 i = 0; i < intrus.length; i++) {
            vm.expectRevert(
                abi.encodeWithSelector(
                    IAccessControl.AccessControlUnauthorizedAccount.selector, intrus[i], timelock.PROPOSER_ROLE()
                )
            );
            vm.prank(intrus[i]);
            timelock.schedule(address(registre), 0, donnees, bytes32(0), 0, DELAI);
        }
    }

    function test_AnnulationParLaSafe() public {
        bytes memory donnees = Gouvernance.donneesMiseAJour(address(new RegistreJetonsV2()));
        bytes32 op = timelock.hashOperation(address(registre), 0, donnees, bytes32(0), 0);
        _programmer(address(registre), donnees, 0);

        bytes32 annulateur = timelock.CANCELLER_ROLE();
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, quiconque, annulateur)
        );
        vm.prank(quiconque);
        timelock.cancel(op);

        vm.expectEmit(address(timelock));
        emit TimelockController.Cancelled(op);
        vm.prank(multisig);
        timelock.cancel(op);
        assertFalse(timelock.isOperation(op));

        vm.warp(block.timestamp + DELAI);
        vm.expectRevert(
            abi.encodeWithSelector(TimelockController.TimelockUnexpectedOperationState.selector, op, ETAT_PRET)
        );
        _executer(address(registre), donnees, 0);
    }

    function test_PersonneNeMetAJourSansLeTimelock() public {
        RegistreJetonsV2 v2 = new RegistreJetonsV2();
        bytes32 maj = registre.METTEUR_A_JOUR();
        address[3] memory intrus = [multisig, address(this), quiconque];
        for (uint256 i = 0; i < intrus.length; i++) {
            vm.expectRevert(
                abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, intrus[i], maj)
            );
            vm.prank(intrus[i]);
            registre.upgradeToAndCall(address(v2), "");

            // Personne ne peut non plus s'attribuer le rôle.
            vm.expectRevert(
                abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, intrus[i], maj)
            );
            vm.prank(intrus[i]);
            registre.grantRole(maj, intrus[i]);
        }
    }

    function test_ChangementDeDelaiSousTimelock() public {
        vm.expectRevert(abi.encodeWithSelector(TimelockController.TimelockUnauthorizedCaller.selector, multisig));
        vm.prank(multisig);
        timelock.updateDelay(1 days);

        bytes memory donnees = abi.encodeCall(TimelockController.updateDelay, (14 days));
        _programmer(address(timelock), donnees, 0);
        vm.warp(block.timestamp + DELAI);
        _executer(address(timelock), donnees, 0);
        assertEq(timelock.getMinDelay(), 14 days);
    }

    // ---------------------------------------------------------------------
    // Revendeurs : directs par la Safe ; titulaire du rôle sous timelock
    // ---------------------------------------------------------------------

    function test_RevendeursAutorisesEtRevoquesDirectementParLaSafe() public {
        vm.prank(multisig);
        registre.autoriserRevendeur(bob, CLE_REVENDEUR);
        assertTrue(registre.hasRole(registre.REVENDEUR(), bob));

        // Révocation immédiate (clé de revendeur compromise), sans délai.
        vm.prank(multisig);
        registre.revoquerRevendeur(bob);
        assertFalse(registre.hasRole(registre.REVENDEUR(), bob));

        bytes32 gest = registre.GESTIONNAIRE_REVENDEURS();
        address[2] memory intrus = [address(this), address(timelock)];
        for (uint256 i = 0; i < intrus.length; i++) {
            vm.expectRevert(
                abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, intrus[i], gest)
            );
            vm.prank(intrus[i]);
            registre.autoriserRevendeur(bob, CLE_REVENDEUR);
        }
    }

    function test_ChangementDeGestionnaireSousTimelock() public {
        address successeur = makeAddr("successeur");
        bytes32 gest = registre.GESTIONNAIRE_REVENDEURS();
        bytes32 admin = registre.DEFAULT_ADMIN_ROLE();

        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, multisig, admin)
        );
        vm.prank(multisig);
        registre.grantRole(gest, successeur);

        address[] memory cibles = new address[](2);
        (cibles[0], cibles[1]) = (address(registre), address(registre));
        uint256[] memory valeurs = new uint256[](2);
        bytes[] memory appels = new bytes[](2);
        appels[0] = abi.encodeCall(IAccessControl.grantRole, (gest, successeur));
        appels[1] = abi.encodeCall(IAccessControl.revokeRole, (gest, multisig));
        vm.prank(multisig);
        timelock.scheduleBatch(cibles, valeurs, appels, bytes32(0), 0, DELAI);
        vm.warp(block.timestamp + DELAI);
        vm.prank(quiconque);
        timelock.executeBatch(cibles, valeurs, appels, bytes32(0), 0);

        assertTrue(registre.hasRole(gest, successeur));
        assertFalse(registre.hasRole(gest, multisig));
    }

    // ---------------------------------------------------------------------
    // Gel (phase 4)
    // ---------------------------------------------------------------------

    function test_GelIrreversible() public {
        uint256 id = _emettre(alice, 2);
        bytes32 maj = registre.METTEUR_A_JOUR();

        // Le gel : le timelock renonce à METTEUR_A_JOUR, par une opération sous délai.
        bytes memory gel = abi.encodeCall(IAccessControl.renounceRole, (maj, address(timelock)));
        _programmer(address(registre), gel, "gel");
        vm.warp(block.timestamp + DELAI);
        _executer(address(registre), gel, "gel");
        assertFalse(registre.hasRole(maj, address(timelock)));

        // Le timelock, pourtant DEFAULT_ADMIN_ROLE, ne peut plus se rendre le rôle…
        bytes memory reprise = abi.encodeCall(IAccessControl.grantRole, (maj, address(timelock)));
        _programmer(address(registre), reprise, "reprise");
        vm.warp(block.timestamp + DELAI);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, address(timelock), maj)
        );
        _executer(address(registre), reprise, "reprise");

        // … ni mettre à jour le registre.
        bytes memory majV2 = Gouvernance.donneesMiseAJour(address(new RegistreJetonsV2()));
        _programmer(address(registre), majV2, "v2");
        vm.warp(block.timestamp + DELAI);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, address(timelock), maj)
        );
        _executer(address(registre), majV2, "v2");

        // Après le gel, la liste blanche peut encore être confiée à un successeur…
        address successeur = makeAddr("successeur");
        bytes memory relais = abi.encodeCall(IAccessControl.grantRole, (registre.GESTIONNAIRE_REVENDEURS(), successeur));
        _programmer(address(registre), relais, "relais");
        vm.warp(block.timestamp + DELAI);
        _executer(address(registre), relais, "relais");
        assertTrue(registre.hasRole(registre.GESTIONNAIRE_REVENDEURS(), successeur));

        // … et les jetons vivent sans l'éditeur (art. 7 règle 3).
        vm.prank(alice);
        registre.transferFrom(alice, bob, id);
        assertEq(registre.ownerOf(id), bob);
    }

    // ---------------------------------------------------------------------
    // Paymaster
    // ---------------------------------------------------------------------

    function test_PaymasterAppartientALaSafe() public {
        address[3] memory intrus = [address(this), address(timelock), sponsor];
        for (uint256 i = 0; i < intrus.length; i++) {
            vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, intrus[i]));
            vm.prank(intrus[i]);
            paymaster.retirer(payable(intrus[i]), 1);
        }
    }

    // ---------------------------------------------------------------------
    // Transfert d'un déploiement existant (cas du registre de Sepolia)
    // ---------------------------------------------------------------------

    function test_TransfertDUnDeploiementExistantSansRoleResiduel() public {
        // Déploiement de phase 1 : une seule adresse (ici le contrat de test) détient tout.
        RegistreJetons ancien = RegistreJetons(
            address(
                new ERC1967Proxy(
                    address(new RegistreJetons()),
                    abi.encodeCall(RegistreJetons.initialize, (address(this), address(this), address(this)))
                )
            )
        );
        PaymasterRegistre ancienPaymaster = new PaymasterRegistre(entryPoint, address(ancien), sponsor, address(this));
        TimelockController nouveauTimelock = Gouvernance.deployerTimelock(DELAI, multisig);

        Gouvernance.transfererGouvernance(ancien, ancienPaymaster, nouveauTimelock, multisig, address(this));

        Gouvernance.verifierRoles(
            Gouvernance.Deploiement(multisig, nouveauTimelock, ancien, address(0), ancienPaymaster),
            DELAI,
            address(this)
        );
        bytes32[4] memory roles = [
            ancien.DEFAULT_ADMIN_ROLE(), ancien.METTEUR_A_JOUR(), ancien.GESTIONNAIRE_REVENDEURS(), ancien.REVENDEUR()
        ];
        for (uint256 i = 0; i < roles.length; i++) {
            assertFalse(ancien.hasRole(roles[i], address(this)), "role residuel");
        }
        assertEq(ancienPaymaster.owner(), multisig);
    }

    // ---------------------------------------------------------------------
    // Vérification de la configuration : chaque écart est refusé
    // ---------------------------------------------------------------------

    /// @dev `Gouvernance.verifier` est le dernier contrôle du déploiement réel : il doit
    ///      refuser toute configuration qui s'écarte de la décision 0005.
    function test_VerificationRefuseChaqueEcart() public {
        address t = address(timelock);
        bytes32 admin = registre.DEFAULT_ADMIN_ROLE();
        bytes32 maj = registre.METTEUR_A_JOUR();
        bytes32 gest = registre.GESTIONNAIRE_REVENDEURS();

        _ecart(
            t,
            address(registre),
            abi.encodeCall(registre.renounceRole, (admin, t)),
            "Registre : DEFAULT_ADMIN_ROLE absent du timelock"
        );
        _ecart(
            t,
            address(registre),
            abi.encodeCall(registre.renounceRole, (maj, t)),
            "Registre : METTEUR_A_JOUR absent du timelock"
        );
        _ecart(
            t,
            address(registre),
            abi.encodeCall(registre.revokeRole, (gest, multisig)),
            "Registre : GESTIONNAIRE_REVENDEURS absent de la Safe"
        );
        _ecart(
            t,
            address(registre),
            abi.encodeCall(registre.grantRole, (admin, multisig)),
            "Registre : la Safe contourne le timelock"
        );
        _ecart(
            t,
            address(registre),
            abi.encodeCall(registre.grantRole, (maj, multisig)),
            "Registre : la Safe contourne le timelock"
        );
        _ecart(
            t,
            address(registre),
            abi.encodeCall(registre.grantRole, (gest, t)),
            "Registre : le timelock ne gere pas les revendeurs"
        );
        _ecart(
            t,
            address(registre),
            abi.encodeCall(registre.grantRole, (admin, address(this))),
            "Registre : role residuel du deployeur"
        );
        _ecart(
            t,
            address(registre),
            abi.encodeCall(registre.grantRole, (maj, address(this))),
            "Registre : role residuel du deployeur"
        );
        _ecart(
            t,
            address(registre),
            abi.encodeCall(registre.grantRole, (gest, address(this))),
            "Registre : role residuel du deployeur"
        );

        _ecart(
            t,
            t,
            abi.encodeCall(timelock.revokeRole, (timelock.PROPOSER_ROLE(), multisig)),
            "Timelock : la Safe ne propose pas"
        );
        _ecart(
            t,
            t,
            abi.encodeCall(timelock.revokeRole, (timelock.CANCELLER_ROLE(), multisig)),
            "Timelock : la Safe n'annule pas"
        );
        _ecart(
            t,
            t,
            abi.encodeCall(timelock.revokeRole, (timelock.EXECUTOR_ROLE(), address(0))),
            "Timelock : execution non ouverte"
        );
        _ecart(
            t,
            t,
            abi.encodeCall(timelock.renounceRole, (timelock.DEFAULT_ADMIN_ROLE(), t)),
            "Timelock : pas auto-administre"
        );
        _ecart(
            t,
            t,
            abi.encodeCall(timelock.grantRole, (timelock.DEFAULT_ADMIN_ROLE(), address(this))),
            "Timelock : role residuel du deployeur"
        );
        _ecart(
            t,
            t,
            abi.encodeCall(timelock.grantRole, (timelock.PROPOSER_ROLE(), address(this))),
            "Timelock : role residuel du deployeur"
        );
        _ecart(
            t,
            t,
            abi.encodeCall(timelock.grantRole, (timelock.CANCELLER_ROLE(), address(this))),
            "Timelock : role residuel du deployeur"
        );

        _ecart(
            multisig,
            address(paymaster),
            abi.encodeCall(paymaster.transferOwnership, (alice)),
            "Paymaster : proprietaire autre que la Safe"
        );

        vm.expectRevert(bytes("Timelock : delai inattendu"));
        this.verifierRoles(d, DELAI + 1, address(this));
    }

    function test_VerificationDeLaSafe() public {
        address[] memory signataires = new address[](3);
        (signataires[0], signataires[1], signataires[2]) = (makeAddr("s1"), makeAddr("s2"), makeAddr("s3"));
        SafeFactice safe = new SafeFactice(signataires, 2);
        Gouvernance.Configuration memory c = Gouvernance.Configuration(signataires, 2, DELAI, 0);
        this.verifierSafe(address(safe), c, address(this));

        vm.expectRevert(bytes("Safe : seuil inattendu"));
        this.verifierSafe(address(safe), Gouvernance.Configuration(signataires, 3, DELAI, 0), address(this));

        address[] memory deux = new address[](2);
        (deux[0], deux[1]) = (signataires[0], signataires[1]);
        vm.expectRevert(bytes("Safe : nombre de signataires inattendu"));
        this.verifierSafe(address(safe), Gouvernance.Configuration(deux, 2, DELAI, 0), address(this));

        address[] memory autres = new address[](3);
        (autres[0], autres[1], autres[2]) = (signataires[0], signataires[1], alice);
        vm.expectRevert(bytes("Safe : signataire manquant"));
        this.verifierSafe(address(safe), Gouvernance.Configuration(autres, 2, DELAI, 0), address(this));

        vm.expectRevert(bytes("Safe : le deployeur est signataire"));
        this.verifierSafe(address(safe), c, signataires[0]);
    }

    function test_DelaiNulRefuseMemeSurTestnet() public {
        address[] memory trois = new address[](3);
        (trois[0], trois[1], trois[2]) = (makeAddr("s1"), makeAddr("s2"), makeAddr("s3"));
        vm.expectRevert(bytes("Gouvernance : delai nul"));
        this.exiger(Gouvernance.Configuration(trois, 2, 0, 0), true);
    }

    function test_TransactionSafeEchoueeSignalee() public {
        SafeFactice safe = new SafeFactice(new address[](0), 0);
        safe.faireEchouer();
        vm.expectRevert(bytes("Safe : transaction echouee"));
        this.executerParLaSafe(address(safe));
    }

    function verifierRoles(Gouvernance.Deploiement memory dep, uint256 delai, address deployeur) external view {
        Gouvernance.verifierRoles(dep, delai, deployeur);
    }

    function verifierSafe(address safe, Gouvernance.Configuration memory c, address deployeur) external view {
        Gouvernance.verifierSafe(safe, c, deployeur);
    }

    function executerParLaSafe(address safe) external {
        Gouvernance.executerParLaSafe(safe, address(registre), "", "");
    }

    /// @dev Applique un écart (appel par `acteur`), vérifie qu'il est refusé, puis revient à
    ///      la configuration conforme.
    function _ecart(address acteur, address cible, bytes memory appel, string memory message) internal {
        uint256 etat = vm.snapshotState();
        vm.prank(acteur);
        (bool ok,) = cible.call(appel);
        assertTrue(ok, message);
        vm.expectRevert(bytes(message));
        this.verifierRoles(d, DELAI, address(this));
        vm.revertToState(etat);
    }

    // ---------------------------------------------------------------------
    // Outils
    // ---------------------------------------------------------------------

    function _programmer(address cible, bytes memory donnees, bytes32 sel) internal {
        vm.prank(multisig);
        timelock.schedule(cible, 0, donnees, bytes32(0), sel, DELAI);
    }

    function _executer(address cible, bytes memory donnees, bytes32 sel) internal {
        vm.prank(quiconque);
        timelock.execute(cible, 0, donnees, bytes32(0), sel);
    }

    function _emettre(address vers, uint256 graine) internal returns (uint256) {
        bytes32 h = ImeiFictif.hmacTest(ImeiFictif.generer(graine));
        if (!registre.hasRole(registre.REVENDEUR(), revendeur)) {
            vm.prank(multisig);
            registre.autoriserRevendeur(revendeur, CLE_REVENDEUR);
        }
        vm.prank(revendeur);
        return registre.emettre(vers, h, CID);
    }

    function _implementation() internal view returns (address) {
        return address(uint160(uint256(vm.load(address(registre), EMPLACEMENT_IMPLEMENTATION))));
    }
}

/// @dev Safe simulée pour les contrôles de `Gouvernance.verifierSafe` et
///      `Gouvernance.executerParLaSafe` (la vraie Safe est testée dans GouvernanceSafe.t.sol).
contract SafeFactice {
    address[] internal proprietaires;
    uint256 internal seuil;
    bool internal echec;

    constructor(address[] memory proprietaires_, uint256 seuil_) {
        proprietaires = proprietaires_;
        seuil = seuil_;
    }

    function faireEchouer() external {
        echec = true;
    }

    function getOwners() external view returns (address[] memory) {
        return proprietaires;
    }

    function getThreshold() external view returns (uint256) {
        return seuil;
    }

    function isOwner(address a) external view returns (bool) {
        for (uint256 i = 0; i < proprietaires.length; i++) {
            if (proprietaires[i] == a) return true;
        }
        return false;
    }

    function execTransaction(
        address,
        uint256,
        bytes calldata,
        uint8,
        uint256,
        uint256,
        uint256,
        address,
        address,
        bytes memory
    ) external view returns (bool) {
        return !echec;
    }
}
