// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {ERC721Upgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC721/ERC721Upgradeable.sol";
import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";

/// @title Registre des jetons de téléphones reconditionnés
/// @notice Un jeton ERC-721 par téléphone vendu. Le contrat ne connaît jamais l'IMEI :
///         il ne stocke que `HMAC-SHA-256(pepper, IMEI)` (constitution, art. 7 règle 1 ;
///         décision 0001). Règles de conception : décision 0005.
/// @dev Déployé derrière un proxy ERC-1967 (UUPS). Stockage propre en ERC-7201.
contract RegistreJetons is Initializable, ERC721Upgradeable, AccessControlUpgradeable, UUPSUpgradeable {
    // ---------------------------------------------------------------------
    // Types
    // ---------------------------------------------------------------------

    /// @notice Statut d'un jeton, modifiable par le seul détenteur.
    enum Statut {
        Actif,
        Vole,
        Perdu
    }

    /// @notice Données publiques d'un jeton.
    struct Jeton {
        bytes32 hmacImei; // HMAC-SHA-256(pepper, IMEI), jamais l'IMEI
        address revendeur; // revendeur émetteur (CU3 sans propriétaire)
        Statut statut;
        string cid; // CID IPFS de l'attestation chiffrée
    }

    /// @custom:storage-location erc7201:phonetokenisor.storage.RegistreJetons
    struct RegistreStorage {
        uint256 dernierId;
        mapping(uint256 idJeton => Jeton) jetons;
        mapping(bytes32 hmacImei => uint256 idJeton) jetonParHmac;
        mapping(address revendeur => bytes) clesRevendeurs;
    }

    // keccak256(abi.encode(uint256(keccak256("phonetokenisor.storage.RegistreJetons")) - 1)) & ~bytes32(uint256(0xff))
    bytes32 private constant EMPLACEMENT_STOCKAGE = 0x6d06e754b1da41ed8319e7afd515a0bda7c09529943560691c0be4bb23be9600;

    // ---------------------------------------------------------------------
    // Rôles
    // ---------------------------------------------------------------------

    /// @notice Autorise à émettre des jetons. Attribué uniquement via `autoriserRevendeur`.
    bytes32 public constant REVENDEUR = keccak256("REVENDEUR");
    /// @notice Gère la liste blanche des revendeurs (décision 0010).
    bytes32 public constant GESTIONNAIRE_REVENDEURS = keccak256("GESTIONNAIRE_REVENDEURS");
    /// @notice Autorise la mise à jour du contrat. Détenu par le timelock (décision 0005).
    ///         S'administre lui-même : voir {getRoleAdmin}.
    bytes32 public constant METTEUR_A_JOUR = keccak256("METTEUR_A_JOUR");

    // ---------------------------------------------------------------------
    // Événements
    // ---------------------------------------------------------------------

    event Emis(
        uint256 indexed idJeton, bytes32 indexed hmacImei, address indexed revendeur, address destinataire, string cid
    );
    event Transfere(uint256 indexed idJeton, address indexed de, address indexed vers);
    event StatutModifie(uint256 indexed idJeton, Statut ancien, Statut nouveau);
    event Detruit(uint256 indexed idJeton, bytes32 indexed hmacImei);
    event RevendeurAutorise(address indexed revendeur, bytes clePublique);
    event RevendeurRevoque(address indexed revendeur);

    // ---------------------------------------------------------------------
    // Erreurs
    // ---------------------------------------------------------------------

    error HmacInvalide();
    error CidVide();
    error ClePubliqueVide();
    error AdresseNulle();
    error HmacDejaEmis(bytes32 hmacImei, uint256 idJeton);
    error NonDetenteur(uint256 idJeton, address appelant);
    error StatutInchange(uint256 idJeton, Statut statut);
    error JetonNonActif(uint256 idJeton, Statut statut);
    error PasserParAutoriserRevendeur();

    // ---------------------------------------------------------------------
    // Initialisation
    // ---------------------------------------------------------------------

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /// @param administrateur détient DEFAULT_ADMIN_ROLE (attribution des rôles)
    /// @param gestionnaireRevendeurs gère la liste blanche des revendeurs
    /// @param metteurAJour autorisé à mettre à jour le contrat (timelock en production)
    function initialize(address administrateur, address gestionnaireRevendeurs, address metteurAJour)
        external
        initializer
    {
        if (administrateur == address(0) || gestionnaireRevendeurs == address(0) || metteurAJour == address(0)) {
            revert AdresseNulle();
        }
        __ERC721_init("Telephone reconditionne", "TELREC");
        __AccessControl_init();

        _setRoleAdmin(REVENDEUR, GESTIONNAIRE_REVENDEURS);
        _grantRole(DEFAULT_ADMIN_ROLE, administrateur);
        _grantRole(GESTIONNAIRE_REVENDEURS, gestionnaireRevendeurs);
        _grantRole(METTEUR_A_JOUR, metteurAJour);
    }

    // ---------------------------------------------------------------------
    // Revendeurs
    // ---------------------------------------------------------------------

    /// @notice Inscrit un revendeur (ou renouvelle sa clé) avec sa clé publique de
    ///         signature des attestations. L'historique des clés se lit dans les événements.
    function autoriserRevendeur(address revendeur, bytes calldata clePublique)
        external
        onlyRole(GESTIONNAIRE_REVENDEURS)
    {
        if (revendeur == address(0)) revert AdresseNulle();
        if (clePublique.length == 0) revert ClePubliqueVide();
        _stockage().clesRevendeurs[revendeur] = clePublique;
        _grantRole(REVENDEUR, revendeur);
        emit RevendeurAutorise(revendeur, clePublique);
    }

    /// @notice Retire le droit d'émettre. Les jetons déjà émis restent valides (art. 7 règle 3).
    function revoquerRevendeur(address revendeur) external onlyRole(GESTIONNAIRE_REVENDEURS) {
        _revokeRole(REVENDEUR, revendeur);
    }

    /// @notice Clé publique de signature courante d'un revendeur (vide s'il n'est pas autorisé).
    function cleRevendeur(address revendeur) external view returns (bytes memory) {
        return _stockage().clesRevendeurs[revendeur];
    }

    /// @notice Rôle administrateur d'un rôle. METTEUR_A_JOUR s'administre lui-même :
    ///         DEFAULT_ADMIN_ROLE ne peut ni l'attribuer ni le retirer. Le gel des mises à
    ///         jour (renonciation de son dernier détenteur) est donc irréversible (décision 0005).
    /// @dev Fixé dans le code plutôt que par `_setRoleAdmin` : la règle vaut aussi pour un
    ///      proxy déjà initialisé, dès sa mise à jour, sans fonction de migration.
    function getRoleAdmin(bytes32 role) public view override returns (bytes32) {
        if (role == METTEUR_A_JOUR) return METTEUR_A_JOUR;
        return super.getRoleAdmin(role);
    }

    /// @dev Le rôle REVENDEUR ne s'attribue qu'avec une clé publique.
    function grantRole(bytes32 role, address compte) public override {
        if (role == REVENDEUR) revert PasserParAutoriserRevendeur();
        super.grantRole(role, compte);
    }

    /// @dev Toute perte du rôle REVENDEUR (révocation, renonciation) efface la clé.
    function _revokeRole(bytes32 role, address compte) internal override returns (bool revoque) {
        revoque = super._revokeRole(role, compte);
        if (revoque && role == REVENDEUR) {
            delete _stockage().clesRevendeurs[compte];
            emit RevendeurRevoque(compte);
        }
    }

    // ---------------------------------------------------------------------
    // Émission, statut, destruction
    // ---------------------------------------------------------------------

    /// @notice Émet le jeton d'un téléphone vers le portefeuille de son acheteur.
    /// @param destinataire portefeuille (compte intelligent) de l'acheteur
    /// @param hmacImei HMAC-SHA-256(pepper, IMEI) calculé par le service de consultation
    /// @param cid CID IPFS de l'attestation chiffrée
    function emettre(address destinataire, bytes32 hmacImei, string calldata cid)
        external
        onlyRole(REVENDEUR)
        returns (uint256 idJeton)
    {
        if (hmacImei == bytes32(0)) revert HmacInvalide();
        if (bytes(cid).length == 0) revert CidVide();

        RegistreStorage storage $ = _stockage();
        uint256 existant = $.jetonParHmac[hmacImei];
        if (existant != 0) revert HmacDejaEmis(hmacImei, existant);

        idJeton = ++$.dernierId;
        $.jetonParHmac[hmacImei] = idJeton;
        $.jetons[idJeton] = Jeton({hmacImei: hmacImei, revendeur: msg.sender, statut: Statut.Actif, cid: cid});

        // `_mint` et non `_safeMint` : le destinataire est un compte intelligent ERC-4337
        // qui n'implémente pas forcément `onERC721Received` (décision 0005).
        _mint(destinataire, idJeton);
        emit Emis(idJeton, hmacImei, msg.sender, destinataire, cid);
    }

    /// @notice Change le statut d'un jeton. Réservé au détenteur ; toutes les transitions
    ///         entre statuts différents sont permises (décision 0005).
    function modifierStatut(uint256 idJeton, Statut nouveau) external {
        _exigerDetenteur(idJeton);
        Jeton storage j = _stockage().jetons[idJeton];
        Statut ancien = j.statut;
        if (ancien == nouveau) revert StatutInchange(idJeton, ancien);
        j.statut = nouveau;
        emit StatutModifie(idJeton, ancien, nouveau);
    }

    /// @notice Détruit un jeton actif. Réservé au détenteur. Le HMAC est libéré et une
    ///         réémission devient possible ; les événements gardent le lien (décision 0005).
    function detruire(uint256 idJeton) external {
        _exigerDetenteur(idJeton);
        RegistreStorage storage $ = _stockage();
        bytes32 hmacImei = $.jetons[idJeton].hmacImei;
        _burn(idJeton); // refuse un jeton non actif, voir `_update`
        delete $.jetonParHmac[hmacImei];
        delete $.jetons[idJeton];
        emit Detruit(idJeton, hmacImei);
    }

    // ---------------------------------------------------------------------
    // Lecture
    // ---------------------------------------------------------------------

    /// @notice Données d'un jeton existant.
    function jeton(uint256 idJeton) external view returns (Jeton memory) {
        _requireOwned(idJeton);
        return _stockage().jetons[idJeton];
    }

    /// @notice Identifiant du jeton associé à un HMAC, 0 si aucun.
    function jetonParHmac(bytes32 hmacImei) external view returns (uint256) {
        return _stockage().jetonParHmac[hmacImei];
    }

    /// @notice Nombre de jetons émis depuis le déploiement (y compris détruits).
    function nombreEmis() external view returns (uint256) {
        return _stockage().dernierId;
    }

    /// @notice Pointe vers l'attestation chiffrée sur IPFS.
    function tokenURI(uint256 idJeton) public view override returns (string memory) {
        _requireOwned(idJeton);
        return string.concat("ipfs://", _stockage().jetons[idJeton].cid);
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721Upgradeable, AccessControlUpgradeable)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }

    // ---------------------------------------------------------------------
    // Interne
    // ---------------------------------------------------------------------

    /// @dev Un jeton volé ou perdu ne peut être ni transféré ni détruit (décision 0005).
    function _update(address vers, uint256 idJeton, address auth) internal override returns (address de) {
        address detenteur = _ownerOf(idJeton);
        if (detenteur != address(0)) {
            Statut statut = _stockage().jetons[idJeton].statut;
            if (statut != Statut.Actif) revert JetonNonActif(idJeton, statut);
        }
        de = super._update(vers, idJeton, auth);
        if (de != address(0) && vers != address(0)) {
            emit Transfere(idJeton, de, vers);
        }
    }

    function _exigerDetenteur(uint256 idJeton) private view {
        if (_requireOwned(idJeton) != msg.sender) revert NonDetenteur(idJeton, msg.sender);
    }

    function _authorizeUpgrade(address) internal override onlyRole(METTEUR_A_JOUR) {}

    function _stockage() private pure returns (RegistreStorage storage $) {
        assembly {
            $.slot := EMPLACEMENT_STOCKAGE
        }
    }
}
