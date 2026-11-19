// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {IEntryPoint, PackedUserOperation} from "@openzeppelin/contracts/interfaces/IERC4337.sol";
import {PaymasterSigner} from "@openzeppelin/contracts/account/paymaster/extensions/PaymasterSigner.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {RegistreJetons} from "./RegistreJetons.sol";

/// @title Paymaster ERC-4337 de l'éditeur, limité au registre des jetons
/// @notice Paie le gas des opérations des comptes intelligents (décision 0004), à deux
///         conditions cumulatives :
///         1. l'opération est un appel simple, sans valeur, d'une fonction autorisée du
///            registre (émission, transfert, changement de statut, destruction) ;
///         2. le service de sponsoring de l'éditeur l'a signée (paymaster « vérifiant ») :
///            les règles contre l'abus (revendeur autorisé, quotas par jeton et par période)
///            s'appliquent hors chaîne, avant la signature.
///         Sans ce paymaster, les comptes restent utilisables : ils paient eux-mêmes le gas
///         (mode de repli, décision 0004).
/// @dev Validation sans état : le paymaster ne lit que des immuables, ce qui le dispense
///      de mise en jeu (stake) auprès des bundlers (ERC-7562).
///
///      Format de `callData` reconnu : `executeUserOp(to, value, data, operation)` du module
///      Safe 4337 (décision 0007). Un autre type de compte exigerait d'adapter
///      {_appelAutorise}.
///
///      Format de `paymasterData` (OpenZeppelin {PaymasterSigner}) :
///      `validAfter (6 octets) ‖ validUntil (6 octets) ‖ signature ECDSA (65 octets)`.
contract PaymasterRegistre is PaymasterSigner, Ownable {
    /// @dev `executeUserOp(address,uint256,bytes,uint8)` et sa variante, module Safe 4337 v0.3.0.
    bytes4 internal constant EXECUTE_USER_OP = 0x7bb37428;
    bytes4 internal constant EXECUTE_USER_OP_WITH_ERROR_STRING = 0x541d63c8;

    /// @notice Point d'entrée ERC-4337 (v0.7 pour le module Safe 4337 v0.3.0).
    IEntryPoint public immutable ENTRY_POINT;
    /// @notice Seul contrat dont les appels sont sponsorisés.
    address public immutable REGISTRE;
    /// @notice Clé du service de sponsoring de l'éditeur.
    address public immutable SIGNATAIRE;

    error AppelNonSponsorise();
    error AdresseNulle();

    constructor(IEntryPoint entryPoint_, address registre, address signataire, address proprietaire)
        EIP712("PaymasterRegistre", "1")
        Ownable(proprietaire)
    {
        if (address(entryPoint_) == address(0) || registre == address(0) || signataire == address(0)) {
            revert AdresseNulle();
        }
        ENTRY_POINT = entryPoint_;
        REGISTRE = registre;
        SIGNATAIRE = signataire;
    }

    function entryPoint() public view override returns (IEntryPoint) {
        return ENTRY_POINT;
    }

    /// @notice Condensat EIP-712 que le service de sponsoring signe pour cette opération.
    /// @dev Couvre l'expéditeur, le nonce, `initCode`, `callData` et les limites de gas,
    ///      mais pas la signature du compte, calculée ensuite.
    function condensatASigner(PackedUserOperation calldata userOp, uint48 validAfter, uint48 validUntil)
        external
        view
        returns (bytes32)
    {
        return _signableUserOpHash(userOp, validAfter, validUntil);
    }

    /// @notice Vrai si l'opération appelle une fonction sponsorisée du registre.
    function appelAutorise(bytes calldata callData) external view returns (bool) {
        return _appelAutorise(callData);
    }

    // --- Gestion des fonds (propriétaire : l'éditeur) ---

    /// @notice Alimente le dépôt du paymaster auprès du point d'entrée. Ouvert à tous.
    function deposer() external payable {
        _deposit(msg.value);
    }

    /// @notice Solde disponible pour sponsoriser (supervision, décision 0004).
    function solde() external view returns (uint256) {
        return ENTRY_POINT.balanceOf(address(this));
    }

    function retirer(address payable vers, uint256 montant) external onlyOwner {
        _withdraw(vers, montant);
    }

    function ajouterMise(uint32 delaiDeRetrait) external payable onlyOwner {
        _addStake(msg.value, delaiDeRetrait);
    }

    function debloquerMise() external onlyOwner {
        _unlockStake();
    }

    function retirerMise(address payable vers) external onlyOwner {
        _withdrawStake(vers);
    }

    // --- Validation ---

    function _validatePaymasterUserOp(PackedUserOperation calldata userOp, bytes32 userOpHash, uint256 maxCost)
        internal
        override
        returns (bytes memory context, uint256 validationData)
    {
        if (!_appelAutorise(userOp.callData)) revert AppelNonSponsorise();
        return super._validatePaymasterUserOp(userOp, userOpHash, maxCost);
    }

    function _rawSignatureValidation(bytes32 hash, bytes calldata signature) internal view override returns (bool) {
        (address recupere, ECDSA.RecoverError erreur,) = ECDSA.tryRecoverCalldata(hash, signature);
        return erreur == ECDSA.RecoverError.NoError && recupere == SIGNATAIRE;
    }

    function _appelAutorise(bytes calldata callData) internal view returns (bool) {
        if (callData.length < 4) return false;
        bytes4 execution = bytes4(callData[:4]);
        if (execution != EXECUTE_USER_OP && execution != EXECUTE_USER_OP_WITH_ERROR_STRING) return false;

        (address cible, uint256 valeur, bytes memory donnees, uint8 operation) =
            abi.decode(callData[4:], (address, uint256, bytes, uint8));
        // operation 0 : appel simple. Un appel délégué (1) exécuterait du code arbitraire.
        if (cible != REGISTRE || valeur != 0 || operation != 0 || donnees.length < 4) return false;

        bytes4 fonction = bytes4(donnees);
        return fonction == RegistreJetons.emettre.selector || fonction == IERC721.transferFrom.selector
            || fonction == RegistreJetons.modifierStatut.selector || fonction == RegistreJetons.detruire.selector;
    }
}
