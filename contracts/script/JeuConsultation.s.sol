// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {console} from "forge-std/Script.sol";
import {Vm} from "forge-std/Vm.sol";
import {RegistreJetons} from "../src/RegistreJetons.sol";
import {ScriptEditeur} from "./utils/ScriptEditeur.sol";
import {ImeiFictif} from "../test/utils/ImeiFictif.sol";

/// @notice Jeu de données pour la consultation par IMEI (décision 0013) : trois jetons
///         d'IMEI fictifs **connus** sur le testnet, un par statut, et un IMEI non tokénisé.
///         Écrit `deployments/consultation-<chainId>.json` (IMEI fictifs, données publiques).
/// @dev Données fictives (art. 7 règle 7), HMAC par le pepper de test public, comme le
///      service de consultation configuré avec `--pepper-de-test`. Un revendeur et un
///      détenteur jetables (adresses classiques) ; le revendeur est révoqué à la fin.
///      À lancer avec `--slow`.
contract JeuConsultation is ScriptEditeur {
    bytes internal constant CLE_PUBLIQUE_FICTIVE = hex"04f1c71f";
    string internal constant CID_FICTIF = "bafkreifictifattestationchiffreephase1";

    function run() external {
        require(block.chainid != 42161, "Arbitrum One interdit en phase 1");
        string memory chemin = string.concat("deployments/", vm.toString(block.chainid), ".json");
        RegistreJetons registre = RegistreJetons(vm.envOr("REGISTRE", vm.parseJsonAddress(vm.readFile(chemin), ".registre")));

        vm.startBroadcast();
        address administrateur = msg.sender;
        vm.stopBroadcast();
        require(administrateur != DEFAULT_SENDER, "Indiquer --sender <adresse du compte>");

        // IMEI fictifs fixes : 00 26112 0000 00N + chiffre de Luhn.
        string[4] memory imeis =
            [_imei("00261120000001"), _imei("00261120000002"), _imei("00261120000003"), _imei("00261120000004")];
        for (uint256 i; i < 4; i++) {
            require(registre.jetonParHmac(ImeiFictif.hmacTest(imeis[i])) == 0, "IMEI deja tokenise");
        }

        Vm.Wallet memory revendeur = vm.createWallet(vm.randomUint(), "revendeur");
        Vm.Wallet memory detenteur = vm.createWallet(vm.randomUint(), "detenteur");

        vm.startBroadcast();
        payable(revendeur.addr).transfer(vm.envOr("FINANCEMENT", uint256(0.0001 ether)));
        payable(detenteur.addr).transfer(vm.envOr("FINANCEMENT_DETENTEUR", uint256(0.00004 ether)));
        _commeGestionnaire(registre, msg.sender, abi.encodeCall(RegistreJetons.autoriserRevendeur, (revendeur.addr, CLE_PUBLIQUE_FICTIVE)));
        vm.stopBroadcast();

        uint256[3] memory ids;
        vm.startBroadcast(revendeur.privateKey);
        for (uint256 i; i < 3; i++) {
            ids[i] = registre.emettre(detenteur.addr, ImeiFictif.hmacTest(imeis[i]), CID_FICTIF);
        }
        vm.stopBroadcast();

        vm.startBroadcast(detenteur.privateKey);
        registre.modifierStatut(ids[1], RegistreJetons.Statut.Vole);
        registre.modifierStatut(ids[2], RegistreJetons.Statut.Perdu);
        vm.stopBroadcast();

        vm.startBroadcast();
        _commeGestionnaire(registre, msg.sender, abi.encodeCall(RegistreJetons.revoquerRevendeur, (revendeur.addr)));
        vm.stopBroadcast();

        string memory o = "jeu";
        vm.serializeUint(o, "chainId", block.chainid);
        vm.serializeAddress(o, "registre", address(registre));
        vm.serializeString(o, "imeiActif", imeis[0]);
        vm.serializeUint(o, "idActif", ids[0]);
        vm.serializeString(o, "imeiVole", imeis[1]);
        vm.serializeUint(o, "idVole", ids[1]);
        vm.serializeString(o, "imeiPerdu", imeis[2]);
        vm.serializeUint(o, "idPerdu", ids[2]);
        string memory sortie = vm.serializeString(o, "imeiNonTokenise", imeis[3]);
        vm.writeJson(sortie, string.concat("deployments/consultation-", vm.toString(block.chainid), ".json"));

        for (uint256 i; i < 3; i++) {
            console.log(imeis[i], "-> jeton", ids[i]);
        }
        console.log(imeis[3], "-> non tokenise");
    }

    function _imei(string memory corps14) internal pure returns (string memory) {
        return string.concat(corps14, string(abi.encodePacked(ImeiFictif.chiffreLuhn(bytes(corps14)))));
    }
}
