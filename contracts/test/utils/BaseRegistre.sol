// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {RegistreJetons} from "../../src/RegistreJetons.sol";
import {ImeiFictif} from "./ImeiFictif.sol";

/// @notice Déploiement commun aux tests : implémentation + proxy ERC-1967, un revendeur autorisé.
abstract contract BaseRegistre is Test {
    RegistreJetons internal registre;

    address internal administrateur = makeAddr("administrateur");
    address internal gestionnaire = makeAddr("gestionnaire");
    address internal metteurAJour = makeAddr("metteurAJour");
    address internal revendeur = makeAddr("revendeur");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");

    // Clé publique fictive (format non contraint par le contrat, voir décision 0005).
    bytes internal constant CLE_REVENDEUR = hex"04aabbccdd";
    string internal constant CID = "bafybeigdyrztfictifcidattestationchiffree";

    function setUp() public virtual {
        RegistreJetons implementation = new RegistreJetons();
        ERC1967Proxy proxy = new ERC1967Proxy(
            address(implementation),
            abi.encodeCall(RegistreJetons.initialize, (administrateur, gestionnaire, metteurAJour))
        );
        registre = RegistreJetons(address(proxy));

        vm.prank(gestionnaire);
        registre.autoriserRevendeur(revendeur, CLE_REVENDEUR);
    }

    function _hmac(uint256 graine) internal pure returns (bytes32) {
        return ImeiFictif.hmacTest(ImeiFictif.generer(graine));
    }

    function _emettre(address vers, uint256 graine) internal returns (uint256) {
        // Calculer le HMAC avant `vm.prank` : l'appel au précompilé sha256 consommerait le prank.
        bytes32 h = _hmac(graine);
        vm.prank(revendeur);
        return registre.emettre(vers, h, CID);
    }
}
