// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {IEntryPoint} from "@openzeppelin/contracts/interfaces/IERC4337.sol";
import {RegistreJetons} from "../../src/RegistreJetons.sol";
import {PaymasterRegistre} from "../../src/PaymasterRegistre.sol";

/// @dev Safe v1.4.1 en multisignature : création, configuration, transactions signées.
interface ISafeMultisig {
    function setup(
        address[] calldata owners,
        uint256 threshold,
        address to,
        bytes calldata data,
        address fallbackHandler,
        address paymentToken,
        uint256 payment,
        address payable paymentReceiver
    ) external;
    function getOwners() external view returns (address[] memory);
    function getThreshold() external view returns (uint256);
    function isOwner(address owner) external view returns (bool);
    function nonce() external view returns (uint256);
    function getTransactionHash(
        address to,
        uint256 value,
        bytes calldata data,
        uint8 operation,
        uint256 safeTxGas,
        uint256 baseGas,
        uint256 gasPrice,
        address gasToken,
        address refundReceiver,
        uint256 nonce
    ) external view returns (bytes32);
    function execTransaction(
        address to,
        uint256 value,
        bytes calldata data,
        uint8 operation,
        uint256 safeTxGas,
        uint256 baseGas,
        uint256 gasPrice,
        address gasToken,
        address payable refundReceiver,
        bytes memory signatures
    ) external payable returns (bool);
}

/// @dev Fonction de mise à jour d'un proxy UUPS (OpenZeppelin `UUPSUpgradeable`).
interface IMiseAJourUUPS {
    function upgradeToAndCall(address nouvelleImplementation, bytes calldata donnees) external payable;
}

interface IFabriqueSafe {
    function createProxyWithNonce(address singleton, bytes memory initializer, uint256 saltNonce)
        external
        returns (address proxy);
}

