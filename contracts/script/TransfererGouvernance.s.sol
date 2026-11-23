// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {console} from "forge-std/Script.sol";
import {VmSafe} from "forge-std/Vm.sol";
import {RegistreJetons} from "../src/RegistreJetons.sol";
import {PaymasterRegistre} from "../src/PaymasterRegistre.sol";
import {Gouvernance} from "./utils/Gouvernance.sol";
import {ScriptEditeur} from "./utils/ScriptEditeur.sol";

/// @notice Confie la gouvernance d'un déploiement existant (registre et paymaster de
///         `deployments/<chainId>.json`) à une Safe et à un timelock créés pour l'occasion,
///         puis l'adresse qui détenait les rôles y renonce (décision 0005).
/// @dev Pour le registre d'Arbitrum Sepolia, déployé en phase 1 avec une seule adresse de
///      testnet. Un déploiement réel n'en a pas besoin : {DeployerGouverne} attribue les
///      rôles dès l'initialisation.
///
///      Ordre : création de la Safe et du timelock ; attribution de DEFAULT_ADMIN_ROLE et
///      de METTEUR_A_JOUR au timelock, de GESTIONNAIRE_REVENDEURS à la Safe ; propriété du
///      paymaster à la Safe ; renonciation aux trois rôles, DEFAULT_ADMIN_ROLE en dernier.
///      Variables : SIGNATAIRES, SEUIL, DELAI, SEL_SAFE ({ScriptEditeur._configurationGouvernance}).
///      À lancer avec `--slow`.
contract TransfererGouvernance is ScriptEditeur {
    function run() external returns (Gouvernance.Deploiement memory d) {
        require(block.chainid != 42161, "Arbitrum One interdit : jalon 1 -> 2 non franchi (0005, formalites legales)");
        string memory chemin = _cheminDeploiement();
        string memory existant = vm.readFile(chemin);
        require(!vm.keyExistsJson(existant, ".multisig"), "Gouvernance deja transferee");
        Gouvernance.Configuration memory c = _configurationGouvernance();

        d.registre = RegistreJetons(vm.parseJsonAddress(existant, ".registre"));
        d.implementation = vm.parseJsonAddress(existant, ".implementation");
        if (vm.keyExistsJson(existant, ".paymaster")) {
            d.paymaster = PaymasterRegistre(vm.parseJsonAddress(existant, ".paymaster"));
        }

        vm.startBroadcast();
        address appelant = msg.sender;
        require(appelant != DEFAULT_SENDER, "Indiquer --sender <adresse du compte>");
        RegistreJetons r = d.registre;
        require(
            r.hasRole(r.DEFAULT_ADMIN_ROLE(), appelant) && r.hasRole(r.METTEUR_A_JOUR(), appelant)
                && r.hasRole(r.GESTIONNAIRE_REVENDEURS(), appelant),
            "L'expediteur ne detient pas les trois roles du registre"
        );
        require(address(d.paymaster) == address(0) || d.paymaster.owner() == appelant, "Paymaster d'un autre proprietaire");
        for (uint256 i = 0; i < c.signataires.length; i++) {
            require(c.signataires[i] != appelant, "L'adresse de deploiement ne doit pas etre signataire");
        }

        d.multisig = Gouvernance.creerSafe(c);
        d.timelock = Gouvernance.deployerTimelock(c.delai, d.multisig);
        Gouvernance.transfererGouvernance(r, d.paymaster, d.timelock, d.multisig, appelant);
        vm.stopBroadcast();

        Gouvernance.verifier(d, c, appelant);
        console.log("Safe de l'editeur :", d.multisig);
        console.log("Timelock          :", address(d.timelock));
        console.log("Delai (s)         :", c.delai);
        console.log("Gouvernance transferee : plus aucun role pour", appelant);

        if (vm.isContext(VmSafe.ForgeContext.ScriptBroadcast)) {
            string memory o = "deploiement";
            vm.serializeJson(o, existant);
            vm.serializeUint(o, "horodatageGouvernance", block.timestamp);
            vm.writeJson(_serialiserGouvernance(o, d, c), chemin);
            console.log("Gouvernance consignee dans", chemin);
        }
    }
}
