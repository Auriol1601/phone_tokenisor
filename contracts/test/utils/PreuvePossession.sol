// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {RegistreJetons} from "../../src/RegistreJetons.sol";

/// @title Preuve de possession d'un jeton (CU1), implémentation de référence du vérificateur
/// @notice Le vérificateur (acquéreur, forces de l'ordre…) tire un défi ; le détenteur le
///         signe avec la passkey de son compte ; le vérificateur contrôle, **en lecture seule
///         sur la chaîne** et sans l'éditeur :
///         1. l'échéance du défi ;
///         2. `ownerOf(idJeton) == detenteur` ;
///         3. `isValidSignature` (ERC-1271) du compte détenteur sur le condensat EIP-712 ;
///         4. le statut du jeton (volé ou perdu : signalé, pas « valide »).
/// @dev Référence pour les tests et pour les applications (décision 0012). En production, la
///      même vérification se fait hors chaîne par `eth_call` sur n'importe quel nœud. Aucun
///      contrat vérificateur n'est déployé.
///
///      Le rejeu est empêché par le vérificateur lui-même : il ne compare la réponse qu'à
///      un défi qu'il vient de tirer (nonce aléatoire à usage unique, échéance courte).
library PreuvePossession {
    /// @notice Défi signé par le détenteur. Domaine EIP-712 : nom, version, chaîne, registre.
    struct Defi {
        uint256 idJeton;
        address detenteur; // compte détenteur, lu par le vérificateur avec ownerOf
        bytes32 nonce; // aléatoire, tiré par le vérificateur, à usage unique
        uint64 echeance; // horodatage Unix au-delà duquel la preuve est refusée
        string verificateur; // qui demande la preuve, affiché au détenteur avant signature
        bytes32 divulgation; // condensat de la présentation SD-JWT liée, 0 sinon (décision 0006)
    }

    enum Verdict {
        Valide,
        Expire,
        JetonInconnu,
        AutreDetenteur,
        SignatureInvalide,
        JetonVole,
        JetonPerdu
    }

    string internal constant NOM = "PhoneTok";
    string internal constant VERSION = "1";

    bytes32 internal constant TYPE_DOMAINE =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 internal constant TYPE_DEFI = keccak256(
        "PreuveDePossession(uint256 idJeton,address detenteur,bytes32 nonce,uint64 echeance,string verificateur,bytes32 divulgation)"
    );

    bytes32 internal constant SUFFIXE_ERC6492 = 0x6492649264926492649264926492649264926492649264926492649264926492;

    /// @notice Condensat EIP-712 du défi, pour le registre `registre` de la chaîne `chaine`.
    function condensat(Defi memory d, address registre, uint256 chaine) internal pure returns (bytes32) {
        bytes32 domaine =
            keccak256(abi.encode(TYPE_DOMAINE, keccak256(bytes(NOM)), keccak256(bytes(VERSION)), chaine, registre));
        bytes32 structure = keccak256(
            abi.encode(
                TYPE_DEFI, d.idJeton, d.detenteur, d.nonce, d.echeance, keccak256(bytes(d.verificateur)), d.divulgation
            )
        );
        return keccak256(abi.encodePacked(bytes1(0x19), bytes1(0x01), domaine, structure));
    }

    /// @notice Vérification en lecture seule, pour un compte déjà déployé (ou une adresse
    ///         classique : signature ECDSA).
    function verifier(Defi memory d, address registre, bytes memory signature, uint256 maintenant)
        internal
        view
        returns (Verdict)
    {
        if (maintenant > d.echeance) return Verdict.Expire;
        RegistreJetons r = RegistreJetons(registre);
        try r.ownerOf(d.idJeton) returns (address detenteur) {
            if (detenteur != d.detenteur) return Verdict.AutreDetenteur;
        } catch {
            return Verdict.JetonInconnu;
        }
        // ERC-1271 : un compte qui rejette (revert) ou ne répond pas la valeur magique est refusé.
        if (!SignatureChecker.isValidSignatureNow(d.detenteur, condensat(d, registre, block.chainid), signature)) {
            return Verdict.SignatureInvalide;
        }
        RegistreJetons.Statut statut = r.jeton(d.idJeton).statut;
        if (statut == RegistreJetons.Statut.Vole) return Verdict.JetonVole;
        if (statut == RegistreJetons.Statut.Perdu) return Verdict.JetonPerdu;
        return Verdict.Valide;
    }

    /// @notice Vérification ERC-6492 : si la signature est enveloppée et le compte pas encore
    ///         déployé, simule d'abord son déploiement par la fabrique.
    /// @dev Modifie l'état : à exécuter dans un `eth_call` (ou entre un instantané et son
    ///      rétablissement dans les tests), jamais dans une transaction.
    function verifierErc6492(Defi memory d, address registre, bytes memory signature, uint256 maintenant)
        internal
        returns (Verdict)
    {
        if (signature.length >= 32 && _suffixe(signature) == SUFFIXE_ERC6492) {
            bytes memory enveloppe = new bytes(signature.length - 32);
            for (uint256 i; i < enveloppe.length; i++) {
                enveloppe[i] = signature[i];
            }
            (address fabrique, bytes memory deploiement, bytes memory interieure) =
                abi.decode(enveloppe, (address, bytes, bytes));
            if (d.detenteur.code.length == 0) {
                (bool ok,) = fabrique.call(deploiement);
                if (!ok || d.detenteur.code.length == 0) return Verdict.SignatureInvalide;
            }
            signature = interieure;
        }
        return verifier(d, registre, signature, maintenant);
    }

    function _suffixe(bytes memory signature) private pure returns (bytes32 s) {
        assembly ("memory-safe") {
            s := mload(add(signature, mload(signature)))
        }
    }
}
