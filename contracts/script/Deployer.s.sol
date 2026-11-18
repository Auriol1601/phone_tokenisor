// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {RegistreJetons} from "../src/RegistreJetons.sol";

/// @notice Déploie l'implémentation et le proxy UUPS du registre.
/// @dev Réservé au testnet (Arbitrum Sepolia) en phase 1. Le déploiement sur Arbitrum One
///      exige l'acceptation de la décision 0005, avec METTEUR_A_JOUR confié à un timelock
///      piloté par une multisignature.
///
///      Variables d'environnement facultatives (par défaut : l'adresse qui déploie) :
///      ADMINISTRATEUR, GESTIONNAIRE_REVENDEURS, METTEUR_A_JOUR.
contract Deployer is Script {
    function run() external returns (RegistreJetons registre) {
        require(block.chainid != 42161, "Arbitrum One interdit tant que 0005 n'est pas accepte");

        vm.startBroadcast();
        address deployeur = msg.sender;
        address administrateur = vm.envOr("ADMINISTRATEUR", deployeur);
        address gestionnaire = vm.envOr("GESTIONNAIRE_REVENDEURS", deployeur);
        address metteurAJour = vm.envOr("METTEUR_A_JOUR", deployeur);

        RegistreJetons implementation = new RegistreJetons();
        ERC1967Proxy proxy = new ERC1967Proxy(
            address(implementation),
            abi.encodeCall(RegistreJetons.initialize, (administrateur, gestionnaire, metteurAJour))
        );
        vm.stopBroadcast();

        registre = RegistreJetons(address(proxy));
        console.log("Implementation :", address(implementation));
        console.log("Registre (proxy) :", address(proxy));
    }
}
