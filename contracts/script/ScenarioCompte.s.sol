// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {console} from "forge-std/Script.sol";
import {Vm} from "forge-std/Vm.sol";
import {IEntryPoint, PackedUserOperation} from "@openzeppelin/contracts/interfaces/IERC4337.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {RegistreJetons} from "../src/RegistreJetons.sol";
import {ScriptEditeur} from "./utils/ScriptEditeur.sol";
import {PaymasterRegistre} from "../src/PaymasterRegistre.sol";
import {ImeiFictif} from "../test/utils/ImeiFictif.sol";
import {CompteSafePasskey} from "../test/utils/CompteSafePasskey.sol";

/// @notice Scénario de la phase 1 avec des comptes intelligents ERC-4337 protégés par
///         passkey (décisions 0004 et 0007) :
///         1. un revendeur jetable émet un jeton vers le compte A, **avant** son déploiement ;
///         2. parcours sponsorisé par le paymaster : A est déployé par sa première
///            opération, déclare le vol, revient à « actif », cède le jeton au compte B ;
///         3. mode de repli, sans paymaster : B paie lui-même (déploiement + vol, retour
///            actif, cession à A) ;
///         4. A détruit le jeton (sponsorisé), ce qui libère le HMAC ; le revendeur est révoqué.
/// @dev Données exclusivement fictives (constitution, art. 7 règle 7). Passkeys simulées
///      (clés P-256 aléatoires, ni affichées ni conservées).
///
///      L'adresse qui diffuse (`--account`) tient trois rôles : administrateur du
///      registre, **bundler** (elle soumet chaque opération à `EntryPoint.handleOps` et en
///      est remboursée) et **service de sponsoring** (elle signe pour le paymaster, dont
///      elle est le signataire par défaut). N'importe qui peut être bundler : aucun
///      fournisseur n'est nécessaire (art. 7 règle 3).
///
///      Variables facultatives : REGISTRE, PAYMASTER (défaut : `deployments/<chainId>.json`),
///      FINANCEMENT (ETH du revendeur jetable, défaut 0,0003 ETH), FINANCEMENT_COMPTE (ETH du
///      compte B pour le mode de repli, défaut 0,0005 ETH).
///
///      À lancer avec `--slow`.
contract ScenarioCompte is ScriptEditeur {
    IEntryPoint internal constant EP = CompteSafePasskey.ENTRY_POINT_V07;
    bytes internal constant CLE_PUBLIQUE_FICTIVE = hex"04f1c71f";
    string internal constant CID_FICTIF = "bafkreifictifattestationchiffreephase1";

    /// @dev Limites de gas.
    ///      - Validation : la simulation locale de Foundry n'a pas le précompilé P-256 et
    ///        passe par le vérificateur de secours (~200 000 gas de plus que sur la chaîne).
    ///      - Exécution : fixée d'après le gas mesuré sur Arbitrum Sepolia (`cast estimate`
    ///        de `executeUserOp` depuis le point d'entrée), avec une marge, car le point
    ///        d'entrée v0.7 facture 10 % du gas d'exécution réservé et non consommé. La
    ///        simulation de `forge script` la sous-estime : voir {_refroidir}. Un bundler
    ///        l'estime sur l'état réel (`eth_estimateUserOperationGas`).
    uint128 internal constant GAZ_VALIDATION_DEPLOIEMENT = 700_000;
    uint128 internal constant GAZ_VALIDATION = 300_000;
    uint128 internal constant GAZ_PAYMASTER = 30_000;
    uint128 internal constant GAZ_STATUT = 60_000;
    uint128 internal constant GAZ_TRANSFERT = 100_000;
    uint128 internal constant GAZ_DESTRUCTION = 110_000;
    uint256 internal constant GAZ_PRE_VERIFICATION = 60_000;

    bytes32 internal constant ERC1967_IMPLEMENTATION =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    RegistreJetons internal registre;
    PaymasterRegistre internal paymaster;
    address internal bundler;
    uint128 internal prixMax;

    function run() external {
        require(block.chainid != 42161, "Arbitrum One interdit en phase 1");
        string memory chemin = string.concat("deployments/", vm.toString(block.chainid), ".json");
        string memory json = vm.readFile(chemin);
        registre = RegistreJetons(vm.envOr("REGISTRE", vm.parseJsonAddress(json, ".registre")));
        paymaster = PaymasterRegistre(vm.envOr("PAYMASTER", vm.parseJsonAddress(json, ".paymaster")));
        require(paymaster.REGISTRE() == address(registre), "paymaster d'un autre registre");

        vm.startBroadcast();
        bundler = msg.sender;
        vm.stopBroadcast();
        require(bundler != DEFAULT_SENDER, "Indiquer --sender <adresse du compte>");
        require(paymaster.SIGNATAIRE() == bundler, "le compte doit etre le signataire du paymaster");
        // Prix maximal : trois fois le prix de base courant (Arbitrum ignore les pourboires).
        prixMax = uint128(block.basefee * 3);

        Vm.Wallet memory revendeur = vm.createWallet(vm.randomUint(), "revendeur");
        CompteSafePasskey.Passkey memory passkeyA = CompteSafePasskey.nouvellePasskey(vm.randomUint());
        CompteSafePasskey.Passkey memory passkeyB = CompteSafePasskey.nouvellePasskey(vm.randomUint());
        address compteA = CompteSafePasskey.adresse(passkeyA, 0);
        address compteB = CompteSafePasskey.adresse(passkeyB, 0);

        string memory imei = ImeiFictif.generer(vm.randomUint());
        bytes32 hmac = ImeiFictif.hmacTest(imei);

        console.log("Registre       :", address(registre));
        console.log("Paymaster      :", address(paymaster));
        console.log("Revendeur      :", revendeur.addr);
        console.log("Compte A (Safe):", compteA);
        console.log("Compte B (Safe):", compteB);
        console.log("IMEI fictif    :", imei);
        uint256 depotAvant = paymaster.solde();

        // 1. Administration : revendeur jetable, ETH du compte B pour le mode de repli.
        vm.startBroadcast();
        payable(revendeur.addr).transfer(vm.envOr("FINANCEMENT", uint256(0.0003 ether)));
        payable(compteB).transfer(vm.envOr("FINANCEMENT_COMPTE", uint256(0.0005 ether)));
        _commeGestionnaire(registre, msg.sender, abi.encodeCall(RegistreJetons.autoriserRevendeur, (revendeur.addr, CLE_PUBLIQUE_FICTIVE)));
        vm.stopBroadcast();

        // 2. Émission vers l'adresse du compte A, qui n'est pas encore déployé.
        vm.startBroadcast(revendeur.privateKey);
        uint256 id = registre.emettre(compteA, hmac, CID_FICTIF);
        vm.stopBroadcast();
        console.log("Jeton emis     :", id);

        // 3. Parcours sponsorisé (compte A, aucun ETH).
        _executer(passkeyA, compteA, _statut(id, RegistreJetons.Statut.Vole), GAZ_STATUT, true);
        require(compteA.code.length > 0, "compte A non deploye");
        _executer(passkeyA, compteA, _statut(id, RegistreJetons.Statut.Actif), GAZ_STATUT, true);
        _executer(passkeyA, compteA, _transfert(compteA, compteB, id), GAZ_TRANSFERT, true);
        require(registre.ownerOf(id) == compteB, "cession A -> B");
        require(compteA.balance == 0 && EP.balanceOf(compteA) == 0, "le compte A a paye");

        // 4. Mode de repli, sans paymaster (compte B, paie lui-même).
        uint256 depotRepli = paymaster.solde();
        _executer(passkeyB, compteB, _statut(id, RegistreJetons.Statut.Vole), GAZ_STATUT, false);
        _executer(passkeyB, compteB, _statut(id, RegistreJetons.Statut.Actif), GAZ_STATUT, false);
        _executer(passkeyB, compteB, _transfert(compteB, compteA, id), GAZ_TRANSFERT, false);
        require(registre.ownerOf(id) == compteA, "cession B -> A");
        require(paymaster.solde() == depotRepli, "le paymaster a paye en mode de repli");

        // 5. Nettoyage : destruction sponsorisée, révocation du revendeur.
        _executer(passkeyA, compteA, abi.encodeCall(RegistreJetons.detruire, (id)), GAZ_DESTRUCTION, true);
        vm.startBroadcast();
        _commeGestionnaire(registre, msg.sender, abi.encodeCall(RegistreJetons.revoquerRevendeur, (revendeur.addr)));
        vm.stopBroadcast();

        require(registre.jetonParHmac(hmac) == 0, "HMAC non libere");
        console.log("Depense du paymaster (wei) :", depotAvant - paymaster.solde());
        console.log("Scenario termine.");
    }

    /// @dev Construit, fait sponsoriser si demandé, signe avec la passkey et soumet une
    ///      opération ; exige son succès (un échec d'appel n'annule pas handleOps).
    function _executer(
        CompteSafePasskey.Passkey memory passkey,
        address compte,
        bytes memory donnees,
        uint128 gazAppel,
        bool sponsorise
    ) internal {
        bool deploiement = compte.code.length == 0;
        PackedUserOperation memory op = CompteSafePasskey.operation(
            compte,
            deploiement ? CompteSafePasskey.initCode(passkey, 0) : bytes(""),
            address(registre),
            donnees,
            deploiement ? GAZ_VALIDATION_DEPLOIEMENT : GAZ_VALIDATION,
            gazAppel,
            GAZ_PRE_VERIFICATION,
            prixMax
        );
        if (sponsorise) {
            op.paymasterAndData = CompteSafePasskey.entetePaymaster(address(paymaster), GAZ_PAYMASTER, 0);
            (uint8 v, bytes32 r, bytes32 s) = vm.sign(bundler, paymaster.condensatASigner(op, 0, 0));
            op.paymasterAndData = abi.encodePacked(op.paymasterAndData, uint48(0), uint48(0), r, s, v);
        }
        op.signature = CompteSafePasskey.signer(op, passkey);

        PackedUserOperation[] memory ops = new PackedUserOperation[](1);
        ops[0] = op;
        _refroidir(compte);
        vm.recordLogs();
        vm.startBroadcast();
        EP.handleOps(ops, payable(bundler));
        vm.stopBroadcast();
        _exigerSucces();
    }

    /// @dev La simulation de `forge script` enchaîne toutes les transactions dans un seul
    ///      contexte, ce qui sous-estime le gas d'exécution :
    ///      - le stockage déjà lu y reste « chaud » (EIP-2929) : corrigé ici par `vm.cool` ;
    ///      - un emplacement écrit plus tôt dans le scénario puis remis à zéro coûte 100 gas
    ///        au lieu de 2 900 (EIP-2200, valeur d'origine prise au début de la simulation) :
    ///        non corrigeable, d'où les limites mesurées sur la chaîne. Sur Arbitrum Sepolia,
    ///        une destruction validée en simulation avec 70 000 gas en a demandé ~79 000
    ///        (2026-11-18).
    function _refroidir(address compte) internal {
        address implementation = address(uint160(uint256(vm.load(address(registre), ERC1967_IMPLEMENTATION))));
        address[9] memory adresses = [
            address(registre), implementation, address(paymaster), address(EP), compte,
            CompteSafePasskey.SAFE_L2_141, CompteSafePasskey.SAFE_4337_MODULE_030,
            CompteSafePasskey.WEBAUTHN_SHARED_SIGNER_021, CompteSafePasskey.FCL_P256_VERIFIER_021
        ];
        for (uint256 i; i < adresses.length; i++) {
            vm.cool(adresses[i]);
        }
    }

    function _exigerSucces() internal view {
        bytes32 evenement = keccak256("UserOperationEvent(bytes32,address,address,uint256,bool,uint256,uint256)");
        Vm.Log[] memory journaux = vm.getRecordedLogs();
        for (uint256 i; i < journaux.length; i++) {
            if (journaux[i].emitter == address(EP) && journaux[i].topics[0] == evenement) {
                (, bool succes,,) = abi.decode(journaux[i].data, (uint256, bool, uint256, uint256));
                require(succes, "operation echouee");
                return;
            }
        }
        revert("UserOperationEvent absent");
    }

    function _statut(uint256 id, RegistreJetons.Statut s) internal pure returns (bytes memory) {
        return abi.encodeCall(RegistreJetons.modifierStatut, (id, s));
    }

    function _transfert(address de, address vers, uint256 id) internal pure returns (bytes memory) {
        return abi.encodeCall(IERC721.transferFrom, (de, vers, id));
    }
}
