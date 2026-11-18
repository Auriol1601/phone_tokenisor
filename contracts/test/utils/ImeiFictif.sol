// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

/// @title Générateur d'IMEI fictifs et HMAC de test
/// @notice Données exclusivement fictives (constitution, art. 7 règle 7) :
///         - les IMEI commencent par « 00 », identifiant d'organisme réservé aux IMEI de
///           test ; les 12 chiffres suivants sont pseudo-aléatoires ; le 15e est le
///           chiffre de contrôle de Luhn ;
///         - le pepper est une valeur de test publique, jamais utilisée en production.
///         Convention de normalisation (décision 0005) : le HMAC porte sur les 15 chiffres
///         de l'IMEI en ASCII, sans séparateur.
library ImeiFictif {
    bytes internal constant PEPPER_TEST = "pepper-de-test-phase-1-NE-PAS-UTILISER-EN-PRODUCTION";

    /// @notice IMEI fictif de 15 chiffres, déterministe pour une graine donnée.
    function generer(uint256 graine) internal pure returns (string memory) {
        bytes memory corps = new bytes(14);
        corps[0] = "0";
        corps[1] = "0";
        uint256 alea = uint256(keccak256(abi.encode("imei-fictif", graine)));
        for (uint256 i = 2; i < 14; i++) {
            corps[i] = bytes1(uint8(48 + (alea % 10)));
            alea /= 10;
        }
        return string.concat(string(corps), string(abi.encodePacked(chiffreLuhn(corps))));
    }

    /// @notice Chiffre de contrôle de Luhn des 14 premiers chiffres, en ASCII.
    function chiffreLuhn(bytes memory corps14) internal pure returns (bytes1) {
        require(corps14.length == 14, "14 chiffres attendus");
        uint256 somme;
        for (uint256 i = 0; i < 14; i++) {
            uint256 n = uint8(corps14[13 - i]) - 48;
            require(n <= 9, "chiffre attendu");
            if (i % 2 == 0) {
                n *= 2;
                if (n > 9) n -= 9;
            }
            somme += n;
        }
        return bytes1(uint8(48 + (10 - (somme % 10)) % 10));
    }

    /// @notice Vrai si la chaîne compte 15 chiffres et un chiffre de Luhn valide.
    function estValide(string memory imei) internal pure returns (bool) {
        bytes memory b = bytes(imei);
        if (b.length != 15) return false;
        bytes memory corps = new bytes(14);
        for (uint256 i = 0; i < 15; i++) {
            if (uint8(b[i]) < 48 || uint8(b[i]) > 57) return false;
            if (i < 14) corps[i] = b[i];
        }
        return chiffreLuhn(corps) == b[14];
    }

    /// @notice HMAC-SHA-256(PEPPER_TEST, imei), comme le calculerait le service de consultation.
    function hmacTest(string memory imei) internal pure returns (bytes32) {
        return hmacSha256(PEPPER_TEST, bytes(imei));
    }

    /// @notice HMAC-SHA-256 (RFC 2104), pour les tests uniquement.
    function hmacSha256(bytes memory cle, bytes memory message) internal pure returns (bytes32) {
        if (cle.length > 64) cle = abi.encodePacked(sha256(cle));
        bytes memory ipad = new bytes(64);
        bytes memory opad = new bytes(64);
        for (uint256 i = 0; i < 64; i++) {
            bytes1 k = i < cle.length ? cle[i] : bytes1(0);
            ipad[i] = k ^ 0x36;
            opad[i] = k ^ 0x5c;
        }
        return sha256(abi.encodePacked(opad, sha256(abi.encodePacked(ipad, message))));
    }
}
