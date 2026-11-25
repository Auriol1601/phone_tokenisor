// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {VmSafe} from "forge-std/Vm.sol";
import {IEntryPoint} from "@openzeppelin/contracts/interfaces/IERC4337.sol";
import {PaymasterRegistre} from "../src/PaymasterRegistre.sol";

interface ISafeProprietaires {
    function getOwners() external view returns (address[] memory);
}

/// @notice Déploie un paymaster de l'éditeur pour le registre déjà déployé, et l'alimente.
///         Sert aussi à la **rotation** de la clé de sponsoring (décisions 0005 et 0021) : la
///         clé est immuable, on déploie donc un nouveau paymaster ; la Safe retire ensuite le
///         dépôt de l'ancien (`operation_safe.py preparer retirer-fonds --paymaster <ancien>`).
/// @dev Réservé au testnet (Arbitrum Sepolia) en phase 1.
///
///      Variables d'environnement facultatives :
///      - REGISTRE : adresse du registre (par défaut, lue dans `deployments/<chainId>.json`) ;
///      - SIGNATAIRE_SPONSOR : clé du service de sponsoring, l'adresse d'une clé générée dans
///        le coffre (`services/sponsoring`, `initialiser.ts --generer`). Par défaut, l'adresse
///        qui déploie (premier déploiement de 2026-11-18 seulement). Une clé fournie doit être
///        distincte de l'adresse de déploiement et des signataires de la Safe (0005) ;
///      - PROPRIETAIRE_PAYMASTER : propriétaire (retrait des fonds). Par défaut, la Safe de
///        l'éditeur consignée (`multisig`), sinon l'adresse qui déploie ;
///      - DEPOT : ETH versé au dépôt du paymaster auprès du point d'entrée, en wei
///        (défaut 0,003 ETH).
///
///      Lors d'une diffusion réelle, le nouveau paymaster remplace l'ancien dans
///      `deployments/<chainId>.json`, qui garde l'ancien sous `paymasterPrecedent`.
contract DeployerPaymaster is Script {
    /// @dev Point d'entrée v0.7, celui du module Safe 4337 v0.3.0 (décision 0007).
    IEntryPoint internal constant ENTRY_POINT_V07 = IEntryPoint(0x0000000071727De22E5E9d8BAf0edAc6f37da032);

    function run() external returns (PaymasterRegistre paymaster) {
        require(block.chainid != 42161, "Arbitrum One interdit en phase 1");
        string memory chemin = string.concat("deployments/", vm.toString(block.chainid), ".json");
        string memory existant = vm.readFile(chemin);
        address registre = vm.envOr("REGISTRE", vm.parseJsonAddress(existant, ".registre"));
        uint256 depot = vm.envOr("DEPOT", uint256(0.003 ether));
        address multisig = vm.keyExistsJson(existant, ".multisig") ? vm.parseJsonAddress(existant, ".multisig") : address(0);
        address ancien = vm.keyExistsJson(existant, ".paymaster") ? vm.parseJsonAddress(existant, ".paymaster") : address(0);

        vm.startBroadcast();
        address deployeur = msg.sender;
        require(deployeur != DEFAULT_SENDER, "Indiquer --sender <adresse du compte>");
        address signataire = vm.envOr("SIGNATAIRE_SPONSOR", deployeur);
        address proprietaire = vm.envOr("PROPRIETAIRE_PAYMASTER", multisig != address(0) ? multisig : deployeur);
        if (vm.envExists("SIGNATAIRE_SPONSOR")) _exigerCleDistincte(signataire, deployeur, multisig);
        paymaster = new PaymasterRegistre(ENTRY_POINT_V07, registre, signataire, proprietaire);
        paymaster.deposer{value: depot}();
        vm.stopBroadcast();

        console.log("Paymaster      :", address(paymaster));
        console.log("Signataire     :", signataire);
        console.log("Proprietaire   :", proprietaire);
        console.log("Depot (wei)    :", paymaster.solde());
        if (ancien != address(0)) console.log("Remplace       :", ancien);

        if (vm.isContext(VmSafe.ForgeContext.ScriptBroadcast)) {
            string memory o = "deploiement";
            vm.serializeJson(o, existant);
            if (ancien != address(0)) {
                vm.serializeAddress(o, "paymasterPrecedent", ancien);
                vm.serializeAddress(o, "paymasterSignatairePrecedent", vm.parseJsonAddress(existant, ".paymasterSignataire"));
            }
            vm.serializeAddress(o, "entryPoint", address(ENTRY_POINT_V07));
            vm.serializeAddress(o, "paymasterSignataire", signataire);
            vm.serializeAddress(o, "proprietairePaymaster", proprietaire);
            string memory json = vm.serializeAddress(o, "paymaster", address(paymaster));
            vm.writeJson(json, chemin);
            console.log("Adresse consignee dans", chemin);
        }
    }

    /// @dev Décision 0005 : clé de sponsoring distincte de l'adresse de déploiement et des
    ///      signataires de la Safe.
    function _exigerCleDistincte(address signataire, address deployeur, address multisig) internal view {
        require(signataire != address(0), "Cle de sponsoring nulle");
        require(signataire != deployeur, "Cle de sponsoring = adresse de deploiement (0005)");
        if (multisig == address(0)) return;
        address[] memory proprietaires = ISafeProprietaires(multisig).getOwners();
        for (uint256 i; i < proprietaires.length; ++i) {
            require(signataire != proprietaires[i], "Cle de sponsoring = signataire de la Safe (0005)");
        }
    }
}
