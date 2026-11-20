// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {PackedUserOperation} from "@openzeppelin/contracts/interfaces/IERC4337.sol";
import {
    CompteSafePasskey,
    ISafe,
    ISafe4337Module,
    ISafeModuleSetup,
    ISafeProxyFactory,
    ISafeWebAuthnSharedSigner,
    IMultiSend
} from "./CompteSafePasskey.sol";

/// @dev Module de récupération sociale de Candide, v0.2.0 (audits Ackee, Nethermind,
///      Certora ; corrige les constats de Certora). Source vérifiée sur Sourcify.
interface ISocialRecoveryModule {
    struct SignatureData {
        address signer;
        bytes signature;
    }

    struct RecoveryRequest {
        uint256 guardiansApprovalCount;
        uint256 newThreshold;
        uint256 nonce;
        uint64 executableAt;
        address[] newOwners;
    }

    function VERSION() external view returns (string memory);
    function addGuardianWithThreshold(address guardian, uint256 threshold) external;
    function revokeGuardianWithThreshold(address prevGuardian, address guardian, uint256 threshold) external;
    function confirmRecovery(address wallet, address[] calldata newOwners, uint256 newThreshold, uint256 nonce, bool execute)
        external;
    function multiConfirmRecovery(
        address wallet,
        address[] calldata newOwners,
        uint256 newThreshold,
        uint256 nonce,
        SignatureData[] memory signatures,
        bool execute
    ) external;
    function executeRecovery(address wallet, address[] calldata newOwners, uint256 newThreshold) external;
    function finalizeRecovery(address wallet) external;
    function cancelRecovery() external;
    function getRecoveryRequest(address wallet) external view returns (RecoveryRequest memory);
    function getRecoveryHash(address wallet, address[] memory newOwners, uint256 newThreshold, uint256 nonce)
        external
        view
        returns (bytes32);
    function nonce(address wallet) external view returns (uint256);
    function isGuardian(address wallet, address guardian) external view returns (bool);
    function threshold(address wallet) external view returns (uint256);
    function getGuardians(address wallet) external view returns (address[] memory);
}

/// @dev Fabrique des signataires WebAuthn propres à une passkey (contrats passkey Safe v0.2.1).
interface ISafeWebAuthnSignerFactory {
    function getSigner(uint256 x, uint256 y, uint176 verifiers) external view returns (address);
    function createSigner(uint256 x, uint256 y, uint176 verifiers) external returns (address);
}

