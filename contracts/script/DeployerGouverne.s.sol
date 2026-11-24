// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {console} from "forge-std/Script.sol";
import {VmSafe} from "forge-std/Vm.sol";
import {IEntryPoint} from "@openzeppelin/contracts/interfaces/IERC4337.sol";
import {Gouvernance} from "./utils/Gouvernance.sol";
import {ScriptEditeur} from "./utils/ScriptEditeur.sol";

/// @notice Déploiement réel (décision 0005) : Safe de l'éditeur, timelock, registre (proxy
///         UUPS) et paymaster, avec la gouvernance définitive dès l'initialisation.
///         L'adresse qui déploie ne fait que payer le gaz : elle ne reçoit aucun rôle, à
///         aucun moment, et le script le vérifie avant de consigner les adresses.
/// @dev **Arbitrum One reste refusé** tant que les conditions du premier déploiement de la
///      décision 0005 (acceptée le 2026-11-24) ne sont pas remplies : formalités légales
///      (art. 7 règle 7), audit externe sans point critique ouvert, signataires et procédure
///      de signature, clé de sponsoring en coffre (la licence est choisie : décision 0018).
///      Lever ce refus est une modification consignée, pas une option.
///
///      Variables d'environnement :
///      - SIGNATAIRES, SEUIL, DELAI, SEL_SAFE : voir {ScriptEditeur._configurationGouvernance} ;
///      - SIGNATAIRE_SPONSOR : adresse de la clé du service de sponsoring (obligatoire ;
///        en production, clé non exportable du service, distincte des signataires) ;
///      - DEPOT : ETH versé au dépôt du paymaster, en wei (défaut 0 : la Safe l'alimentera) ;
///      - FICHIER : fichier de consignation (défaut `deployments/<chainId>.json`, qui ne doit
///        pas exister).
///
///      Lancement : `forge script script/DeployerGouverne.s.sol --rpc-url <réseau>
///      --account <compte de déploiement> --sender <adresse> --broadcast --slow --verify`.
contract DeployerGouverne is ScriptEditeur {
    /// @dev Point d'entrée v0.7, celui du module Safe 4337 v0.3.0 (décision 0007).
    IEntryPoint internal constant ENTRY_POINT_V07 = IEntryPoint(0x0000000071727De22E5E9d8BAf0edAc6f37da032);

    function run() external returns (Gouvernance.Deploiement memory d) {
        require(block.chainid != 42161, "Arbitrum One interdit : conditions de deploiement de 0005 non remplies");
        bool testnet = Gouvernance.estTestnet(block.chainid);
        Gouvernance.Configuration memory c = _configurationGouvernance();
        address sponsor = vm.envAddress("SIGNATAIRE_SPONSOR");
        uint256 depot = vm.envOr("DEPOT", uint256(0));
        string memory chemin = vm.envOr("FICHIER", _cheminDeploiement());
        require(!vm.exists(chemin), "Fichier de deploiement existant : indiquer FICHIER");

        vm.startBroadcast();
        address deployeur = msg.sender;
        require(deployeur != DEFAULT_SENDER, "Indiquer --sender <adresse du compte>");
        for (uint256 i = 0; i < c.signataires.length; i++) {
            require(c.signataires[i] != deployeur, "Le compte de deploiement ne doit pas etre signataire");
            require(c.signataires[i] != sponsor, "La cle de sponsoring ne doit pas etre signataire");
        }
        require(testnet || sponsor != deployeur, "Cle de sponsoring distincte du compte de deploiement");

        d = Gouvernance.deployerTout(c, ENTRY_POINT_V07, sponsor);
        if (depot > 0) d.paymaster.deposer{value: depot}();
        vm.stopBroadcast();

        Gouvernance.verifier(d, c, deployeur);
        console.log("Safe de l'editeur :", d.multisig);
        console.log("Timelock          :", address(d.timelock));
        console.log("Registre (proxy)  :", address(d.registre));
        console.log("Implementation    :", d.implementation);
        console.log("Paymaster         :", address(d.paymaster));
        console.log("Delai (s)         :", c.delai);
        console.log("Gouvernance verifiee : aucun role au compte de deploiement.");

        if (vm.isContext(VmSafe.ForgeContext.ScriptBroadcast)) {
            string memory o = "deploiement";
            vm.serializeUint(o, "chainId", block.chainid);
            vm.serializeUint(o, "horodatage", block.timestamp);
            vm.serializeAddress(o, "registre", address(d.registre));
            vm.serializeAddress(o, "implementation", d.implementation);
            vm.serializeAddress(o, "deployeur", deployeur);
            vm.serializeAddress(o, "entryPoint", address(ENTRY_POINT_V07));
            vm.serializeAddress(o, "paymaster", address(d.paymaster));
            vm.serializeAddress(o, "paymasterSignataire", sponsor);
            vm.writeJson(_serialiserGouvernance(o, d, c), chemin);
            console.log("Adresses consignees dans", chemin);
        }
    }
}
