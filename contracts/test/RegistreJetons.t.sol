// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {IERC721Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {RegistreJetons} from "../src/RegistreJetons.sol";
import {BaseRegistre} from "./utils/BaseRegistre.sol";

contract RegistreJetonsTest is BaseRegistre {
    // ------------------------------------------------------------------
    // Initialisation
    // ------------------------------------------------------------------

    function test_Initialisation() public view {
        assertEq(registre.name(), "Telephone reconditionne");
        assertEq(registre.symbol(), "TELREC");
        assertTrue(registre.hasRole(registre.DEFAULT_ADMIN_ROLE(), administrateur));
        assertTrue(registre.hasRole(registre.GESTIONNAIRE_REVENDEURS(), gestionnaire));
        assertTrue(registre.hasRole(registre.METTEUR_A_JOUR(), metteurAJour));
        assertEq(registre.getRoleAdmin(registre.REVENDEUR()), registre.GESTIONNAIRE_REVENDEURS());
        assertEq(registre.nombreEmis(), 0);
    }

    function test_RefuseUneSecondeInitialisation() public {
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        registre.initialize(alice, alice, alice);
    }

    function test_ImplementationNonInitialisable() public {
        RegistreJetons implementation = new RegistreJetons();
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        implementation.initialize(alice, alice, alice);
    }

    /// @dev Une adresse nulle rendrait un rôle inattribuable : registre inadministrable ou figé.
    function test_InitialisationRefuseLesAdressesNulles() public {
        address implementation = address(new RegistreJetons());
        address[3][3] memory cas = [[address(0), alice, alice], [alice, address(0), alice], [alice, alice, address(0)]];
        for (uint256 i = 0; i < cas.length; i++) {
            vm.expectRevert(RegistreJetons.AdresseNulle.selector);
            new ERC1967Proxy(
                implementation, abi.encodeCall(RegistreJetons.initialize, (cas[i][0], cas[i][1], cas[i][2]))
            );
        }
    }

    function test_EmplacementStockageErc7201() public pure {
        bytes32 attendu = keccak256(abi.encode(uint256(keccak256("phonetokenisor.storage.RegistreJetons")) - 1))
            & ~bytes32(uint256(0xff));
        assertEq(attendu, 0x6d06e754b1da41ed8319e7afd515a0bda7c09529943560691c0be4bb23be9600);
    }

    // ------------------------------------------------------------------
    // Revendeurs
    // ------------------------------------------------------------------

    function test_AutoriserRevendeurEnregistreLaCle() public view {
        assertTrue(registre.hasRole(registre.REVENDEUR(), revendeur));
        assertEq(registre.cleRevendeur(revendeur), CLE_REVENDEUR);
    }

    function test_AutoriserRevendeurEmetEvenement() public {
        vm.expectEmit(address(registre));
        emit RegistreJetons.RevendeurAutorise(bob, hex"0102");
        vm.prank(gestionnaire);
        registre.autoriserRevendeur(bob, hex"0102");
    }

    function test_RenouvelerLaCleDuRevendeur() public {
        vm.prank(gestionnaire);
        registre.autoriserRevendeur(revendeur, hex"0bbb");
        assertEq(registre.cleRevendeur(revendeur), hex"0bbb");
    }

    function test_AutoriserRevendeurReserveAuGestionnaire() public {
        vm.expectRevert(
            abi.encodeWithSelector(
                IAccessControl.AccessControlUnauthorizedAccount.selector, alice, registre.GESTIONNAIRE_REVENDEURS()
            )
        );
        vm.prank(alice);
        registre.autoriserRevendeur(alice, CLE_REVENDEUR);
    }

    function test_AutoriserRevendeurRefuseCleVide() public {
        vm.expectRevert(RegistreJetons.ClePubliqueVide.selector);
        vm.prank(gestionnaire);
        registre.autoriserRevendeur(bob, "");
    }

    function test_AutoriserRevendeurRefuseAdresseNulle() public {
        vm.expectRevert(RegistreJetons.AdresseNulle.selector);
        vm.prank(gestionnaire);
        registre.autoriserRevendeur(address(0), CLE_REVENDEUR);
    }

    function test_GrantRoleRevendeurInterdit() public {
        bytes32 role = registre.REVENDEUR();
        vm.expectRevert(RegistreJetons.PasserParAutoriserRevendeur.selector);
        vm.prank(gestionnaire);
        registre.grantRole(role, bob);
    }

    function test_GrantRoleAutresRolesPermis() public {
        bytes32 role = registre.GESTIONNAIRE_REVENDEURS();
        vm.prank(administrateur);
        registre.grantRole(role, bob);
        assertTrue(registre.hasRole(role, bob));
    }

    function test_RevoquerRevendeurEffaceLaCleEtGardeLesJetons() public {
        uint256 id = _emettre(alice, 1);

        vm.expectEmit(address(registre));
        emit RegistreJetons.RevendeurRevoque(revendeur);
        vm.prank(gestionnaire);
        registre.revoquerRevendeur(revendeur);

        assertFalse(registre.hasRole(registre.REVENDEUR(), revendeur));
        assertEq(registre.cleRevendeur(revendeur).length, 0);
        // Le jeton déjà émis reste valide et désigne toujours son revendeur émetteur.
        assertEq(registre.ownerOf(id), alice);
        assertEq(registre.jeton(id).revendeur, revendeur);

        bytes32 h = _hmac(2);
        vm.expectRevert(
            abi.encodeWithSelector(
                IAccessControl.AccessControlUnauthorizedAccount.selector, revendeur, registre.REVENDEUR()
            )
        );
        vm.prank(revendeur);
        registre.emettre(alice, h, CID);
    }

    function test_RenonciationDuRevendeurEffaceLaCle() public {
        bytes32 role = registre.REVENDEUR();
        vm.prank(revendeur);
        registre.renounceRole(role, revendeur);
        assertEq(registre.cleRevendeur(revendeur).length, 0);
    }

    // ------------------------------------------------------------------
    // Émission
    // ------------------------------------------------------------------

    function test_Emettre() public {
        bytes32 h = _hmac(1);

        vm.expectEmit(address(registre));
        emit RegistreJetons.Emis(1, h, revendeur, alice, CID);
        vm.prank(revendeur);
        uint256 id = registre.emettre(alice, h, CID);

        assertEq(id, 1);
        assertEq(registre.ownerOf(id), alice);
        assertEq(registre.balanceOf(alice), 1);
        assertEq(registre.jetonParHmac(h), id);
        assertEq(registre.nombreEmis(), 1);

        RegistreJetons.Jeton memory j = registre.jeton(id);
        assertEq(j.hmacImei, h);
        assertEq(j.revendeur, revendeur);
        assertEq(uint8(j.statut), uint8(RegistreJetons.Statut.Actif));
        assertEq(j.cid, CID);
        assertEq(registre.tokenURI(id), string.concat("ipfs://", CID));
    }

    function test_EmettreReserveAuRevendeur() public {
        bytes32 h = _hmac(1);
        vm.expectRevert(
            abi.encodeWithSelector(
                IAccessControl.AccessControlUnauthorizedAccount.selector, alice, registre.REVENDEUR()
            )
        );
        vm.prank(alice);
        registre.emettre(alice, h, CID);
    }

    function test_EmettreRefuseUnDoublonDeHmac() public {
        uint256 id = _emettre(alice, 1);
        bytes32 h = _hmac(1);
        vm.expectRevert(abi.encodeWithSelector(RegistreJetons.HmacDejaEmis.selector, h, id));
        vm.prank(revendeur);
        registre.emettre(bob, h, CID);
    }

    function test_EmettreRefuseUnDoublonMemeParUnAutreRevendeur() public {
        _emettre(alice, 1);
        address autre = makeAddr("autreRevendeur");
        vm.prank(gestionnaire);
        registre.autoriserRevendeur(autre, hex"01");
        bytes32 h = _hmac(1);
        vm.expectRevert(abi.encodeWithSelector(RegistreJetons.HmacDejaEmis.selector, h, 1));
        vm.prank(autre);
        registre.emettre(bob, h, CID);
    }

    function test_EmettreRefuseHmacNul() public {
        vm.expectRevert(RegistreJetons.HmacInvalide.selector);
        vm.prank(revendeur);
        registre.emettre(alice, bytes32(0), CID);
    }

    function test_EmettreRefuseCidVide() public {
        bytes32 h = _hmac(1);
        vm.expectRevert(RegistreJetons.CidVide.selector);
        vm.prank(revendeur);
        registre.emettre(alice, h, "");
    }

    function test_EmettreRefuseDestinataireNul() public {
        bytes32 h = _hmac(1);
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721InvalidReceiver.selector, address(0)));
        vm.prank(revendeur);
        registre.emettre(address(0), h, CID);
    }

    function test_EmettreVersUnContratSansOnErc721Received() public {
        // Un compte intelligent sans `onERC721Received` doit pouvoir recevoir son jeton.
        address compte = address(new CompteSansRecepteur());
        uint256 id = _emettre(compte, 1);
        assertEq(registre.ownerOf(id), compte);
    }

    // ------------------------------------------------------------------
    // Transferts
    // ------------------------------------------------------------------

    function test_TransfertEmetTransfere() public {
        uint256 id = _emettre(alice, 1);
        vm.expectEmit(address(registre));
        emit RegistreJetons.Transfere(id, alice, bob);
        vm.prank(alice);
        registre.transferFrom(alice, bob, id);
        assertEq(registre.ownerOf(id), bob);
        // Le revendeur émetteur et le HMAC suivent le jeton.
        assertEq(registre.jeton(id).revendeur, revendeur);
        assertEq(registre.jetonParHmac(_hmac(1)), id);
    }

    function test_TransfertRefuseSiVole() public {
        uint256 id = _emettre(alice, 1);
        vm.startPrank(alice);
        registre.modifierStatut(id, RegistreJetons.Statut.Vole);
        vm.expectRevert(abi.encodeWithSelector(RegistreJetons.JetonNonActif.selector, id, RegistreJetons.Statut.Vole));
        registre.transferFrom(alice, bob, id);
        vm.stopPrank();
    }

    function test_TransfertRefuseSiPerdu() public {
        uint256 id = _emettre(alice, 1);
        vm.startPrank(alice);
        registre.modifierStatut(id, RegistreJetons.Statut.Perdu);
        vm.expectRevert(abi.encodeWithSelector(RegistreJetons.JetonNonActif.selector, id, RegistreJetons.Statut.Perdu));
        registre.safeTransferFrom(alice, bob, id);
        vm.stopPrank();
    }

    function test_TransfertRefuseSiVoleMemeParUnOperateurApprouve() public {
        uint256 id = _emettre(alice, 1);
        vm.startPrank(alice);
        registre.approve(bob, id);
        registre.modifierStatut(id, RegistreJetons.Statut.Vole);
        vm.stopPrank();
        vm.expectRevert(abi.encodeWithSelector(RegistreJetons.JetonNonActif.selector, id, RegistreJetons.Statut.Vole));
        vm.prank(bob);
        registre.transferFrom(alice, bob, id);
    }

    function test_TransfertRedevientPossibleApresRetourActif() public {
        uint256 id = _emettre(alice, 1);
        vm.startPrank(alice);
        registre.modifierStatut(id, RegistreJetons.Statut.Vole);
        registre.modifierStatut(id, RegistreJetons.Statut.Actif);
        registre.transferFrom(alice, bob, id);
        vm.stopPrank();
        assertEq(registre.ownerOf(id), bob);
    }

    // ------------------------------------------------------------------
    // Statut
    // ------------------------------------------------------------------

    function test_ModifierStatutEmetEvenement() public {
        uint256 id = _emettre(alice, 1);
        vm.expectEmit(address(registre));
        emit RegistreJetons.StatutModifie(id, RegistreJetons.Statut.Actif, RegistreJetons.Statut.Vole);
        vm.prank(alice);
        registre.modifierStatut(id, RegistreJetons.Statut.Vole);
        assertEq(uint8(registre.jeton(id).statut), uint8(RegistreJetons.Statut.Vole));
    }

    function test_ModifierStatutReserveAuDetenteur() public {
        uint256 id = _emettre(alice, 1);
        address[4] memory intrus = [bob, revendeur, administrateur, gestionnaire];
        for (uint256 i = 0; i < intrus.length; i++) {
            vm.expectRevert(abi.encodeWithSelector(RegistreJetons.NonDetenteur.selector, id, intrus[i]));
            vm.prank(intrus[i]);
            registre.modifierStatut(id, RegistreJetons.Statut.Vole);
        }
    }

    function test_ModifierStatutRefuseOperateurApprouve() public {
        uint256 id = _emettre(alice, 1);
        vm.prank(alice);
        registre.setApprovalForAll(bob, true);
        vm.expectRevert(abi.encodeWithSelector(RegistreJetons.NonDetenteur.selector, id, bob));
        vm.prank(bob);
        registre.modifierStatut(id, RegistreJetons.Statut.Vole);
    }

    function test_ModifierStatutRefuseStatutInchange() public {
        uint256 id = _emettre(alice, 1);
        vm.expectRevert(abi.encodeWithSelector(RegistreJetons.StatutInchange.selector, id, RegistreJetons.Statut.Actif));
        vm.prank(alice);
        registre.modifierStatut(id, RegistreJetons.Statut.Actif);
    }

    function test_ModifierStatutJetonInexistant() public {
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721NonexistentToken.selector, 42));
        vm.prank(alice);
        registre.modifierStatut(42, RegistreJetons.Statut.Vole);
    }

    function test_ToutesLesTransitionsSontPermises() public {
        uint256 id = _emettre(alice, 1);
        RegistreJetons.Statut A = RegistreJetons.Statut.Actif;
        RegistreJetons.Statut V = RegistreJetons.Statut.Vole;
        RegistreJetons.Statut P = RegistreJetons.Statut.Perdu;
        RegistreJetons.Statut[6] memory suite = [V, A, P, A, P, V];
        vm.startPrank(alice);
        for (uint256 i = 0; i < suite.length; i++) {
            registre.modifierStatut(id, suite[i]);
            assertEq(uint8(registre.jeton(id).statut), uint8(suite[i]));
        }
        registre.modifierStatut(id, P); // volé -> perdu
        vm.stopPrank();
    }

    function test_StatutNeSePerdPasAuTransfert() public {
        uint256 id = _emettre(alice, 1);
        vm.prank(alice);
        registre.transferFrom(alice, bob, id);
        vm.prank(bob);
        registre.modifierStatut(id, RegistreJetons.Statut.Vole);
        // L'ancien détenteur ne peut plus agir.
        vm.expectRevert(abi.encodeWithSelector(RegistreJetons.NonDetenteur.selector, id, alice));
        vm.prank(alice);
        registre.modifierStatut(id, RegistreJetons.Statut.Actif);
    }

    // ------------------------------------------------------------------
    // Destruction
    // ------------------------------------------------------------------

    function test_DetruireLibereLeHmac() public {
        uint256 id = _emettre(alice, 1);
        bytes32 h = _hmac(1);

        vm.expectEmit(address(registre));
        emit RegistreJetons.Detruit(id, h);
        vm.prank(alice);
        registre.detruire(id);

        assertEq(registre.jetonParHmac(h), 0);
        assertEq(registre.balanceOf(alice), 0);
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721NonexistentToken.selector, id));
        registre.jeton(id);

        // Réémission possible, sous un nouvel identifiant.
        uint256 id2 = _emettre(bob, 1);
        assertEq(id2, id + 1);
        assertEq(registre.jetonParHmac(h), id2);
    }

    function test_DetruireReserveAuDetenteur() public {
        uint256 id = _emettre(alice, 1);
        vm.prank(alice);
        registre.setApprovalForAll(bob, true);
        vm.expectRevert(abi.encodeWithSelector(RegistreJetons.NonDetenteur.selector, id, bob));
        vm.prank(bob);
        registre.detruire(id);
        vm.expectRevert(abi.encodeWithSelector(RegistreJetons.NonDetenteur.selector, id, revendeur));
        vm.prank(revendeur);
        registre.detruire(id);
    }

    function test_DetruireRefuseSiVole() public {
        uint256 id = _emettre(alice, 1);
        vm.startPrank(alice);
        registre.modifierStatut(id, RegistreJetons.Statut.Vole);
        vm.expectRevert(abi.encodeWithSelector(RegistreJetons.JetonNonActif.selector, id, RegistreJetons.Statut.Vole));
        registre.detruire(id);
        vm.stopPrank();
        // Le HMAC reste réservé : impossible de « blanchir » le téléphone par une réémission.
        bytes32 h = _hmac(1);
        vm.expectRevert(abi.encodeWithSelector(RegistreJetons.HmacDejaEmis.selector, h, id));
        vm.prank(revendeur);
        registre.emettre(bob, h, CID);
    }

    // ------------------------------------------------------------------
    // Interfaces
    // ------------------------------------------------------------------

    function test_SupportsInterface() public view {
        assertTrue(registre.supportsInterface(0x80ac58cd)); // ERC-721
        assertTrue(registre.supportsInterface(0x5b5e139f)); // ERC-721 Metadata
        assertTrue(registre.supportsInterface(type(IAccessControl).interfaceId));
        assertTrue(registre.supportsInterface(0x01ffc9a7)); // ERC-165
        assertFalse(registre.supportsInterface(0xffffffff));
    }
}

/// @dev Contrat qui n'implémente pas IERC721Receiver.
contract CompteSansRecepteur {}