/// @dev Transactions Safe v1.4.1 signées par les propriétaires et relayées par un tiers.
interface ISafeTransactions {
    function nonce() external view returns (uint256);
    function isOwner(address owner) external view returns (bool);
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

/// @title Récupération d'un compte Safe protégé par passkey, par des gardiens
/// @notice Le compte est créé avec le module de récupération de Candide activé et ses
///         gardiens inscrits ; une passkey perdue est remplacée, sur décision d'un quorum de
///         gardiens et après un délai de garde, par une nouvelle passkey, sous la forme d'un
///         signataire WebAuthn propre à cette passkey.
/// @dev Le signataire partagé WebAuthn garde la clé de la passkey dans le stockage du compte :
///      un module ne peut que remplacer des propriétaires (`swapOwner`), pas reconfigurer ce
///      stockage. La nouvelle passkey devient donc un propriétaire distinct, le signataire
///      créé par la fabrique Safe pour sa clé publique. Les assertions WebAuthn ont le même
///      format ; seule change l'adresse du signataire dans la signature de contrat.
library RecuperationGardiens {
    /// @dev Module v0.2.0 au délai de garde de 3 minutes, pour les essais sur testnet.
    ISocialRecoveryModule internal constant MODULE_3_MINUTES =
        ISocialRecoveryModule(0x4dF6081A82E07A7cD99aEf91C72d12a5138e468B);
    /// @dev Variantes de production (mêmes adresses sur toutes les chaînes prises en charge).
    ISocialRecoveryModule internal constant MODULE_3_JOURS =
        ISocialRecoveryModule(0x00480F5ecC008995469fA7e12c70Ef3DC9FEe7fD);
    ISocialRecoveryModule internal constant MODULE_7_JOURS =
        ISocialRecoveryModule(0xEaC444E2F28469E641215F129874Aff8294cAfE0);

    ISafeWebAuthnSignerFactory internal constant FABRIQUE_SIGNATAIRES_021 =
        ISafeWebAuthnSignerFactory(0x1d31F259eE307358a26dFb23EB365939E8641195);

    /// @notice Données d'initialisation du Safe : comme {CompteSafePasskey.initialiseur}, plus
    ///         le module de récupération activé et les gardiens inscrits avec leur seuil.
    /// @dev Les gardiens sont inscrits par des appels simples du MultiSend, exécuté par appel
    ///      délégué depuis le compte : le module voit le compte comme appelant. Le seuil
    ///      croît avec le nombre de gardiens inscrits (il ne peut pas le dépasser).
    function initialiseur(
        CompteSafePasskey.Passkey memory p,
        ISocialRecoveryModule module,
        address[] memory gardiens,
        uint256 seuil
    ) internal pure returns (bytes memory) {
        address[] memory modules = new address[](2);
        modules[0] = CompteSafePasskey.SAFE_4337_MODULE_030;
        modules[1] = address(module);
        bytes memory activerModules = abi.encodeCall(ISafeModuleSetup.enableModules, (modules));
        bytes memory configurerPasskey = abi.encodeCall(
            ISafeWebAuthnSharedSigner.configure,
            (ISafeWebAuthnSharedSigner.Signer(p.x, p.y, CompteSafePasskey.verificateurs()))
        );
        // MultiSend : opération (0 = appel, 1 = appel délégué) ‖ cible ‖ valeur ‖ longueur ‖ données.
        bytes memory transactions = abi.encodePacked(
            uint8(1),
            CompteSafePasskey.SAFE_MODULE_SETUP_030,
            uint256(0),
            activerModules.length,
            activerModules,
            uint8(1),
            CompteSafePasskey.WEBAUTHN_SHARED_SIGNER_021,
            uint256(0),
            configurerPasskey.length,
            configurerPasskey
        );
        for (uint256 i; i < gardiens.length; i++) {
            bytes memory ajout =
                abi.encodeCall(ISocialRecoveryModule.addGuardianWithThreshold, (gardiens[i], i + 1 < seuil ? i + 1 : seuil));
            transactions = abi.encodePacked(transactions, uint8(0), address(module), uint256(0), ajout.length, ajout);
        }
        address[] memory proprietaires = new address[](1);
        proprietaires[0] = CompteSafePasskey.WEBAUTHN_SHARED_SIGNER_021;
        return abi.encodeCall(
            ISafe.setup,
            (
                proprietaires,
                1,
                CompteSafePasskey.MULTI_SEND_141,
                abi.encodeCall(IMultiSend.multiSend, (transactions)),
                CompteSafePasskey.SAFE_4337_MODULE_030,
                address(0),
                0,
                payable(address(0))
            )
        );
    }

    /// @notice Adresse du compte créé avec `init` (CREATE2), connue avant son déploiement.
    function adresse(bytes memory init, uint256 sel) internal pure returns (address) {
        bytes32 salt = keccak256(abi.encodePacked(keccak256(init), sel));
        bytes memory code = abi.encodePacked(
            ISafeProxyFactory(CompteSafePasskey.SAFE_PROXY_FACTORY_141).proxyCreationCode(),
            uint256(uint160(CompteSafePasskey.SAFE_L2_141))
        );
        return address(
            uint160(
                uint256(
                    keccak256(
                        abi.encodePacked(bytes1(0xff), CompteSafePasskey.SAFE_PROXY_FACTORY_141, salt, keccak256(code))
                    )
                )
            )
        );
    }

    /// @notice Déploie le compte par la fabrique Safe : n'importe qui peut le faire, les
    ///         données d'initialisation sont publiques.
    function deployer(bytes memory init, uint256 sel) internal returns (address) {
        return ISafeProxyFactory(CompteSafePasskey.SAFE_PROXY_FACTORY_141).createProxyWithNonce(
            CompteSafePasskey.SAFE_L2_141, init, sel
        );
    }

    /// @notice Signataire WebAuthn propre à la passkey : adresse déterministe, connue avant
    ///         son déploiement, que n'importe qui peut déployer par la fabrique.
    function signataire(CompteSafePasskey.Passkey memory p) internal view returns (address) {
        return FABRIQUE_SIGNATAIRES_021.getSigner(p.x, p.y, CompteSafePasskey.verificateurs());
    }

    function creerSignataire(CompteSafePasskey.Passkey memory p) internal returns (address) {
        return FABRIQUE_SIGNATAIRES_021.createSigner(p.x, p.y, CompteSafePasskey.verificateurs());
    }

    /// @notice Signature de contrat Safe (v = 0) au nom de `signataire_`.
    function signatureContrat(address signataire_, bytes memory assertion) internal pure returns (bytes memory) {
        return abi.encodePacked(
            bytes32(uint256(uint160(signataire_))), uint256(65), uint8(0), assertion.length, assertion
        );
    }

    /// @notice Signe une opération ERC-4337 avec la passkey, au nom de son signataire propre.
    function signerOperation(PackedUserOperation memory op, CompteSafePasskey.Passkey memory p, address signataire_)
        internal
        view
        returns (bytes memory)
    {
        op.signature = new bytes(12);
        bytes32 defi = ISafe4337Module(CompteSafePasskey.SAFE_4337_MODULE_030).getOperationHash(op);
        return abi.encodePacked(
            uint48(0), uint48(0), signatureContrat(signataire_, CompteSafePasskey.signatureWebAuthn(defi, p))
        );
    }

    /// @notice Signature ERC-1271 du compte sur `condensat`, par la passkey, au nom de `signataire_`.
    function signerMessage(bytes32 condensat, address compte, CompteSafePasskey.Passkey memory p, address signataire_)
        internal
        view
        returns (bytes memory)
    {
        return signatureContrat(
            signataire_, CompteSafePasskey.signatureWebAuthn(CompteSafePasskey.messageSafe(condensat, compte), p)
        );
    }

    /// @notice Condensat d'une transaction Safe d'appel simple, sans remboursement : le
    ///         relais paie lui-même le gaz.
    function condensatTransaction(address compte, address cible, bytes memory donnees) internal view returns (bytes32) {
        ISafeTransactions safe = ISafeTransactions(compte);
        return safe.getTransactionHash(cible, 0, donnees, 0, 0, 0, 0, address(0), address(0), safe.nonce());
    }

    /// @notice Signature d'une transaction Safe par la passkey (le Safe 1.4.1 transmet au
    ///         signataire les données encodées dont le condensat est signé).
    function signerTransaction(bytes32 condensat, CompteSafePasskey.Passkey memory p, address signataire_)
        internal
        pure
        returns (bytes memory)
    {
        return signatureContrat(signataire_, CompteSafePasskey.signatureWebAuthn(condensat, p));
    }

    /// @notice Relaie une transaction Safe signée ; le relais (`msg.sender`) paie le gaz.
    function relayer(address compte, address cible, bytes memory donnees, bytes memory signature) internal {
        ISafeTransactions(compte).execTransaction(
            cible, 0, donnees, 0, 0, 0, 0, address(0), payable(address(0)), signature
        );
    }

    /// @notice Trie les confirmations par adresse de gardien croissante (exigé par le module).
    function trier(ISocialRecoveryModule.SignatureData[] memory s) internal pure {
        for (uint256 i = 1; i < s.length; i++) {
            for (uint256 j = i; j > 0 && s[j - 1].signer > s[j].signer; j--) {
                (s[j - 1], s[j]) = (s[j], s[j - 1]);
            }
        }
    }
}
