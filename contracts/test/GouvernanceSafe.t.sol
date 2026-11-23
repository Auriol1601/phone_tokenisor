// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {IEntryPoint} from "@openzeppelin/contracts/interfaces/IERC4337.sol";
import {RegistreJetons} from "../src/RegistreJetons.sol";
import {PaymasterRegistre} from "../src/PaymasterRegistre.sol";
import {Gouvernance, ISafeMultisig} from "../script/utils/Gouvernance.sol";

/// @notice Gouvernance avec une **vraie Safe 2 sur 3** (contrats Safe v1.4.1 déployés), sur une
///         copie locale d'Arbitrum Sepolia : déploiement réel complet, mise à jour proposée
///         par la Safe, annulation, retrait des fonds du paymaster, et transfert de la
///         gouvernance du registre déjà déployé sur Sepolia.
///         Ignoré si ARBITRUM_SEPOLIA_RPC_URL n'est pas défini. Le dernier test répète le
///         déploiement réel sur une copie locale d'Arbitrum One (ARBITRUM_ONE_RPC_URL) :
///         rien n'est diffusé.
contract GouvernanceSafeTest is Test {
    IEntryPoint internal constant EP = IEntryPoint(0x0000000071727De22E5E9d8BAf0edAc6f37da032);
    bytes32 internal constant EMPLACEMENT_IMPLEMENTATION =
        0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;

    /// @dev Déploiement de phase 1 sur Arbitrum Sepolia (deployments/421614.json).
    RegistreJetons internal constant REGISTRE_SEPOLIA = RegistreJetons(0x43bb930C544036027269B5Fb706b0088389D3524);
    PaymasterRegistre internal constant PAYMASTER_SEPOLIA =
        PaymasterRegistre(0xFFE024B2823915B163f141e2EE8114E61C426085);
    address internal constant ADRESSE_TESTNET = 0x267341DB1EE209465dC285e894a13BF847274391;

    uint256[3] internal cles;
    address[] internal signataires;
    address internal sponsor = makeAddr("sponsor");
    address internal quiconque = makeAddr("quiconque");

    function setUp() public {
        string memory rpc = vm.envOr("ARBITRUM_SEPOLIA_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);
        for (uint256 i = 0; i < 3; i++) {
            (address a, uint256 k) = makeAddrAndKey(string.concat("signataire-", vm.toString(i + 1)));
            signataires.push(a);
            cles[i] = k;
        }
    }

    function _configuration(uint256 delai) internal view returns (Gouvernance.Configuration memory) {
        return Gouvernance.Configuration(signataires, 2, delai, uint256(keccak256("test")));
    }

    // ---------------------------------------------------------------------
    // Déploiement réel
    // ---------------------------------------------------------------------

    function test_DeploiementReelAvecUneVraieSafe() public {
        Gouvernance.Configuration memory c = _configuration(7 days);
        Gouvernance.Deploiement memory d = Gouvernance.deployerTout(c, EP, sponsor);
        Gouvernance.verifier(d, c, address(this));
        assertEq(ISafeMultisig(d.multisig).getThreshold(), 2);
        assertEq(ISafeMultisig(d.multisig).getOwners().length, 3);
    }

    function test_MiseAJourProposeeParLaSafeDeuxSurTrois() public {
        Gouvernance.Configuration memory c = _configuration(7 days);
        Gouvernance.Deploiement memory d = Gouvernance.deployerTout(c, EP, sponsor);
        address nouvelle = address(new RegistreJetons());
        bytes memory donnees = Gouvernance.donneesMiseAJour(nouvelle);
        bytes32 sel = Gouvernance.selMiseAJour(nouvelle);
        bytes memory programmation =
            abi.encodeCall(TimelockController.schedule, (address(d.registre), 0, donnees, bytes32(0), sel, 7 days));
        bytes32 h = Gouvernance.condensatSafe(d.multisig, address(d.timelock), programmation);

        // Une seule signature : refusée par la Safe (GS020, signatures trop courtes).
        bytes memory une = _signer(h, 0, 0);
        vm.expectRevert(bytes("GS020"));
        this.relayer(d.multisig, address(d.timelock), programmation, une);

        // Un signataire et un intrus : refusés (GS026, l'intrus n'est pas propriétaire).
        bytes memory avecIntrus;
        {
            (address adresseIntrus, uint256 cleIntrus) = makeAddrAndKey("intrus");
            (uint8 v, bytes32 r, bytes32 s) = vm.sign(cleIntrus, h);
            address[] memory a = new address[](2);
            bytes[] memory sigs = new bytes[](2);
            (a[0], sigs[0]) = (signataires[0], une);
            (a[1], sigs[1]) = (adresseIntrus, abi.encodePacked(r, s, v));
            avecIntrus = Gouvernance.assemblerSignatures(a, sigs);
        }
        vm.expectRevert(bytes("GS026"));
        this.relayer(d.multisig, address(d.timelock), programmation, avecIntrus);

        // Deux signataires sur trois : programmée. Le relais (ici le contrat de test) n'est
        // pas signataire : n'importe qui peut relayer une transaction signée.
        Gouvernance.executerParLaSafe(d.multisig, address(d.timelock), programmation, _signer(h, 0, 2));
        bytes32 op = d.timelock.hashOperation(address(d.registre), 0, donnees, bytes32(0), sel);
        assertTrue(d.timelock.isOperationPending(op));

        vm.warp(block.timestamp + 7 days);
        vm.prank(quiconque);
        d.timelock.execute(address(d.registre), 0, donnees, bytes32(0), sel);
        assertEq(_implementation(address(d.registre)), nouvelle);
    }

    function test_AnnulationParLaSafe() public {
        Gouvernance.Configuration memory c = _configuration(7 days);
        Gouvernance.Deploiement memory d = Gouvernance.deployerTout(c, EP, sponsor);
        bytes memory donnees = Gouvernance.donneesMiseAJour(address(new RegistreJetons()));
        _parLaSafe(
            d.multisig,
            address(d.timelock),
            abi.encodeCall(TimelockController.schedule, (address(d.registre), 0, donnees, bytes32(0), 0, 7 days))
        );
        bytes32 op = d.timelock.hashOperation(address(d.registre), 0, donnees, bytes32(0), 0);
        _parLaSafe(d.multisig, address(d.timelock), abi.encodeCall(TimelockController.cancel, (op)));
        assertFalse(d.timelock.isOperation(op));
    }

    function test_RetraitDesFondsDuPaymasterParLaSafe() public {
        Gouvernance.Configuration memory c = _configuration(7 days);
        Gouvernance.Deploiement memory d = Gouvernance.deployerTout(c, EP, sponsor);
        vm.deal(quiconque, 1 ether);
        vm.prank(quiconque);
        d.paymaster.deposer{value: 0.1 ether}(); // alimentation ouverte à tous

        address payable tresorerie = payable(makeAddr("tresorerie"));
        _parLaSafe(d.multisig, address(d.paymaster), abi.encodeCall(PaymasterRegistre.retirer, (tresorerie, 0.04 ether)));
        assertEq(tresorerie.balance, 0.04 ether);
        assertEq(d.paymaster.solde(), 0.06 ether);
    }

    // ---------------------------------------------------------------------
    // Registre déjà déployé sur Arbitrum Sepolia
    // ---------------------------------------------------------------------

    /// @notice Avant le transfert : répétition du transfert et de la mise à jour de
    ///         démonstration. Après : vérification de la gouvernance en place, d'après
    ///         `deployments/421614.json`.
    function test_RegistreDeSepoliaGouverne() public {
        if (REGISTRE_SEPOLIA.hasRole(REGISTRE_SEPOLIA.DEFAULT_ADMIN_ROLE(), ADRESSE_TESTNET)) {
            _repeterTransfertEtMiseAJour();
        } else {
            _verifierGouvernanceEnPlace();
        }
    }

    function _repeterTransfertEtMiseAJour() internal {
        address detenteurJeton4 = REGISTRE_SEPOLIA.ownerOf(4);
        Gouvernance.Configuration memory c = _configuration(5 minutes);
        Gouvernance.Deploiement memory d;
        d.registre = REGISTRE_SEPOLIA;
        d.paymaster = PAYMASTER_SEPOLIA;

        vm.startPrank(ADRESSE_TESTNET);
        d.multisig = Gouvernance.creerSafe(c);
        d.timelock = Gouvernance.deployerTimelock(c.delai, d.multisig);
        Gouvernance.transfererGouvernance(REGISTRE_SEPOLIA, PAYMASTER_SEPOLIA, d.timelock, d.multisig, ADRESSE_TESTNET);
        vm.stopPrank();
        Gouvernance.verifier(d, c, ADRESSE_TESTNET);

        // Mise à jour vers le code courant (METTEUR_A_JOUR auto-administré).
        address nouvelle = address(new RegistreJetons());
        bytes memory donnees = Gouvernance.donneesMiseAJour(nouvelle);
        _parLaSafe(
            d.multisig,
            address(d.timelock),
            abi.encodeCall(TimelockController.schedule, (address(REGISTRE_SEPOLIA), 0, donnees, bytes32(0), 0, 5 minutes))
        );
        vm.warp(block.timestamp + 5 minutes);
        vm.prank(quiconque);
        d.timelock.execute(address(REGISTRE_SEPOLIA), 0, donnees, bytes32(0), 0);

        assertEq(_implementation(address(REGISTRE_SEPOLIA)), nouvelle);
        assertEq(REGISTRE_SEPOLIA.getRoleAdmin(REGISTRE_SEPOLIA.METTEUR_A_JOUR()), REGISTRE_SEPOLIA.METTEUR_A_JOUR());
        assertEq(REGISTRE_SEPOLIA.ownerOf(4), detenteurJeton4, "donnees conservees");
    }

    function _verifierGouvernanceEnPlace() internal view {
        string memory json = vm.readFile("deployments/421614.json");
        Gouvernance.Configuration memory c = Gouvernance.Configuration(
            vm.parseJsonAddressArray(json, ".signataires"),
            vm.parseJsonUint(json, ".seuil"),
            vm.parseJsonUint(json, ".delaiTimelock"),
            0
        );
        Gouvernance.Deploiement memory d = Gouvernance.Deploiement(
            vm.parseJsonAddress(json, ".multisig"),
            TimelockController(payable(vm.parseJsonAddress(json, ".timelock"))),
            REGISTRE_SEPOLIA,
            address(0),
            PAYMASTER_SEPOLIA
        );
        Gouvernance.verifier(d, c, ADRESSE_TESTNET);
        assertEq(_implementation(address(REGISTRE_SEPOLIA)), vm.parseJsonAddress(json, ".implementation"));
    }

    // ---------------------------------------------------------------------
    // Arbitrum One (copie locale, aucune diffusion)
    // ---------------------------------------------------------------------

    function test_DeploiementReelSurUneCopieDArbitrumOne() public {
        string memory rpc = vm.envOr("ARBITRUM_ONE_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);
        assertEq(block.chainid, 42161);
        Gouvernance.Configuration memory c = _configuration(7 days);
        Gouvernance.exigerConfiguration(c, Gouvernance.estTestnet(block.chainid));
        Gouvernance.Deploiement memory d = Gouvernance.deployerTout(c, EP, sponsor);
        Gouvernance.verifier(d, c, address(this));
    }

    // ---------------------------------------------------------------------
    // Outils
    // ---------------------------------------------------------------------

    /// @dev Signatures des signataires `i` et `j` (une seule si i == j), triées.
    function _signer(bytes32 h, uint256 i, uint256 j) internal view returns (bytes memory) {
        uint256 n = i == j ? 1 : 2;
        address[] memory a = new address[](n);
        bytes[] memory sigs = new bytes[](n);
        uint256[2] memory indices = [i, j];
        for (uint256 k = 0; k < n; k++) {
            (uint8 v, bytes32 r, bytes32 s) = vm.sign(cles[indices[k]], h);
            a[k] = signataires[indices[k]];
            sigs[k] = abi.encodePacked(r, s, v);
        }
        return Gouvernance.assemblerSignatures(a, sigs);
    }

    function _parLaSafe(address multisig, address cible, bytes memory donnees) internal {
        bytes32 h = Gouvernance.condensatSafe(multisig, cible, donnees);
        Gouvernance.executerParLaSafe(multisig, cible, donnees, _signer(h, 1, 2));
    }

    /// @dev Appel externe, pour que `expectRevert` porte sur toute la relève.
    function relayer(address multisig, address cible, bytes memory donnees, bytes memory signatures) external {
        Gouvernance.executerParLaSafe(multisig, cible, donnees, signatures);
    }

    function _implementation(address proxy) internal view returns (address) {
        return address(uint160(uint256(vm.load(proxy, EMPLACEMENT_IMPLEMENTATION))));
    }
}
