// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {VmSafe} from "forge-std/Vm.sol";
import {IEntryPoint} from "@openzeppelin/contracts/interfaces/IERC4337.sol";
import {PaymasterRegistre} from "../src/PaymasterRegistre.sol";

/// @notice Déploie le paymaster de l'éditeur pour le registre déjà déployé, et l'alimente.
/// @dev Réservé au testnet (Arbitrum Sepolia) en phase 1.
///
///      Variables d'environnement facultatives :
///      - REGISTRE : adresse du registre (par défaut, lue dans `deployments/<chainId>.json`) ;
///      - SIGNATAIRE_SPONSOR : clé du service de sponsoring (par défaut, l'adresse qui
///        déploie ; en production, une clé non exportable du service) ;
///      - DEPOT : ETH versé au dépôt du paymaster auprès du point d'entrée, en wei
///        (défaut 0,003 ETH).
///
///      Lors d'une diffusion réelle, l'adresse est ajoutée à `deployments/<chainId>.json`.
contract DeployerPaymaster is Script {
    /// @dev Point d'entrée v0.7, celui du module Safe 4337 v0.3.0 (décision 0007).
    IEntryPoint internal constant ENTRY_POINT_V07 = IEntryPoint(0x0000000071727De22E5E9d8BAf0edAc6f37da032);

    function run() external returns (PaymasterRegistre paymaster) {
        require(block.chainid != 42161, "Arbitrum One interdit en phase 1");
        string memory chemin = string.concat("deployments/", vm.toString(block.chainid), ".json");
        string memory existant = vm.readFile(chemin);
        address registre = vm.envOr("REGISTRE", vm.parseJsonAddress(existant, ".registre"));
        uint256 depot = vm.envOr("DEPOT", uint256(0.003 ether));

        vm.startBroadcast();
        address deployeur = msg.sender;
        require(deployeur != DEFAULT_SENDER, "Indiquer --sender <adresse du compte>");
        address signataire = vm.envOr("SIGNATAIRE_SPONSOR", deployeur);
        paymaster = new PaymasterRegistre(ENTRY_POINT_V07, registre, signataire, deployeur);
        paymaster.deposer{value: depot}();
        vm.stopBroadcast();

        console.log("Paymaster      :", address(paymaster));
        console.log("Signataire     :", signataire);
        console.log("Depot (wei)    :", paymaster.solde());

        if (vm.isContext(VmSafe.ForgeContext.ScriptBroadcast)) {
            string memory o = "deploiement";
            vm.serializeJson(o, existant);
            vm.serializeAddress(o, "entryPoint", address(ENTRY_POINT_V07));
            vm.serializeAddress(o, "paymasterSignataire", signataire);
            string memory json = vm.serializeAddress(o, "paymaster", address(paymaster));
            vm.writeJson(json, chemin);
            console.log("Adresse consignee dans", chemin);
        }
    }
}
