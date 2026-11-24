// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Vm} from "forge-std/Vm.sol";
import {IEntryPoint, PackedUserOperation} from "@openzeppelin/contracts/interfaces/IERC4337.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";

interface ISafeProxyFactory {
    function proxyCreationCode() external pure returns (bytes memory);
    function createProxyWithNonce(address singleton, bytes memory initializer, uint256 saltNonce)
        external
        returns (address proxy);
}

interface ISafe {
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
    function isModuleEnabled(address module) external view returns (bool);
}

interface ISafe4337Module {
    function getOperationHash(PackedUserOperation calldata userOp) external view returns (bytes32);
    function executeUserOp(address to, uint256 value, bytes calldata data, uint8 operation) external;
}

interface ISafeModuleSetup {
    function enableModules(address[] calldata modules) external;
}

interface IMultiSend {
    function multiSend(bytes calldata transactions) external payable;
}

interface ISafeWebAuthnSharedSigner {
    struct Signer {
        uint256 x;
        uint256 y;
        uint176 verifiers;
    }

    function configure(Signer calldata signer) external;
    function getConfiguration(address account) external view returns (Signer memory);
}

/// @title Compte Safe protégé par une passkey (décision 0007), passkey simulée
/// @notice Construit et signe les opérations ERC-4337 d'un compte Safe dont le seul
///         propriétaire est une clé P-256, comme une passkey WebAuthn.
/// @dev Contrats Safe audités et déjà déployés, aux mêmes adresses sur toutes les chaînes
///      (fabrique déterministe), dont Arbitrum Sepolia et Arbitrum One :
///      Safe v1.4.1 (SafeL2), module Safe 4337 v0.3.0 (point d'entrée v0.7), contrats
///      passkey Safe v0.2.1 (signataire partagé WebAuthn, vérificateur P-256 FCL).
///
///      La passkey est **simulée** : une clé P-256 générée par Foundry signe exactement ce
///      que signerait un authentificateur WebAuthn (données d'authentificateur, JSON des
///      données client contenant le défi en base64url). L'application mobile utilisera
///      une vraie passkey de l'enclave sécurisée ; le contrat ne voit pas la différence.
library CompteSafePasskey {
    Vm private constant VM = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));

    IEntryPoint internal constant ENTRY_POINT_V07 = IEntryPoint(0x0000000071727De22E5E9d8BAf0edAc6f37da032);
    address internal constant SAFE_L2_141 = 0x29fcB43b46531BcA003ddC8FCB67FFE91900C762;
    address internal constant SAFE_PROXY_FACTORY_141 = 0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67;
    address internal constant MULTI_SEND_141 = 0x38869bf66a61cF6bDB996A6aE40D5853Fd43B526;
    address internal constant SAFE_4337_MODULE_030 = 0x75cf11467937ce3F2f357CE24ffc3DBF8fD5c226;
    address internal constant SAFE_MODULE_SETUP_030 = 0x2dd68b007B46fBe91B9A7c3EDa5A7a1063cB5b47;
    address internal constant WEBAUTHN_SHARED_SIGNER_021 = 0x94a4F6affBd8975951142c3999aEAB7ecee555c2;
    address internal constant FCL_P256_VERIFIER_021 = 0xA86e0054C51E4894D88762a017ECc5E5235f5DBA;
    /// @dev Précompilé P-256 de RIP-7212, actif sur Arbitrum depuis ArbOS 31.
    uint16 internal constant PRECOMPILE_P256 = 0x0100;

    /// @dev Ordre de la courbe P-256, pour normaliser `s` (forme basse).
    uint256 private constant N_P256 = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551;

    /// @dev Données d'authentificateur simulées : rpIdHash ‖ drapeaux (UP | UV) ‖ compteur.
    string internal constant RP_ID = "phonetok.test";
    /// @dev Champs du JSON des données client qui suivent `type` et `challenge`.
    string internal constant CHAMPS_CLIENT = '"origin":"https://phonetok.test","crossOrigin":false';

    struct Passkey {
        uint256 cle;
        uint256 x;
        uint256 y;
    }

    // --- Passkey et compte ---

    function nouvellePasskey(uint256 graine) internal pure returns (Passkey memory p) {
        p.cle = (uint256(keccak256(abi.encode("passkey-simulee", graine))) % (N_P256 - 1)) + 1;
        (p.x, p.y) = VM.publicKeyP256(p.cle);
    }

    /// @notice Précompilé RIP-7212 d'abord, vérificateur Solidity FCL en secours.
    function verificateurs() internal pure returns (uint176) {
        return (uint176(PRECOMPILE_P256) << 160) | uint176(uint160(FCL_P256_VERIFIER_021));
    }

    /// @notice Données d'initialisation du Safe : propriétaire unique = signataire partagé
    ///         WebAuthn configuré avec la passkey, module 4337 activé et gestionnaire de repli.
    function initialiseur(Passkey memory p) internal pure returns (bytes memory) {
        address[] memory modules = new address[](1);
        modules[0] = SAFE_4337_MODULE_030;
        bytes memory activerModule = abi.encodeCall(ISafeModuleSetup.enableModules, (modules));
        bytes memory configurerPasskey = abi.encodeCall(
            ISafeWebAuthnSharedSigner.configure, (ISafeWebAuthnSharedSigner.Signer(p.x, p.y, verificateurs()))
        );
        // MultiSend : opération (1 = appel délégué) ‖ cible ‖ valeur ‖ longueur ‖ données.
        bytes memory transactions = abi.encodePacked(
            uint8(1),
            SAFE_MODULE_SETUP_030,
            uint256(0),
            activerModule.length,
            activerModule,
            uint8(1),
            WEBAUTHN_SHARED_SIGNER_021,
            uint256(0),
            configurerPasskey.length,
            configurerPasskey
        );
        address[] memory proprietaires = new address[](1);
        proprietaires[0] = WEBAUTHN_SHARED_SIGNER_021;
        return abi.encodeCall(
            ISafe.setup,
            (
                proprietaires,
                1,
                MULTI_SEND_141,
                abi.encodeCall(IMultiSend.multiSend, (transactions)),
                SAFE_4337_MODULE_030,
                address(0),
                0,
                payable(address(0))
            )
        );
    }

    /// @notice Adresse du compte, connue avant son déploiement (CREATE2).
    function adresse(Passkey memory p, uint256 sel) internal pure returns (address) {
        bytes32 salt = keccak256(abi.encodePacked(keccak256(initialiseur(p)), sel));
        bytes memory code = abi.encodePacked(
            ISafeProxyFactory(SAFE_PROXY_FACTORY_141).proxyCreationCode(), uint256(uint160(SAFE_L2_141))
        );
        return VM.computeCreate2Address(salt, keccak256(code), SAFE_PROXY_FACTORY_141);
    }

    /// @notice `initCode` ERC-4337 : la première opération déploie le compte.
    function initCode(Passkey memory p, uint256 sel) internal pure returns (bytes memory) {
        return abi.encodePacked(
            SAFE_PROXY_FACTORY_141,
            abi.encodeCall(ISafeProxyFactory.createProxyWithNonce, (SAFE_L2_141, initialiseur(p), sel))
        );
    }

    // --- Opérations ---

    /// @notice Opération non signée : appel simple de `cible` par le compte.
    function operation(
        address compte,
        bytes memory codeInit,
        address cible,
        bytes memory donnees,
        uint128 gazVerification,
        uint128 gazAppel,
        uint256 gazPreVerification,
        uint128 prixMax
    ) internal view returns (PackedUserOperation memory op) {
        op.sender = compte;
        op.nonce = ENTRY_POINT_V07.getNonce(compte, 0);
        op.initCode = codeInit;
        op.callData = abi.encodeCall(ISafe4337Module.executeUserOp, (cible, 0, donnees, 0));
        op.accountGasLimits = bytes32((uint256(gazVerification) << 128) | gazAppel);
        op.preVerificationGas = gazPreVerification;
        // Pas de pourboire : Arbitrum ne les utilise pas.
        op.gasFees = bytes32(uint256(prixMax));
    }

    /// @notice En-tête de `paymasterAndData` : adresse et limites de gas du paymaster.
    function entetePaymaster(address paymaster, uint128 gazVerification, uint128 gazPostOp)
        internal
        pure
        returns (bytes memory)
    {
        return abi.encodePacked(paymaster, gazVerification, gazPostOp);
    }

    /// @notice Signe l'opération avec la passkey, au format attendu par le module Safe 4337
    ///         et le signataire partagé WebAuthn. À appeler en dernier : le condensat couvre
    ///         `paymasterAndData`.
    function signer(PackedUserOperation memory op, Passkey memory p) internal view returns (bytes memory) {
        // Le module lit validAfter et validUntil dans les 12 premiers octets de la signature.
        op.signature = new bytes(12);
        bytes32 defi = ISafe4337Module(SAFE_4337_MODULE_030).getOperationHash(op);
        // validAfter = validUntil = 0 : sans limite de validité.
        return abi.encodePacked(uint48(0), uint48(0), signatureContrat(signatureWebAuthn(defi, p)));
    }

    // --- Messages hors chaîne (ERC-1271) ---

    /// @dev Types EIP-712 du Safe v1.4.1 et de son gestionnaire de repli.
    bytes32 internal constant TYPE_DOMAINE_SAFE = keccak256("EIP712Domain(uint256 chainId,address verifyingContract)");
    bytes32 internal constant TYPE_SAFE_MESSAGE = keccak256("SafeMessage(bytes message)");

    /// @notice Condensat que signe réellement la passkey quand le compte signe `condensat`.
    /// @dev `isValidSignature(bytes32,bytes)` du Safe passe par son gestionnaire de repli
    ///      (le module 4337, qui hérite du `CompatibilityFallbackHandler`) : celui-ci
    ///      enveloppe `condensat` dans un message EIP-712 `SafeMessage` dont le domaine est
    ///      **le compte et la chaîne**. Une signature d'un compte ne vaut donc pour aucun autre
    ///      compte, même protégé par la même passkey. Calculé localement : utilisable avant
    ///      le déploiement du compte (ERC-6492).
    function messageSafe(bytes32 condensat, address compte) internal view returns (bytes32) {
        bytes32 domaine = keccak256(abi.encode(TYPE_DOMAINE_SAFE, block.chainid, compte));
        bytes32 structure = keccak256(abi.encode(TYPE_SAFE_MESSAGE, keccak256(abi.encode(condensat))));
        return keccak256(abi.encodePacked(bytes1(0x19), bytes1(0x01), domaine, structure));
    }

    /// @notice Signature ERC-1271 du compte sur `condensat`, produite par la passkey.
    function signerMessage(bytes32 condensat, address compte, Passkey memory p) internal view returns (bytes memory) {
        return signatureContrat(signatureWebAuthn(messageSafe(condensat, compte), p));
    }

    /// @dev Suffixe ERC-6492 : signature d'un compte pas encore déployé.
    bytes32 internal constant SUFFIXE_ERC6492 = 0x6492649264926492649264926492649264926492649264926492649264926492;

    /// @notice Enveloppe ERC-6492 : fabrique et données de déploiement du compte, puis la
    ///         signature. Le vérificateur simule le déploiement avant `isValidSignature`.
    function envelopperErc6492(Passkey memory p, uint256 sel, bytes memory signature)
        internal
        pure
        returns (bytes memory)
    {
        bytes memory deploiement =
            abi.encodeCall(ISafeProxyFactory.createProxyWithNonce, (SAFE_L2_141, initialiseur(p), sel));
        return abi.encodePacked(abi.encode(SAFE_PROXY_FACTORY_141, deploiement, signature), SUFFIXE_ERC6492);
    }

    /// @notice Signature de contrat Safe (v = 0) : r = signataire, s = position des données,
    ///         puis longueur et assertion WebAuthn.
    function signatureContrat(bytes memory assertion) internal pure returns (bytes memory) {
        return abi.encodePacked(
            bytes32(uint256(uint160(WEBAUTHN_SHARED_SIGNER_021))), uint256(65), uint8(0), assertion.length, assertion
        );
    }

    /// @notice Assertion WebAuthn simulée sur `defi`, encodée pour la bibliothèque WebAuthn de Safe.
    function signatureWebAuthn(bytes32 defi, Passkey memory p) internal pure returns (bytes memory) {
        bytes memory donneesAuthentificateur = abi.encodePacked(sha256(bytes(RP_ID)), uint8(0x05), uint32(0));
        bytes memory jsonClient = abi.encodePacked(
            '{"type":"webauthn.get","challenge":"', Base64.encodeURL(abi.encodePacked(defi)), '",', CHAMPS_CLIENT, "}"
        );
        bytes32 message = sha256(abi.encodePacked(donneesAuthentificateur, sha256(jsonClient)));
        (bytes32 r, bytes32 s) = VM.signP256(p.cle, message);
        uint256 sBas = uint256(s) > N_P256 / 2 ? N_P256 - uint256(s) : uint256(s);
        return abi.encode(donneesAuthentificateur, CHAMPS_CLIENT, uint256(r), sBas);
    }
}