/// @title Gouvernance du registre : timelock d'OpenZeppelin piloté par une Safe de l'éditeur
/// @notice Configuration retenue par la décision 0005 (section « Gouvernance ») :
///         - `TimelockController` d'OpenZeppelin, délai d'au moins 7 jours hors testnet,
///           proposeur et annulateur : la Safe seule ; exécution ouverte à tous après le
///           délai ; auto-administré (aucun administrateur extérieur) ;
///         - Safe v1.4.1 en multisignature (2 sur 3 au pilote), sans module ;
///         - registre : `DEFAULT_ADMIN_ROLE` et `METTEUR_A_JOUR` au timelock,
///           `GESTIONNAIRE_REVENDEURS` à la Safe (autorisation et révocation directes) ;
///         - paymaster : propriété de la Safe (retrait des fonds direct) ;
///         - l'adresse de déploiement ne garde aucun rôle.
///         Aucun contrat de gouvernance propre : contrats audités d'OpenZeppelin et de Safe.
/// @dev Fonctions internes, sans code de triche : utilisées telles quelles par les scripts
///      (dans une diffusion) et par les tests.
library Gouvernance {
    /// @dev Contrats Safe v1.4.1, aux mêmes adresses sur toutes les chaînes (dont Arbitrum
    ///      Sepolia et Arbitrum One, vérifié le 2026-11-20).
    address internal constant SAFE_L2_141 = 0x29fcB43b46531BcA003ddC8FCB67FFE91900C762;
    address internal constant FABRIQUE_SAFE_141 = 0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67;
    address internal constant GESTIONNAIRE_REPLI_141 = 0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99;

    /// @notice Délai minimal du timelock hors testnet (décision 0005).
    uint256 internal constant DELAI_MINIMUM = 7 days;

    struct Configuration {
        address[] signataires; // propriétaires de la Safe (portefeuilles matériels en production)
        uint256 seuil; // signatures exigées
        uint256 delai; // délai du timelock, en secondes
        uint256 selSafe; // sel de la fabrique Safe (adresse déterministe)
    }

    struct Deploiement {
        address multisig;
        TimelockController timelock;
        RegistreJetons registre;
        address implementation;
        PaymasterRegistre paymaster;
    }

    // ---------------------------------------------------------------------
    // Configuration
    // ---------------------------------------------------------------------

    /// @notice Refuse une configuration plus faible que celle de la décision 0005.
    /// @param testnet autorise un délai court (démonstration)
    function exigerConfiguration(Configuration memory c, bool testnet) internal pure {
        require(c.seuil >= 2, "Gouvernance : seuil d'au moins 2 signatures");
        require(c.signataires.length > c.seuil, "Gouvernance : plus de signataires que le seuil (perte d'une cle toleree)");
        require(testnet || c.delai >= DELAI_MINIMUM, "Gouvernance : delai d'au moins 7 jours hors testnet");
        require(c.delai > 0, "Gouvernance : delai nul");
    }

    /// @notice Vrai pour les réseaux de test où un délai court est permis.
    function estTestnet(uint256 chainId) internal pure returns (bool) {
        return chainId == 421614 || chainId == 31337;
    }

    // ---------------------------------------------------------------------
    // Création
    // ---------------------------------------------------------------------

    /// @notice Crée la Safe de l'éditeur par la fabrique Safe (adresse déterministe).
    function creerSafe(Configuration memory c) internal returns (address) {
        bytes memory init = abi.encodeCall(
            ISafeMultisig.setup,
            (c.signataires, c.seuil, address(0), "", GESTIONNAIRE_REPLI_141, address(0), 0, payable(address(0)))
        );
        return IFabriqueSafe(FABRIQUE_SAFE_141).createProxyWithNonce(SAFE_L2_141, init, c.selSafe);
    }

    /// @notice Timelock d'OpenZeppelin : la Safe propose et annule, tout le monde exécute
    ///         après le délai, aucun administrateur extérieur.
    function deployerTimelock(uint256 delai, address multisig) internal returns (TimelockController) {
        address[] memory proposeurs = new address[](1);
        proposeurs[0] = multisig; // reçoit aussi CANCELLER_ROLE
        address[] memory executeurs = new address[](1);
        executeurs[0] = address(0); // rôle ouvert : exécution par n'importe qui
        return new TimelockController(delai, proposeurs, executeurs, address(0));
    }

    /// @notice Déploiement réel complet : l'adresse qui déploie ne reçoit aucun rôle, à aucun
    ///         moment (les rôles sont attribués dès l'initialisation).
    function deployerTout(Configuration memory c, IEntryPoint entryPoint, address signataireSponsor)
        internal
        returns (Deploiement memory d)
    {
        d.multisig = creerSafe(c);
        d.timelock = deployerTimelock(c.delai, d.multisig);
        d.implementation = address(new RegistreJetons());
        d.registre = RegistreJetons(
            address(
                new ERC1967Proxy(
                    d.implementation,
                    abi.encodeCall(
                        RegistreJetons.initialize, (address(d.timelock), d.multisig, address(d.timelock))
                    )
                )
            )
        );
        d.paymaster = new PaymasterRegistre(entryPoint, address(d.registre), signataireSponsor, d.multisig);
    }

    /// @notice Transfère la gouvernance d'un déploiement existant, puis l'appelant renonce à
    ///         tous ses rôles. L'appelant (`address(this)` dans un test, l'expéditeur diffusé
    ///         dans un script) doit détenir les trois rôles et la propriété du paymaster.
    /// @dev Attribution d'abord, renonciation ensuite, `DEFAULT_ADMIN_ROLE` en dernier.
    function transfererGouvernance(
        RegistreJetons registre,
        PaymasterRegistre paymaster,
        TimelockController timelock,
        address multisig,
        address appelant
    ) internal {
        registre.grantRole(registre.DEFAULT_ADMIN_ROLE(), address(timelock));
        registre.grantRole(registre.METTEUR_A_JOUR(), address(timelock));
        registre.grantRole(registre.GESTIONNAIRE_REVENDEURS(), multisig);
        if (address(paymaster) != address(0)) paymaster.transferOwnership(multisig);

        registre.renounceRole(registre.GESTIONNAIRE_REVENDEURS(), appelant);
        registre.renounceRole(registre.METTEUR_A_JOUR(), appelant);
        registre.renounceRole(registre.DEFAULT_ADMIN_ROLE(), appelant);
    }

    // ---------------------------------------------------------------------
    // Vérification
    // ---------------------------------------------------------------------

    /// @notice Vérifie la configuration de gouvernance ; échoue avec un message sinon.
    /// @dev Sans `AccessControlEnumerable`, on vérifie les adresses connues ; un tiers
    ///      reconstitue la liste complète des détenteurs par les événements `RoleGranted`
    ///      et `RoleRevoked`.
    function verifier(Deploiement memory d, Configuration memory c, address deployeur) internal view {
        verifierRoles(d, c.delai, deployeur);
        verifierSafe(d.multisig, c, deployeur);
    }

    /// @notice Rôles du registre, du timelock et du paymaster (la Safe n'est vue que comme
    ///         une adresse).
    function verifierRoles(Deploiement memory d, uint256 delai, address deployeur) internal view {
        RegistreJetons r = d.registre;
        address t = address(d.timelock);
        bytes32 admin = r.DEFAULT_ADMIN_ROLE();
        bytes32 maj = r.METTEUR_A_JOUR();
        bytes32 gest = r.GESTIONNAIRE_REVENDEURS();

        // Registre
        require(r.hasRole(admin, t), "Registre : DEFAULT_ADMIN_ROLE absent du timelock");
        require(r.hasRole(maj, t), "Registre : METTEUR_A_JOUR absent du timelock");
        require(r.hasRole(gest, d.multisig), "Registre : GESTIONNAIRE_REVENDEURS absent de la Safe");
        require(!r.hasRole(admin, d.multisig) && !r.hasRole(maj, d.multisig), "Registre : la Safe contourne le timelock");
        require(!r.hasRole(gest, t), "Registre : le timelock ne gere pas les revendeurs");
        require(
            !r.hasRole(admin, deployeur) && !r.hasRole(maj, deployeur) && !r.hasRole(gest, deployeur),
            "Registre : role residuel du deployeur"
        );

        // Timelock
        TimelockController tl = d.timelock;
        require(tl.getMinDelay() == delai, "Timelock : delai inattendu");
        require(tl.hasRole(tl.PROPOSER_ROLE(), d.multisig), "Timelock : la Safe ne propose pas");
        require(tl.hasRole(tl.CANCELLER_ROLE(), d.multisig), "Timelock : la Safe n'annule pas");
        require(tl.hasRole(tl.EXECUTOR_ROLE(), address(0)), "Timelock : execution non ouverte");
        require(tl.hasRole(tl.DEFAULT_ADMIN_ROLE(), t), "Timelock : pas auto-administre");
        require(
            !tl.hasRole(tl.DEFAULT_ADMIN_ROLE(), deployeur) && !tl.hasRole(tl.PROPOSER_ROLE(), deployeur)
                && !tl.hasRole(tl.CANCELLER_ROLE(), deployeur),
            "Timelock : role residuel du deployeur"
        );

        // Paymaster
        if (address(d.paymaster) != address(0)) {
            require(d.paymaster.owner() == d.multisig, "Paymaster : proprietaire autre que la Safe");
        }
    }

    /// @notice Signataires et seuil de la Safe ; le déployeur n'en fait pas partie.
    function verifierSafe(address multisig, Configuration memory c, address deployeur) internal view {
        ISafeMultisig safe = ISafeMultisig(multisig);
        require(safe.getThreshold() == c.seuil, "Safe : seuil inattendu");
        require(safe.getOwners().length == c.signataires.length, "Safe : nombre de signataires inattendu");
        for (uint256 i = 0; i < c.signataires.length; i++) {
            require(safe.isOwner(c.signataires[i]), "Safe : signataire manquant");
        }
        require(!safe.isOwner(deployeur), "Safe : le deployeur est signataire");
    }

    // ---------------------------------------------------------------------
    // Opérations
    // ---------------------------------------------------------------------

    /// @notice Appel de mise à jour du registre, à programmer dans le timelock.
    function donneesMiseAJour(address implementation) internal pure returns (bytes memory) {
        return abi.encodeCall(IMiseAJourUUPS.upgradeToAndCall, (implementation, ""));
    }

    /// @notice Sel d'une opération de mise à jour, dérivé de l'implémentation visée.
    function selMiseAJour(address implementation) internal pure returns (bytes32) {
        return keccak256(abi.encode("phonetok.mise-a-jour", implementation));
    }

    /// @notice Condensat d'une transaction Safe d'appel simple, sans remboursement : le
    ///         relais paie lui-même le gaz.
    function condensatSafe(address multisig, address cible, bytes memory donnees) internal view returns (bytes32) {
        ISafeMultisig safe = ISafeMultisig(multisig);
        return safe.getTransactionHash(cible, 0, donnees, 0, 0, 0, 0, address(0), address(0), safe.nonce());
    }

    /// @notice Assemble des signatures ECDSA (v = 27 ou 28) dans l'ordre croissant des
    ///         adresses des signataires, exigé par Safe.
    function assemblerSignatures(address[] memory signataires, bytes[] memory signatures)
        internal
        pure
        returns (bytes memory assemblees)
    {
        for (uint256 i = 1; i < signataires.length; i++) {
            for (uint256 j = i; j > 0 && signataires[j - 1] > signataires[j]; j--) {
                (signataires[j - 1], signataires[j]) = (signataires[j], signataires[j - 1]);
                (signatures[j - 1], signatures[j]) = (signatures[j], signatures[j - 1]);
            }
        }
        for (uint256 i = 0; i < signatures.length; i++) {
            assemblees = bytes.concat(assemblees, signatures[i]);
        }
    }

    /// @notice Relaie une transaction Safe signée ; le relais (`msg.sender`) paie le gaz.
    function executerParLaSafe(address multisig, address cible, bytes memory donnees, bytes memory signatures)
        internal
    {
        require(
            ISafeMultisig(multisig).execTransaction(
                cible, 0, donnees, 0, 0, 0, 0, address(0), payable(address(0)), signatures
            ),
            "Safe : transaction echouee"
        );
    }
}
