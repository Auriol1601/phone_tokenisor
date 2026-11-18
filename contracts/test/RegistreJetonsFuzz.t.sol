// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {RegistreJetons} from "../src/RegistreJetons.sol";
import {BaseRegistre} from "./utils/BaseRegistre.sol";
import {ImeiFictif} from "./utils/ImeiFictif.sol";

contract RegistreJetonsFuzzTest is BaseRegistre {
    function _destinataireValide(address a) internal view {
        vm.assume(a != address(0) && a.code.length == 0);
    }

    function testFuzz_EmissionUniqueParImei(uint256 graine, address a, address b) public {
        _destinataireValide(a);
        _destinataireValide(b);
        bytes32 h = _hmac(graine);
        vm.prank(revendeur);
        uint256 id = registre.emettre(a, h, CID);
        assertEq(registre.jetonParHmac(h), id);

        vm.expectRevert(abi.encodeWithSelector(RegistreJetons.HmacDejaEmis.selector, h, id));
        vm.prank(revendeur);
        registre.emettre(b, h, CID);
    }

    function testFuzz_ImeiDistinctsJetonsDistincts(uint256 g1, uint256 g2) public {
        string memory i1 = ImeiFictif.generer(g1);
        string memory i2 = ImeiFictif.generer(g2);
        vm.assume(keccak256(bytes(i1)) != keccak256(bytes(i2)));
        uint256 id1 = _emettre(alice, g1);
        uint256 id2 = _emettre(bob, g2);
        assertTrue(id1 != id2);
        assertEq(registre.ownerOf(id1), alice);
        assertEq(registre.ownerOf(id2), bob);
    }

    function testFuzz_SeulLeRevendeurEmet(address appelant, bytes32 h) public {
        vm.assume(appelant != revendeur && h != bytes32(0));
        vm.prank(appelant);
        vm.expectRevert();
        registre.emettre(alice, h, CID);
    }

    function testFuzz_SeulLeDetenteurModifieLeStatut(address appelant, uint8 s) public {
        vm.assume(appelant != alice);
        RegistreJetons.Statut nouveau = RegistreJetons.Statut(bound(s, 1, 2));
        uint256 id = _emettre(alice, 1);
        vm.expectRevert(abi.encodeWithSelector(RegistreJetons.NonDetenteur.selector, id, appelant));
        vm.prank(appelant);
        registre.modifierStatut(id, nouveau);
    }

    function testFuzz_TransitionsEtTransferts(uint8[8] memory suite, address vers) public {
        _destinataireValide(vers);
        vm.assume(vers != alice);
        uint256 id = _emettre(alice, 7);

        vm.startPrank(alice);
        for (uint256 i = 0; i < suite.length; i++) {
            RegistreJetons.Statut cible = RegistreJetons.Statut(bound(suite[i], 0, 2));
            RegistreJetons.Statut courant = registre.jeton(id).statut;
            if (cible == courant) {
                vm.expectRevert(abi.encodeWithSelector(RegistreJetons.StatutInchange.selector, id, courant));
            }
            registre.modifierStatut(id, cible);
        }

        RegistreJetons.Statut fin = registre.jeton(id).statut;
        if (fin != RegistreJetons.Statut.Actif) {
            vm.expectRevert(abi.encodeWithSelector(RegistreJetons.JetonNonActif.selector, id, fin));
        }
        registre.transferFrom(alice, vers, id);
        vm.stopPrank();

        assertEq(registre.ownerOf(id), fin == RegistreJetons.Statut.Actif ? vers : alice);
    }

    function testFuzz_CidConserve(string calldata cid) public {
        vm.assume(bytes(cid).length > 0);
        bytes32 h = _hmac(3);
        vm.prank(revendeur);
        uint256 id = registre.emettre(alice, h, cid);
        assertEq(registre.jeton(id).cid, cid);
    }

    function testFuzz_DestructionPuisReemission(uint256 graine) public {
        uint256 id = _emettre(alice, graine);
        vm.prank(alice);
        registre.detruire(id);
        uint256 id2 = _emettre(bob, graine);
        assertGt(id2, id);
        assertEq(registre.jetonParHmac(_hmac(graine)), id2);
    }
}

/// @dev Acteur aléatoire pour les tests d'invariants.
contract Manipulateur is Test {
    RegistreJetons public registre;
    address public revendeur;
    address[] public acteurs;
    bytes32[] public hmacs;

    constructor(RegistreJetons r, address rev) {
        registre = r;
        revendeur = rev;
        for (uint256 i = 0; i < 4; i++) {
            acteurs.push(makeAddr(string(abi.encodePacked("acteur", i))));
        }
    }

    function nombreHmacs() external view returns (uint256) {
        return hmacs.length;
    }

    function _acteur(uint256 i) internal view returns (address) {
        return acteurs[i % acteurs.length];
    }

    function emettre(uint256 graine, uint256 a) external {
        bytes32 h = ImeiFictif.hmacTest(ImeiFictif.generer(graine % 32)); // collisions voulues
        vm.prank(revendeur);
        try registre.emettre(_acteur(a), h, "cid") {
            hmacs.push(h);
        } catch {}
    }

    function transferer(uint256 id, uint256 vers) external {
        id = bound(id, 1, registre.nombreEmis() + 1);
        try registre.ownerOf(id) returns (address de) {
            vm.prank(de);
            try registre.transferFrom(de, _acteur(vers), id) {} catch {}
        } catch {}
    }

    function modifierStatut(uint256 id, uint8 s) external {
        id = bound(id, 1, registre.nombreEmis() + 1);
        try registre.ownerOf(id) returns (address de) {
            vm.prank(de);
            try registre.modifierStatut(id, RegistreJetons.Statut(s % 3)) {} catch {}
        } catch {}
    }

    function detruire(uint256 id) external {
        id = bound(id, 1, registre.nombreEmis() + 1);
        try registre.ownerOf(id) returns (address de) {
            vm.prank(de);
            try registre.detruire(id) {} catch {}
        } catch {}
    }
}

contract RegistreJetonsInvariantTest is BaseRegistre {
    Manipulateur internal manipulateur;

    function setUp() public override {
        super.setUp();
        manipulateur = new Manipulateur(registre, revendeur);
        targetContract(address(manipulateur));
    }

    /// Chaque HMAC enregistré pointe vers un jeton existant qui porte ce même HMAC.
    function invariant_IndexHmacCoherent() public view {
        uint256 n = manipulateur.nombreHmacs();
        for (uint256 i = 0; i < n; i++) {
            bytes32 h = manipulateur.hmacs(i);
            uint256 id = registre.jetonParHmac(h);
            if (id != 0) {
                assertEq(registre.jeton(id).hmacImei, h);
            }
        }
    }

    /// Chaque jeton existant est indexé par son HMAC (au plus un jeton vivant par HMAC).
    function invariant_UnSeulJetonVivantParHmac() public view {
        uint256 total = registre.nombreEmis();
        for (uint256 id = 1; id <= total; id++) {
            try registre.jeton(id) returns (RegistreJetons.Jeton memory j) {
                assertEq(registre.jetonParHmac(j.hmacImei), id);
                assertEq(j.revendeur, revendeur);
            } catch {}
        }
    }
}
