// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {console} from "forge-std/Script.sol";
import {Vm} from "forge-std/Vm.sol";
import {RegistreJetons} from "../src/RegistreJetons.sol";
import {ScriptEditeur} from "./utils/ScriptEditeur.sol";
import {ImeiFictif} from "../test/utils/ImeiFictif.sol";
import {CompteSafePasskey, ISafeProxyFactory} from "../test/utils/CompteSafePasskey.sol";
import {PreuvePossession} from "../test/utils/PreuvePossession.sol";

/// @notice Preuve de possession (CU1) sur le testnet (décision 0012) :
///         1. un revendeur jetable émet un jeton vers un compte Safe protégé par passkey ;
///         2. le compte est déployé par la fabrique Safe (n'importe qui peut le faire) ;
///         3. un vérificateur tire un défi, la passkey le signe ;
///         4. le défi et les signatures (valide, et d'une autre passkey) sont écrits dans
///            `deployments/preuve-possession-<chainId>.json`, pour être vérifiés par
///            `cast call` directement sur un nœud, sans l'éditeur.
/// @dev Données fictives (art. 7 règle 7). Passkeys simulées, ni affichées ni conservées :
///      le fichier ne contient que des données publiques. À lancer avec `--slow`.
///      Variable facultative : FINANCEMENT (ETH du revendeur jetable, défaut 0,0001 ETH).
contract PreuvePossessionScript is ScriptEditeur {
    bytes internal constant CLE_PUBLIQUE_FICTIVE = hex"04f1c71f";
    string internal constant CID_FICTIF = "bafkreifictifattestationchiffreephase1";
    string internal constant VERIFICATEUR = "https://verificateur.phonetok.test";

    function run() external {
        require(block.chainid != 42161, "Arbitrum One interdit en phase 1");
        string memory chemin = string.concat("deployments/", vm.toString(block.chainid), ".json");
        RegistreJetons registre =
            RegistreJetons(vm.envOr("REGISTRE", vm.parseJsonAddress(vm.readFile(chemin), ".registre")));

        vm.startBroadcast();
        address administrateur = msg.sender;
        vm.stopBroadcast();
        require(administrateur != DEFAULT_SENDER, "Indiquer --sender <adresse du compte>");

        Vm.Wallet memory revendeur = vm.createWallet(vm.randomUint(), "revendeur");
        CompteSafePasskey.Passkey memory passkey = CompteSafePasskey.nouvellePasskey(vm.randomUint());
        CompteSafePasskey.Passkey memory intrus = CompteSafePasskey.nouvellePasskey(vm.randomUint());
        address compte = CompteSafePasskey.adresse(passkey, 0);
        bytes32 hmac = ImeiFictif.hmacTest(ImeiFictif.generer(vm.randomUint()));

        // 1. Revendeur jetable et émission vers le compte, pas encore déployé.
        vm.startBroadcast();
        payable(revendeur.addr).transfer(vm.envOr("FINANCEMENT", uint256(0.0001 ether)));
        _commeGestionnaire(registre, msg.sender, abi.encodeCall(RegistreJetons.autoriserRevendeur, (revendeur.addr, CLE_PUBLIQUE_FICTIVE)));
        vm.stopBroadcast();
        vm.startBroadcast(revendeur.privateKey);
        uint256 id = registre.emettre(compte, hmac, CID_FICTIF);
        vm.stopBroadcast();

        // 2. Déploiement du compte par la fabrique Safe ; révocation du revendeur.
        vm.startBroadcast();
        ISafeProxyFactory(CompteSafePasskey.SAFE_PROXY_FACTORY_141)
            .createProxyWithNonce(CompteSafePasskey.SAFE_L2_141, CompteSafePasskey.initialiseur(passkey), 0);
        _commeGestionnaire(registre, msg.sender, abi.encodeCall(RegistreJetons.revoquerRevendeur, (revendeur.addr)));
        vm.stopBroadcast();
        require(compte.code.length > 0, "compte non deploye");

        // 3. Défi du vérificateur, signé par la passkey.
        PreuvePossession.Defi memory d = PreuvePossession.Defi({
            idJeton: id,
            detenteur: registre.ownerOf(id),
            nonce: bytes32(vm.randomUint()),
            echeance: uint64(block.timestamp + 1 hours),
            verificateur: VERIFICATEUR,
            divulgation: bytes32(0)
        });
        bytes32 condensat = PreuvePossession.condensat(d, address(registre), block.chainid);
        bytes memory signature = CompteSafePasskey.signerMessage(condensat, compte, passkey);
        bytes memory signatureIntrus = CompteSafePasskey.signerMessage(condensat, compte, intrus);
        require(
            PreuvePossession.verifier(d, address(registre), signature, block.timestamp)
                == PreuvePossession.Verdict.Valide,
            "preuve refusee en simulation"
        );

        // 4. Vecteur public.
        string memory o = "preuve";
        vm.serializeUint(o, "chainId", block.chainid);
        vm.serializeAddress(o, "registre", address(registre));
        vm.serializeUint(o, "idJeton", id);
        vm.serializeAddress(o, "detenteur", d.detenteur);
        vm.serializeBytes32(o, "nonce", d.nonce);
        vm.serializeUint(o, "echeance", d.echeance);
        vm.serializeString(o, "verificateur", d.verificateur);
        vm.serializeBytes32(o, "divulgation", d.divulgation);
        vm.serializeBytes32(o, "condensat", condensat);
        vm.serializeBytes32(o, "messageSafe", CompteSafePasskey.messageSafe(condensat, compte));
        vm.serializeBytes(o, "signatureAutrePasskey", signatureIntrus);
        string memory sortie = vm.serializeBytes(o, "signature", signature);
        vm.writeJson(sortie, string.concat("deployments/preuve-possession-", vm.toString(block.chainid), ".json"));

        console.log("Compte (Safe)  :", compte);
        console.log("Jeton          :", id);
        console.log("Condensat      :", vm.toString(condensat));
    }
}
