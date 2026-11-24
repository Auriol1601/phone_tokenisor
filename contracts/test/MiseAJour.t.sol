// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {RegistreJetons} from "../src/RegistreJetons.sol";
import {BaseRegistre} from "./utils/BaseRegistre.sol";

/// @dev Version fictive pour tester la mise à jour UUPS.
contract RegistreJetonsV2 is RegistreJetons {
    function version() external pure returns (string memory) {
        return "2";
    }
}

contract MiseAJourTest is BaseRegistre {
    bytes32 internal constant EMPLACEMENT_IMPLEMENTATION =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    function test_MiseAJourConserveLesDonnees() public {
        uint256 id = _emettre(alice, 1);
        vm.prank(alice);
        registre.modifierStatut(id, RegistreJetons.Statut.Perdu);

        RegistreJetonsV2 v2 = new RegistreJetonsV2();
        vm.prank(metteurAJour);
        registre.upgradeToAndCall(address(v2), "");

        assertEq(address(uint160(uint256(vm.load(address(registre), EMPLACEMENT_IMPLEMENTATION)))), address(v2));
        assertEq(RegistreJetonsV2(address(registre)).version(), "2");
        assertEq(registre.ownerOf(id), alice);
        assertEq(registre.jetonParHmac(_hmac(1)), id);
        assertEq(uint8(registre.jeton(id).statut), uint8(RegistreJetons.Statut.Perdu));
        assertEq(registre.cleRevendeur(revendeur), CLE_REVENDEUR);
        assertEq(registre.nombreEmis(), 1);
    }

    function test_MiseAJourReserveAuMetteurAJour() public {
        RegistreJetonsV2 v2 = new RegistreJetonsV2();
        address[3] memory intrus = [administrateur, gestionnaire, alice];
        for (uint256 i = 0; i < intrus.length; i++) {
            vm.expectRevert(
                abi.encodeWithSelector(
                    IAccessControl.AccessControlUnauthorizedAccount.selector, intrus[i], registre.METTEUR_A_JOUR()
                )
            );
            vm.prank(intrus[i]);
            registre.upgradeToAndCall(address(v2), "");
        }
    }

    function test_GelParRenonciationAuRole() public {
        // Le gel (phase 4) : plus personne ne détient METTEUR_A_JOUR.
        bytes32 role = registre.METTEUR_A_JOUR();
        vm.prank(metteurAJour);
        registre.renounceRole(role, metteurAJour);

        RegistreJetonsV2 v2 = new RegistreJetonsV2();
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, metteurAJour, role)
        );
        vm.prank(metteurAJour);
        registre.upgradeToAndCall(address(v2), "");

        // Irréversible : l'administrateur des rôles ne peut pas le réattribuer (décision 0005).
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, administrateur, role)
        );
        vm.prank(administrateur);
        registre.grantRole(role, metteurAJour);
    }

    function test_MetteurAJourAutoAdministre() public {
        bytes32 role = registre.METTEUR_A_JOUR();
        assertEq(registre.getRoleAdmin(role), role);
        // Les autres rôles gardent leur administrateur.
        assertEq(registre.getRoleAdmin(registre.GESTIONNAIRE_REVENDEURS()), registre.DEFAULT_ADMIN_ROLE());

        // DEFAULT_ADMIN_ROLE ne peut ni attribuer ni retirer METTEUR_A_JOUR…
        vm.startPrank(administrateur);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, administrateur, role)
        );
        registre.grantRole(role, administrateur);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, administrateur, role)
        );
        registre.revokeRole(role, metteurAJour);
        vm.stopPrank();

        // … seul son détenteur le transmet (en production : une opération du timelock).
        address successeur = makeAddr("successeur");
        vm.startPrank(metteurAJour);
        registre.grantRole(role, successeur);
        registre.renounceRole(role, metteurAJour);
        vm.stopPrank();
        assertTrue(registre.hasRole(role, successeur));
        assertFalse(registre.hasRole(role, metteurAJour));
    }
}
