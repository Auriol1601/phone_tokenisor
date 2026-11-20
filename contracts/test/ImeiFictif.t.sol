// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ImeiFictif} from "./utils/ImeiFictif.sol";

contract ImeiFictifTest is Test {
    // Vecteurs calculés hors chaîne (Python : hmac.new(pepper, imei.encode(), sha256)).
    function test_VecteursDeReference() public pure {
        assertEq(_luhn("00123456789012"), "8");
        assertEq(_luhn("00000000000000"), "0");
        assertEq(_luhn("00999999999999"), "2");

        assertEq(
            ImeiFictif.hmacTest("001234567890128"), 0x8cea4dc3e62352d079e0b1a4d787c9c1c4b486201c069cf309a8f3a55e6582bc
        );
        assertEq(
            ImeiFictif.hmacTest("000000000000000"), 0x738f3c0eaae39338142e39d6275b2c831cbd5a5b39c16484e96aadbb1a58abe4
        );
        assertEq(
            ImeiFictif.hmacTest("009999999999992"), 0xe5d5bbafb9d6d4d44a53340b0c35e8e7aaf10c603cd797230c6da65778866fca
        );
    }

    // RFC 4231, cas de test 2 : vérifie l'implémentation HMAC indépendamment du pepper.
    function test_Rfc4231Cas2() public pure {
        assertEq(
            ImeiFictif.hmacSha256("Jefe", "what do ya want for nothing?"),
            0x5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843
        );
    }

    function test_DetecteUneErreurDeSaisie() public pure {
        assertTrue(ImeiFictif.estValide("001234567890128"));
        assertFalse(ImeiFictif.estValide("001234567890127")); // mauvais contrôle
        assertFalse(ImeiFictif.estValide("001234568790128")); // transposition 78 -> 87
        // Limite connue de Luhn : la transposition 90 <-> 09 n'est pas détectée.
        assertTrue(ImeiFictif.estValide("001234567809128"));
        assertFalse(ImeiFictif.estValide("00123456789012")); // trop court
        assertFalse(ImeiFictif.estValide("00123456789012A")); // non numérique
    }

    function testFuzz_GenereDesImeiValidesEtFictifs(uint256 graine) public pure {
        string memory imei = ImeiFictif.generer(graine);
        bytes memory b = bytes(imei);
        assertEq(b.length, 15);
        assertEq(b[0], bytes1("0"));
        assertEq(b[1], bytes1("0"));
        assertTrue(ImeiFictif.estValide(imei));
    }

    function testFuzz_UnChiffreModifieEstDetecte(uint256 graine, uint8 position, uint8 delta) public pure {
        bytes memory b = bytes(ImeiFictif.generer(graine));
        uint256 p = bound(position, 0, 14);
        uint8 d = uint8(bound(delta, 1, 9));
        b[p] = bytes1(uint8(48 + ((uint8(b[p]) - 48 + d) % 10)));
        assertFalse(ImeiFictif.estValide(string(b)));
    }

    function testFuzz_HmacDistinctsPourImeiDistincts(uint256 a, uint256 b) public pure {
        string memory imeiA = ImeiFictif.generer(a);
        string memory imeiB = ImeiFictif.generer(b);
        vm.assume(keccak256(bytes(imeiA)) != keccak256(bytes(imeiB)));
        assertTrue(ImeiFictif.hmacTest(imeiA) != ImeiFictif.hmacTest(imeiB));
    }

    /// @notice Vecteur partagé avec le service de consultation (SoftHSM2) et OpenSSL :
    ///         services/consultation/test/vecteur.ts (décision 0013).
    function test_VecteurPartageAvecLeServiceDeConsultation() public pure {
        assertTrue(ImeiFictif.estValide("002611200000018"));
        assertEq(
            ImeiFictif.hmacTest("002611200000018"), 0xaa4e693d73dc8062635a5ded932f60c02187f3e070dc34fe056d0f714c39c8b1
        );
    }

    function _luhn(string memory corps) private pure returns (bytes1) {
        return ImeiFictif.chiffreLuhn(bytes(corps));
    }
}
