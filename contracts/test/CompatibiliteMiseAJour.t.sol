// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {RegistreJetons} from "../src/RegistreJetons.sol";
import {Gouvernance} from "../script/utils/Gouvernance.sol";
import {BaseRegistre} from "./utils/BaseRegistre.sol";

/// @notice Contrôle de la disposition du stockage avant une mise à jour (décision 0005,
///         procédure d'une mise à jour, étape 1). Tout le stockage est en espaces de noms
///         ERC-7201 : `forge inspect storageLayout` est vide et ne détecte rien.
///         Deux contrôles :
///         1. hors ligne, l'emplacement brut de chaque champ est figé (le nôtre et ceux
///            d'OpenZeppelin) : une réorganisation, ou une version d'OpenZeppelin qui
///            changerait sa disposition, fait échouer le test ;
///         2. sur une copie de la chaîne, le registre **réellement déployé** est mis à jour
///            vers l'implémentation candidate par son vrai timelock, et tout l'état lisible
///            est comparé avant et après.
contract CompatibiliteMiseAJourTest is BaseRegistre {
    // Espaces de noms ERC-7201.
    bytes32 internal constant NS_REGISTRE = 0x6d06e754b1da41ed8319e7afd515a0bda7c09529943560691c0be4bb23be9600;
    bytes32 internal constant NS_ERC721 = 0x80bb2b638cc20bc4d0a60d66940f3ab4a00c1d7b313497ca82fb0b4ab0079300;
    bytes32 internal constant NS_ACCESS_CONTROL = 0x02dd7bc7dec4dceedda775e58dd541e08a116c6c53815c0bd028192f7b626800;
    bytes32 internal constant NS_INITIALIZABLE = 0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00;

    // Clé de revendeur de 65 octets (P-256 non compressée) : forme longue d'un `bytes`.
    bytes internal constant CLE_LONGUE =
        hex"04a1a2a3a4a5a6a7a8a9aaabacadaeafb0b1b2b3b4b5b6b7b8b9babbbcbdbebfc0c1c2c3c4c5c6c7c8c9cacbcccdcecfd0d1d2d3d4d5d6d7d8d9dadbdcdddedfe0";

    // ---------------------------------------------------------------------
    // 1. Disposition figée (hors ligne)
    // ---------------------------------------------------------------------

    function test_DispositionDuStockageFigee() public {
        uint256 id = _emettre(alice, 1);
        uint256 id2 = _emettre(bob, 2);
        vm.prank(bob);
        registre.modifierStatut(id2, RegistreJetons.Statut.Vole);
        address revendeur2 = makeAddr("revendeur2");
        vm.prank(gestionnaire);
        registre.autoriserRevendeur(revendeur2, CLE_LONGUE);

        address r = address(registre);
        uint256 base = uint256(NS_REGISTRE);

        // RegistreStorage { dernierId; jetons; jetonParHmac; clesRevendeurs }
        assertEq(uint256(vm.load(r, bytes32(base))), 2, "dernierId en base + 0");

        // jetons[id] : Jeton { hmacImei; revendeur + statut (même emplacement); cid }
        uint256 j2 = uint256(keccak256(abi.encode(id2, base + 1)));
        assertEq(vm.load(r, bytes32(j2)), _hmac(2), "jetons en base + 1, hmacImei en + 0");
        uint256 mot = uint256(vm.load(r, bytes32(j2 + 1)));
        assertEq(address(uint160(mot)), revendeur, "revendeur en + 1, octets 0 a 19");
        assertEq(uint8(mot >> 160), uint8(RegistreJetons.Statut.Vole), "statut en + 1, octet 20");
        assertEq(mot >> 168, 0, "rien d'autre dans cet emplacement");
        // cid (41 octets, forme longue) : longueur * 2 + 1
        assertEq(uint256(vm.load(r, bytes32(j2 + 2))), bytes(CID).length * 2 + 1, "cid en + 2");

        // jetonParHmac[hmac]
        assertEq(uint256(vm.load(r, keccak256(abi.encode(_hmac(1), base + 2)))), id, "jetonParHmac en base + 2");

        // clesRevendeurs[revendeur] : forme courte (5 octets) puis forme longue (65 octets)
        bytes32 cleCourte = vm.load(r, keccak256(abi.encode(revendeur, base + 3)));
        assertEq(uint8(uint256(cleCourte)), CLE_REVENDEUR.length * 2, "clesRevendeurs en base + 3");
        assertEq(bytes5(cleCourte), bytes5(CLE_REVENDEUR));
        uint256 emplacementLong = uint256(keccak256(abi.encode(revendeur2, base + 3)));
        assertEq(uint256(vm.load(r, bytes32(emplacementLong))), CLE_LONGUE.length * 2 + 1);
        assertEq(vm.load(r, keccak256(abi.encode(emplacementLong))), _mot(CLE_LONGUE, 0), "donnees de la cle");

        // OpenZeppelin ERC721Storage { _name; _symbol; _owners; _balances; ... }
        uint256 b721 = uint256(NS_ERC721);
        assertEq(address(uint160(uint256(vm.load(r, keccak256(abi.encode(id, b721 + 2)))))), alice, "_owners");
        assertEq(uint256(vm.load(r, keccak256(abi.encode(bob, b721 + 3)))), 1, "_balances");

        // OpenZeppelin AccessControlStorage { mapping(bytes32 => RoleData { hasRole; adminRole }) _roles }
        uint256 roleRev = uint256(keccak256(abi.encode(registre.REVENDEUR(), NS_ACCESS_CONTROL)));
        assertEq(uint256(vm.load(r, keccak256(abi.encode(revendeur, roleRev)))), 1, "hasRole");
        assertEq(vm.load(r, bytes32(roleRev + 1)), registre.GESTIONNAIRE_REVENDEURS(), "adminRole");

        // Initializable { uint64 _initialized; bool _initializing }
        assertEq(uint256(vm.load(r, NS_INITIALIZABLE)), 1, "_initialized");
    }

    function _mot(bytes memory b, uint256 i) internal pure returns (bytes32 m) {
        assembly {
            m := mload(add(add(b, 0x20), mul(i, 0x20)))
        }
    }

    // ---------------------------------------------------------------------
    // 2. Mise à jour du registre déployé (copie de la chaîne)
    // ---------------------------------------------------------------------

    struct EtatJeton {
        bool vivant;
        address detenteur;
        RegistreJetons.Jeton donnees;
        string uri;
        uint256 parHmac;
        bytes cleRevendeur;
    }

    /// @notice Variables : `DEPLOIEMENT_RPC_URL` (défaut : ARBITRUM_SEPOLIA_RPC_URL) ;
    ///         `IMPLEMENTATION_CANDIDATE` (adresse déjà déployée et vérifiée, procédure
    ///         étape 1 ; défaut : le code courant compilé). Ignoré sans URL.
    function test_MiseAJourDuRegistreDeploye() public {
        string memory rpc = vm.envOr("DEPLOIEMENT_RPC_URL", vm.envOr("ARBITRUM_SEPOLIA_RPC_URL", string("")));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);
        string memory json = vm.readFile(string.concat("deployments/", vm.toString(block.chainid), ".json"));
        RegistreJetons reg = RegistreJetons(vm.parseJsonAddress(json, ".registre"));
        TimelockController tl = TimelockController(payable(vm.parseJsonAddress(json, ".timelock")));
        address safe = vm.parseJsonAddress(json, ".multisig");

        // État avant.
        uint256 n = reg.nombreEmis();
        assertGt(n, 0, "registre vide : rien a comparer");
        EtatJeton[] memory avant = new EtatJeton[](n + 1);
        for (uint256 id = 1; id <= n; id++) {
            avant[id] = _lire(reg, id);
        }
        bool[6] memory rolesAvant = _roles(reg, address(tl), safe);

        // Mise à jour par le vrai timelock : la Safe programme, n'importe qui exécute.
        address candidate = vm.envOr("IMPLEMENTATION_CANDIDATE", address(0));
        if (candidate == address(0)) candidate = address(new RegistreJetons());
        bytes memory donnees = Gouvernance.donneesMiseAJour(candidate);
        uint256 delai = tl.getMinDelay();
        vm.prank(safe);
        tl.schedule(address(reg), 0, donnees, bytes32(0), 0, delai);
        vm.warp(block.timestamp + delai);
        vm.prank(makeAddr("quiconque"));
        tl.execute(address(reg), 0, donnees, bytes32(0), 0);
        assertEq(
            address(
                uint160(uint256(vm.load(address(reg), bytes32(uint256(keccak256("eip1967.proxy.implementation")) - 1))))
            ),
            candidate
        );

        // État après : identique, jeton par jeton.
        assertEq(reg.nombreEmis(), n, "nombreEmis");
        for (uint256 id = 1; id <= n; id++) {
            EtatJeton memory apres = _lire(reg, id);
            assertEq(apres.vivant, avant[id].vivant, "vivant");
            if (!apres.vivant) continue;
            assertEq(apres.detenteur, avant[id].detenteur, "detenteur");
            assertEq(apres.donnees.hmacImei, avant[id].donnees.hmacImei, "hmac");
            assertEq(apres.donnees.revendeur, avant[id].donnees.revendeur, "revendeur");
            assertEq(uint8(apres.donnees.statut), uint8(avant[id].donnees.statut), "statut");
            assertEq(apres.donnees.cid, avant[id].donnees.cid, "cid");
            assertEq(apres.uri, avant[id].uri, "tokenURI");
            assertEq(apres.parHmac, avant[id].parHmac, "jetonParHmac");
            assertEq(apres.cleRevendeur, avant[id].cleRevendeur, "cleRevendeur");
        }
        bool[6] memory rolesApres = _roles(reg, address(tl), safe);
        for (uint256 i = 0; i < 6; i++) {
            assertEq(rolesApres[i], rolesAvant[i], "roles");
        }
        assertEq(reg.getRoleAdmin(reg.METTEUR_A_JOUR()), reg.METTEUR_A_JOUR(), "gel toujours irreversible");
    }

    function _lire(RegistreJetons reg, uint256 id) internal view returns (EtatJeton memory e) {
        try reg.ownerOf(id) returns (address d) {
            e.vivant = true;
            e.detenteur = d;
            e.donnees = reg.jeton(id);
            e.uri = reg.tokenURI(id);
            e.parHmac = reg.jetonParHmac(e.donnees.hmacImei);
            e.cleRevendeur = reg.cleRevendeur(e.donnees.revendeur);
        } catch {}
    }

    function _roles(RegistreJetons reg, address tl, address safe) internal view returns (bool[6] memory r) {
        r[0] = reg.hasRole(reg.DEFAULT_ADMIN_ROLE(), tl);
        r[1] = reg.hasRole(reg.METTEUR_A_JOUR(), tl);
        r[2] = reg.hasRole(reg.GESTIONNAIRE_REVENDEURS(), safe);
        r[3] = reg.hasRole(reg.DEFAULT_ADMIN_ROLE(), safe);
        r[4] = reg.hasRole(reg.METTEUR_A_JOUR(), safe);
        r[5] = reg.hasRole(reg.GESTIONNAIRE_REVENDEURS(), tl);
    }
}
