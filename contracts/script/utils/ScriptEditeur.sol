// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Script} from "forge-std/Script.sol";
import {RegistreJetons} from "../../src/RegistreJetons.sol";
import {Gouvernance, ISafeMultisig} from "./Gouvernance.sol";

/// @notice Opérations de l'éditeur dans les scripts : directes si l'adresse qui diffuse
///         détient le rôle, sinon par une transaction de la Safe de l'éditeur (décision 0005).
/// @dev Les signataires de la Safe sont fournis au script par leurs keystores, en plus du
///      compte qui diffuse (le relais, qui paie le gaz), une option par compte :
///      `--account phonetok-sepolia --password-file <mdp> --account phonetok-signataire-1
///       --password-file <mdp 1> --account phonetok-signataire-2 --password-file <mdp 2>
///       --sender <adresse du relais>` (chemins entre guillemets s'ils contiennent une espace).
///      Les clés ne quittent pas le keystore : `vm.sign(adresse, condensat)`.
abstract contract ScriptEditeur is Script {
    /// @notice Signe le condensat d'une transaction Safe avec autant de portefeuilles du
    ///         script, propriétaires de la Safe, que le seuil l'exige.
    function _signerPourLaSafe(address multisig, bytes32 condensat) internal view returns (bytes memory) {
        ISafeMultisig safe = ISafeMultisig(multisig);
        uint256 seuil = safe.getThreshold();
        address[] memory portefeuilles = vm.getWallets();
        address[] memory retenus = new address[](seuil);
        bytes[] memory signatures = new bytes[](seuil);
        uint256 n;
        for (uint256 i = 0; i < portefeuilles.length && n < seuil; i++) {
            if (!safe.isOwner(portefeuilles[i])) continue;
            (uint8 v, bytes32 r, bytes32 s) = vm.sign(portefeuilles[i], condensat);
            retenus[n] = portefeuilles[i];
            signatures[n] = abi.encodePacked(r, s, v);
            n++;
        }
        require(n == seuil, "Signataires de la Safe insuffisants : les fournir par --accounts");
        return Gouvernance.assemblerSignatures(retenus, signatures);
    }

    /// @notice Fait exécuter un appel par la Safe ; à appeler pendant une diffusion.
    function _executerParLaSafe(address multisig, address cible, bytes memory donnees) internal {
        bytes32 condensat = Gouvernance.condensatSafe(multisig, cible, donnees);
        Gouvernance.executerParLaSafe(multisig, cible, donnees, _signerPourLaSafe(multisig, condensat));
    }

    /// @notice Appel réservé au gestionnaire des revendeurs (autorisation, révocation) :
    ///         direct si `expediteur` détient le rôle, sinon par la Safe qui le détient.
    ///         À appeler pendant une diffusion par `expediteur`.
    function _commeGestionnaire(RegistreJetons registre, address expediteur, bytes memory donnees) internal {
        if (registre.hasRole(registre.GESTIONNAIRE_REVENDEURS(), expediteur)) {
            (bool ok, bytes memory retour) = address(registre).call(donnees);
            if (!ok) {
                assembly {
                    revert(add(retour, 32), mload(retour))
                }
            }
            return;
        }
        address multisig = _multisig();
        require(registre.hasRole(registre.GESTIONNAIRE_REVENDEURS(), multisig), "Gestionnaire des revendeurs inconnu");
        _executerParLaSafe(multisig, address(registre), donnees);
    }

    /// @notice Safe de l'éditeur : variable MULTISIG, sinon `deployments/<chainId>.json`.
    function _multisig() internal view returns (address) {
        if (vm.envExists("MULTISIG")) return vm.envAddress("MULTISIG");
        string memory json = vm.readFile(_cheminDeploiement());
        require(vm.keyExistsJson(json, ".multisig"), "Safe de l'editeur absente de deployments/<chainId>.json");
        return vm.parseJsonAddress(json, ".multisig");
    }

    function _cheminDeploiement() internal view returns (string memory) {
        return string.concat("deployments/", vm.toString(block.chainid), ".json");
    }

    /// @notice Configuration de gouvernance lue dans l'environnement :
    ///         - SIGNATAIRES : adresses des signataires de la Safe, séparées par des virgules
    ///           (obligatoire) ;
    ///         - SEUIL : signatures exigées (défaut 2) ;
    ///         - DELAI : délai du timelock en secondes (défaut 7 jours ; plus court refusé
    ///           hors testnet) ;
    ///         - SEL_SAFE : sel de la fabrique Safe (défaut fixe, adresse déterministe).
    ///         La configuration est contrôlée par {Gouvernance.exigerConfiguration}.
    function _configurationGouvernance() internal view returns (Gouvernance.Configuration memory c) {
        c.signataires = vm.envAddress("SIGNATAIRES", ",");
        c.seuil = vm.envOr("SEUIL", uint256(2));
        c.delai = vm.envOr("DELAI", Gouvernance.DELAI_MINIMUM);
        c.selSafe = vm.envOr("SEL_SAFE", uint256(keccak256("phonetok.gouvernance")));
        Gouvernance.exigerConfiguration(c, Gouvernance.estTestnet(block.chainid));
    }

    /// @notice Ajoute la gouvernance à l'objet JSON `o` en cours de sérialisation.
    function _serialiserGouvernance(string memory o, Gouvernance.Deploiement memory d, Gouvernance.Configuration memory c)
        internal
        returns (string memory)
    {
        vm.serializeAddress(o, "administrateur", address(d.timelock));
        vm.serializeAddress(o, "metteurAJour", address(d.timelock));
        vm.serializeAddress(o, "gestionnaireRevendeurs", d.multisig);
        vm.serializeAddress(o, "timelock", address(d.timelock));
        vm.serializeUint(o, "delaiTimelock", c.delai);
        vm.serializeAddress(o, "signataires", c.signataires);
        vm.serializeUint(o, "seuil", c.seuil);
        if (address(d.paymaster) != address(0)) vm.serializeAddress(o, "proprietairePaymaster", d.multisig);
        return vm.serializeAddress(o, "multisig", d.multisig);
    }
}
