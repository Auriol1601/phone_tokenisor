// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {VmSafe} from "forge-std/Vm.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {RegistreJetons} from "../src/RegistreJetons.sol";

/// @notice Déploie l'implémentation et le proxy UUPS du registre.
/// @dev Réservé au testnet (Arbitrum Sepolia) en phase 1. Le déploiement sur Arbitrum One
///      exige l'acceptation de la décision 0005, avec METTEUR_A_JOUR confié à un timelock
///      piloté par une multisignature.
///
///      Variables d'environnement facultatives (par défaut : l'adresse qui déploie) :
///      ADMINISTRATEUR, GESTIONNAIRE_REVENDEURS, METTEUR_A_JOUR.
///
///      Lors d'une diffusion réelle (`--broadcast`), les adresses sont consignées dans
///      `deployments/<chainId>.json`.
contract Deployer is Script {
    function run() external returns (RegistreJetons registre) {
        require(block.chainid != 42161, "Arbitrum One interdit tant que 0005 n'est pas accepte");

        vm.startBroadcast();
        address deployeur = msg.sender;
        // Sans `--sender`, `msg.sender` vaut l'expéditeur fictif de Foundry même quand la
        // transaction est signée par `--account` : les rôles iraient à une adresse que
        // personne ne contrôle (erreur commise lors du premier déploiement sur Sepolia).
        require(deployeur != DEFAULT_SENDER, "Indiquer --sender <adresse du compte>");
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

        if (vm.isContext(VmSafe.ForgeContext.ScriptBroadcast)) {
            _consigner(address(proxy), address(implementation), deployeur, administrateur, gestionnaire, metteurAJour);
        }
    }

    /// @dev Écrit `deployments/<chainId>.json`. Les hachages de transaction se lisent dans
    ///      `broadcast/Deployer.s.sol/<chainId>/run-latest.json`.
    function _consigner(
        address proxy,
        address implementation,
        address deployeur,
        address administrateur,
        address gestionnaire,
        address metteurAJour
    ) private {
        string memory o = "deploiement";
        vm.serializeUint(o, "chainId", block.chainid);
        vm.serializeUint(o, "horodatage", block.timestamp);
        vm.serializeAddress(o, "registre", proxy);
        vm.serializeAddress(o, "implementation", implementation);
        vm.serializeAddress(o, "deployeur", deployeur);
        vm.serializeAddress(o, "administrateur", administrateur);
        vm.serializeAddress(o, "gestionnaireRevendeurs", gestionnaire);
        string memory json = vm.serializeAddress(o, "metteurAJour", metteurAJour);
        string memory chemin = string.concat("deployments/", vm.toString(block.chainid), ".json");
        vm.writeJson(json, chemin);
        console.log("Adresses consignees dans", chemin);
    }
}
