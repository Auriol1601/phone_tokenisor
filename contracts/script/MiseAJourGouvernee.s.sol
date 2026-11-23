// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {console} from "forge-std/Script.sol";
import {VmSafe} from "forge-std/Vm.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {RegistreJetons} from "../src/RegistreJetons.sol";
import {Gouvernance} from "./utils/Gouvernance.sol";
import {ScriptEditeur} from "./utils/ScriptEditeur.sol";

/// @notice Mise à jour du registre sous timelock (décision 0005), en deux temps :
///         1. `proposer()` : déploie la nouvelle implémentation (code vérifiable avant toute
///            exécution), puis la Safe de l'éditeur programme `upgradeToAndCall` dans le
///            timelock ; l'opération est publique dès cet instant (`CallScheduled`) ;
///         2. `executer()` : une fois le délai écoulé, n'importe qui l'exécute.
///         `annuler()` : la Safe annule l'opération programmée.
/// @dev L'opération en cours est consignée dans `deployments/mise-a-jour-<chainId>.json`
///      (données publiques). Les signataires de la Safe sont fournis par `--accounts`
///      (voir {ScriptEditeur}) ; le compte `--sender` relaie et paie le gaz, sans rôle.
///
///      Lancement : `forge script script/MiseAJourGouvernee.s.sol --sig "proposer()" ...`.
contract MiseAJourGouvernee is ScriptEditeur {
    /// @dev ERC-1967 : emplacement de l'adresse de l'implémentation.
    bytes32 internal constant EMPLACEMENT_IMPLEMENTATION =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    function proposer() external {
        require(block.chainid != 42161, "Arbitrum One interdit : jalon 1 -> 2 non franchi (0005, formalites legales)");
        string memory deploiement = vm.readFile(_cheminDeploiement());
        address registre = vm.parseJsonAddress(deploiement, ".registre");
        TimelockController timelock = TimelockController(payable(vm.parseJsonAddress(deploiement, ".timelock")));
        address multisig = _multisig();
        address actuelle = _implementation(registre);

        vm.startBroadcast();
        require(msg.sender != DEFAULT_SENDER, "Indiquer --sender <adresse du relais>");
        address nouvelle = address(new RegistreJetons());
        bytes memory donnees = Gouvernance.donneesMiseAJour(nouvelle);
        bytes32 sel = Gouvernance.selMiseAJour(nouvelle);
        uint256 delai = timelock.getMinDelay();
        _executerParLaSafe(
            multisig,
            address(timelock),
            abi.encodeCall(TimelockController.schedule, (registre, 0, donnees, bytes32(0), sel, delai))
        );
        vm.stopBroadcast();

        bytes32 id = timelock.hashOperation(registre, 0, donnees, bytes32(0), sel);
        require(timelock.isOperationPending(id), "Operation non programmee");
        uint256 executableA = timelock.getTimestamp(id);
        console.log("Implementation actuelle :", actuelle);
        console.log("Nouvelle implementation :", nouvelle);
        console.log("Operation               :", vm.toString(id));
        console.log("Executable a partir de  :", executableA);

        if (vm.isContext(VmSafe.ForgeContext.ScriptBroadcast)) {
            string memory o = "miseAJour";
            vm.serializeUint(o, "chainId", block.chainid);
            vm.serializeAddress(o, "registre", registre);
            vm.serializeAddress(o, "timelock", address(timelock));
            vm.serializeAddress(o, "multisig", multisig);
            vm.serializeAddress(o, "implementationActuelle", actuelle);
            vm.serializeAddress(o, "nouvelleImplementation", nouvelle);
            vm.serializeBytes(o, "donnees", donnees);
            vm.serializeBytes32(o, "predecesseur", bytes32(0));
            vm.serializeBytes32(o, "sel", sel);
            vm.serializeUint(o, "delai", delai);
            vm.serializeUint(o, "programmeeA", block.timestamp);
            vm.serializeUint(o, "executableA", executableA);
            vm.serializeString(o, "etat", "programmee");
            vm.writeJson(vm.serializeBytes32(o, "idOperation", id), _cheminMiseAJour());
            console.log("Operation consignee dans", _cheminMiseAJour());
        }
    }

    function executer() external {
        require(block.chainid != 42161, "Arbitrum One interdit : jalon 1 -> 2 non franchi (0005, formalites legales)");
        string memory json = vm.readFile(_cheminMiseAJour());
        address registre = vm.parseJsonAddress(json, ".registre");
        TimelockController timelock = TimelockController(payable(vm.parseJsonAddress(json, ".timelock")));
        address nouvelle = vm.parseJsonAddress(json, ".nouvelleImplementation");
        bytes memory donnees = vm.parseJsonBytes(json, ".donnees");
        bytes32 sel = vm.parseJsonBytes32(json, ".sel");
        bytes32 id = vm.parseJsonBytes32(json, ".idOperation");
        require(timelock.isOperationReady(id), "Operation non executable (delai en cours, annulee ou deja executee)");

        vm.startBroadcast();
        require(msg.sender != DEFAULT_SENDER, "Indiquer --sender <adresse du relais>");
        timelock.execute(registre, 0, donnees, bytes32(0), sel);
        vm.stopBroadcast();

        require(timelock.isOperationDone(id), "Operation non executee");
        require(_implementation(registre) == nouvelle, "Implementation inchangee");
        RegistreJetons r = RegistreJetons(registre);
        require(r.getRoleAdmin(r.METTEUR_A_JOUR()) == r.METTEUR_A_JOUR(), "METTEUR_A_JOUR non auto-administre");
        console.log("Registre mis a jour :", nouvelle);

        if (vm.isContext(VmSafe.ForgeContext.ScriptBroadcast)) {
            string memory o = "miseAJour";
            vm.serializeJson(o, json);
            vm.serializeUint(o, "executeeA", block.timestamp);
            vm.writeJson(vm.serializeString(o, "etat", "executee"), _cheminMiseAJour());

            string memory d = "deploiement";
            string memory existant = vm.readFile(_cheminDeploiement());
            vm.serializeJson(d, existant);
            vm.serializeAddress(d, "implementationPrecedente", vm.parseJsonAddress(json, ".implementationActuelle"));
            vm.writeJson(vm.serializeAddress(d, "implementation", nouvelle), _cheminDeploiement());
            console.log("Implementation consignee dans", _cheminDeploiement());
        }
    }

    function annuler() external {
        require(block.chainid != 42161, "Arbitrum One interdit : jalon 1 -> 2 non franchi (0005, formalites legales)");
        string memory json = vm.readFile(_cheminMiseAJour());
        TimelockController timelock = TimelockController(payable(vm.parseJsonAddress(json, ".timelock")));
        bytes32 id = vm.parseJsonBytes32(json, ".idOperation");
        require(timelock.isOperationPending(id), "Aucune operation en attente");

        vm.startBroadcast();
        require(msg.sender != DEFAULT_SENDER, "Indiquer --sender <adresse du relais>");
        _executerParLaSafe(_multisig(), address(timelock), abi.encodeCall(TimelockController.cancel, (id)));
        vm.stopBroadcast();

        require(!timelock.isOperation(id), "Operation non annulee");
        console.log("Operation annulee :", vm.toString(id));
        if (vm.isContext(VmSafe.ForgeContext.ScriptBroadcast)) {
            string memory o = "miseAJour";
            vm.serializeJson(o, json);
            vm.serializeUint(o, "annuleeA", block.timestamp);
            vm.writeJson(vm.serializeString(o, "etat", "annulee"), _cheminMiseAJour());
        }
    }

    function _implementation(address proxy) internal view returns (address) {
        return address(uint160(uint256(vm.load(proxy, EMPLACEMENT_IMPLEMENTATION))));
    }

    function _cheminMiseAJour() internal view returns (string memory) {
        return string.concat("deployments/mise-a-jour-", vm.toString(block.chainid), ".json");
    }
}
