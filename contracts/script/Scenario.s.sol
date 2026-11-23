// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {console} from "forge-std/Script.sol";
import {Vm} from "forge-std/Vm.sol";
import {RegistreJetons} from "../src/RegistreJetons.sol";
import {ScriptEditeur} from "./utils/ScriptEditeur.sol";
import {ImeiFictif} from "../test/utils/ImeiFictif.sol";

/// @notice Joue le scénario de bout en bout de la phase 1 sur un registre déployé :
///         autorisation d'un revendeur → émission → transfert → déclaration de vol →
///         retour actif → destruction → révocation du revendeur.
/// @dev Données exclusivement fictives (constitution, art. 7 règle 7) : IMEI préfixé « 00 »,
///      pepper de test public, CID et clé publique fictifs.
///
///      Acteurs : l'adresse qui diffuse (`--account`) autorise et révoque le revendeur, en
///      direct si elle est gestionnaire des revendeurs, sinon par la Safe de l'éditeur (voir
///      {ScriptEditeur}), et approvisionne trois comptes jetables (revendeur, propriétaire 1, propriétaire 2),
///      créés aléatoirement à chaque exécution. Leurs clés ne sont ni affichées ni
///      conservées ; le reliquat d'ETH de test qu'ils détiennent est abandonné.
///
///      Variables d'environnement facultatives :
///      - REGISTRE : adresse du proxy (par défaut, lue dans `deployments/<chainId>.json`) ;
///      - FINANCEMENT : ETH de test versé à chaque compte jetable, en wei (défaut 0,001 ETH).
///
///      À lancer avec `--slow` : chaque transaction doit être minée avant la suivante, car
///      les comptes jetables n'ont de fonds qu'après leur approvisionnement.
contract Scenario is ScriptEditeur {
    bytes internal constant CLE_PUBLIQUE_FICTIVE = hex"04f1c71f";
    string internal constant CID_FICTIF = "bafkreifictifattestationchiffreephase1";

    function run() external {
        require(block.chainid != 42161, "Arbitrum One interdit tant que 0005 n'est pas accepte");

        RegistreJetons registre = RegistreJetons(_adresseRegistre());
        uint256 financement = vm.envOr("FINANCEMENT", uint256(0.001 ether));

        Vm.Wallet memory revendeur = vm.createWallet(vm.randomUint(), "revendeur");
        Vm.Wallet memory proprietaire1 = vm.createWallet(vm.randomUint(), "proprietaire1");
        Vm.Wallet memory proprietaire2 = vm.createWallet(vm.randomUint(), "proprietaire2");

        string memory imei = ImeiFictif.generer(vm.randomUint());
        require(ImeiFictif.estValide(imei), "IMEI fictif invalide");
        bytes32 hmac = ImeiFictif.hmacTest(imei);

        console.log("Registre       :", address(registre));
        console.log("Revendeur      :", revendeur.addr);
        console.log("Proprietaire 1 :", proprietaire1.addr);
        console.log("Proprietaire 2 :", proprietaire2.addr);
        console.log("IMEI fictif    :", imei);

        // 1. Administration : approvisionnement des comptes jetables, autorisation du revendeur.
        vm.startBroadcast();
        payable(revendeur.addr).transfer(financement);
        payable(proprietaire1.addr).transfer(financement);
        payable(proprietaire2.addr).transfer(financement);
        _commeGestionnaire(registre, msg.sender, abi.encodeCall(RegistreJetons.autoriserRevendeur, (revendeur.addr, CLE_PUBLIQUE_FICTIVE)));
        vm.stopBroadcast();

        // 2. Émission vers le propriétaire 1.
        vm.startBroadcast(revendeur.privateKey);
        uint256 id = registre.emettre(proprietaire1.addr, hmac, CID_FICTIF);
        vm.stopBroadcast();
        console.log("Jeton emis     :", id);

        // 3. Cession au propriétaire 2 (CU2).
        vm.startBroadcast(proprietaire1.privateKey);
        registre.transferFrom(proprietaire1.addr, proprietaire2.addr, id);
        vm.stopBroadcast();

        // 4. Déclaration de vol (CU3), retour actif, destruction.
        vm.startBroadcast(proprietaire2.privateKey);
        registre.modifierStatut(id, RegistreJetons.Statut.Vole);
        registre.modifierStatut(id, RegistreJetons.Statut.Actif);
        registre.detruire(id);
        vm.stopBroadcast();

        // 5. Nettoyage : le revendeur jetable perd son rôle.
        vm.startBroadcast();
        _commeGestionnaire(registre, msg.sender, abi.encodeCall(RegistreJetons.revoquerRevendeur, (revendeur.addr)));
        vm.stopBroadcast();

        require(registre.jetonParHmac(hmac) == 0, "HMAC non libere");
        console.log("Scenario termine.");
    }

    function _adresseRegistre() private view returns (address) {
        address registre = vm.envOr("REGISTRE", address(0));
        if (registre != address(0)) return registre;
        string memory chemin = string.concat("deployments/", vm.toString(block.chainid), ".json");
        return vm.parseJsonAddress(vm.readFile(chemin), ".registre");
    }
}
