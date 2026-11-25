# Dossier pour l'auditeur : registre des jetons, paymaster et gouvernance

Version candidate **`registre-audit-rc1`** (étiquette git). Ce dossier décrit le code à
auditer, ses invariants, son modèle de menace et ses hypothèses. Le cadre contractuel
(périmètre, livrables, critère) est dans le [cahier des charges](cahier-des-charges.md). Le
tri des résultats de l'analyse statique est dans [analyse-statique.md](analyse-statique.md).

Les règles du projet sont dans la [constitution](../../../constitutions/mission.md), qui
prime. Les choix du contrat sont dans la décision
[0005](../../decisions/0005-contrat-du-registre.md), ceux du paymaster dans
[0007](../../decisions/0007-portefeuille-safe-pimlico.md).

## 1. Version à auditer

| Élément | Valeur |
|---|---|
| Dépôt | `contracts/` du dépôt `phone_tokenisor`, étiquette `registre-audit-rc1` |
| Compilateur | solc **0.8.28** (`0.8.28+commit.7893614a`), optimiseur activé, 200 passes, EVM `cancun`, sans `via-ir` |
| Dépendances incorporées | OpenZeppelin Contracts et Contracts Upgradeable **v5.7.0** (sous-modules git) |
| Outillage | Foundry 1.5.1, forge-std v1.17.0 |
| Licence | Apache-2.0 ([0018](../../decisions/0018-licence-du-code.md)) |
| Réseau cible | Arbitrum One (chainId 42161) ; démonstrations sur Arbitrum Sepolia (421614) |

**Fichiers du périmètre** (empreintes SHA-256 du contenu en LF, tel que dans le dépôt) :

| Fichier | Lignes | Lignes de code | SHA-256 |
|---|--:|--:|---|
| `src/RegistreJetons.sol` | 280 | 168 | `fb672e348f9b8d48fdf86355cf410eb10b62b8bad61cc67b3f9d5c882062fa7c` |
| `src/PaymasterRegistre.sol` | 136 | 82 | `fe12bc31735c3ddefc988c3f8ce051489d1d92aebb42c968f4e64d2931cde8f9` |
| `script/utils/Gouvernance.sol` | 298 | 208 | `1bc4bfbd07feb92bb92a57914cef6f49edd94a820b31fcac8701e00cbac86071` |
| `script/DeployerGouverne.s.sol` | 79 | 50 | `74128e4a4f3540b76c99f7a5708334d4b0986b63e06266a5402884c8adc7a397` |
| `script/MiseAJourGouvernee.s.sol` | 142 | 113 | `0d9e49cf2c5640c629ad5dcd0d148579354b1e1d91f5e8c81ffaefa61eb1c2d8` |
| `script/utils/ScriptEditeur.sol` (appui : signatures Safe des scripts) | 104 | 71 | `89a564ee56f958954a9b62a310058b35e51dbbc784aecce4d13aaef2a3bd28b1` |
| **Total** | 1 039 | **692** | |

**Code octet de référence** (`forge inspect <contrat> deployedBytecode | cast keccak`) :

| Contrat | keccak256 du code déployé | Taille |
|---|---|--:|
| `RegistreJetons` (implémentation) | `0x025a28261607f54caa296c1b130841f3683e1f7ef48d8266079781a136ac1514` | 11 239 octets |
| `PaymasterRegistre` (immuables à zéro) | `0x82b2fff6b97ca460b37649ca29345b0e966dce3dfe85c3a00da2278618f77fda` | 6 491 octets |

Les fichiers `.sol` sont extraits en **LF** sur toutes les plateformes (`.gitattributes`).
Les empreintes SHA-256 ci-dessus sont donc les mêmes partout. Foundry normalise de lui-même
les fins de ligne avant de compiler : vérifié, un `RegistreJetons.sol` en CRLF donne le même
code octet. En revanche, une compilation directe par solc, ou par un autre outil, dépend de
l'empreinte exacte des sources, qui entre dans les métadonnées. Reconstruction depuis
l'étiquette, dans un répertoire neuf, le 2026-11-24 : mêmes empreintes, même code octet.

**Reproduire**

```sh
git clone <dépôt> && cd phone_tokenisor && git checkout registre-audit-rc1
git submodule update --init --recursive
cd contracts
forge build
forge test                      # 136 tests ; ceux sur copie de chaîne sont ignorés sans RPC
export ARBITRUM_SEPOLIA_RPC_URL=https://sepolia-rollup.arbitrum.io/rpc
export ARBITRUM_ONE_RPC_URL=https://arb1.arbitrum.io/rpc
export DEPLOIEMENT_RPC_URL=$ARBITRUM_SEPOLIA_RPC_URL
forge test                      # 136 tests, dont les copies d'Arbitrum Sepolia et d'Arbitrum One
forge coverage --report summary --no-match-coverage "(test|lib)/"
```

## 2. Le système en bref

Chaque téléphone reconditionné vendu reçoit un **jeton ERC-721**. Le jeton relie
l'appareil, par un **HMAC de son IMEI**, à une **attestation d'achat chiffrée** sur IPFS,
signée par le revendeur. Le jeton suit le téléphone de main en main. Son détenteur prouve
sa légitimité, déclare un vol ou une perte, et cède le téléphone.

| Acteur | Ce qu'il fait sur la chaîne |
|---|---|
| **Revendeur** (liste blanche) | émet un jeton vers le compte de l'acheteur |
| **Détenteur** (compte Safe protégé par passkey, ERC-4337) | transfère, change le statut, détruit |
| **Éditeur** | gère la liste blanche (Safe) ; propose les mises à jour (timelock) ; finance le paymaster |
| **Service de sponsoring** de l'éditeur | signe hors chaîne les opérations qu'il accepte de payer |
| **Tout tiers** | lit le registre ; exécute une mise à jour mûre ; dépose des fonds au paymaster |

Règles qui contraignent le code :
- **aucun IMEI ni donnée personnelle** sur la chaîne : seulement `HMAC-SHA-256(pepper, IMEI)`.
  Le pepper reste dans un coffre ; voir les décisions 0001 et 0013 ;
- les jetons, transferts et preuves **restent valides sans l'éditeur** : pas de pause, pas
  de transfert ni de destruction par l'administration ;
- les utilisateurs ne manipulent **jamais de crypto-actifs** : frais payés par le
  paymaster. **Mode de repli** : un compte peut toujours payer lui-même.

## 3. Architecture

```text
            Safe de l'éditeur (v1.4.1, 2 sur 3, portefeuilles matériels)
             │ propose / annule                    │ autorise / révoque revendeurs ; possède le paymaster
             ▼                                     │
   TimelockController (OZ 5.7, ≥ 7 jours,          │
   exécution ouverte à tous, auto-administré)      │
             │ DEFAULT_ADMIN_ROLE, METTEUR_A_JOUR  │ GESTIONNAIRE_REVENDEURS
             ▼                                     ▼
   ERC1967Proxy ──► RegistreJetons (implémentation UUPS, stockage ERC-7201)
             ▲  emettre / transferFrom / modifierStatut / detruire
             │
   Compte Safe du détenteur (module 4337 v0.3.0, signataire WebAuthn)
             ▲  handleOps
   EntryPoint v0.7 ◄── bundler (quiconque)
             │ validatePaymasterUserOp
             ▼
   PaymasterRegistre (immuables : ENTRY_POINT, REGISTRE, SIGNATAIRE ; propriétaire : Safe)
```

**RegistreJetons** : `ERC721Upgradeable`, `AccessControlUpgradeable`, `UUPSUpgradeable`
d'OpenZeppelin, derrière un `ERC1967Proxy`. Le stockage propre est dans un espace de noms
ERC-7201 (`phonetokenisor.storage.RegistreJetons`) :
- `dernierId` ;
- `jetons[id]` : HMAC, revendeur, statut, CID ;
- `jetonParHmac[hmac]` ;
- `clesRevendeurs[adresse]`.

**PaymasterRegistre** : `PaymasterSigner` d'OpenZeppelin, paymaster « vérifiant », et
`Ownable`. Il sponsorise une opération si deux conditions sont réunies :
1. elle appelle l'une des quatre fonctions du registre par `executeUserOp` du module
   Safe 4337, sans valeur ni appel délégué ;
2. le service de sponsoring l'a signée (EIP-712, fenêtre `validAfter`/`validUntil`).

La validation ne lit que des immuables (ERC-7562 : pas de mise en jeu exigée).

**Gouvernance** (`script/utils/Gouvernance.sol`, bibliothèque commune aux scripts et aux
tests) :
- crée la Safe par la fabrique Safe v1.4.1 ;
- déploie le timelock, le registre et le paymaster, avec les rôles attribués dès
  l'initialisation ;
- vérifie la configuration ;
- construit et relaie les transactions Safe.

Les scripts :
- `DeployerGouverne` fait le déploiement réel ;
- `MiseAJourGouvernee` gère une mise à jour : `proposer`, `executer`, `annuler`.

## 4. Rôles et pouvoirs

**Registre**

| Rôle | Détenteur (déploiement réel) | Administrateur du rôle | Pouvoirs |
|---|---|---|---|
| `DEFAULT_ADMIN_ROLE` | timelock | `DEFAULT_ADMIN_ROLE` | attribuer et retirer `GESTIONNAIRE_REVENDEURS` (et lui-même) |
| `METTEUR_A_JOUR` | timelock | **`METTEUR_A_JOUR` lui-même** (fixé dans `getRoleAdmin`) | `upgradeToAndCall` ; le transmettre ou y renoncer (gel) |
| `GESTIONNAIRE_REVENDEURS` | Safe | `DEFAULT_ADMIN_ROLE` | `autoriserRevendeur`, `revoquerRevendeur` |
| `REVENDEUR` | revendeurs | `GESTIONNAIRE_REVENDEURS` | `emettre` ; attribution **uniquement** par `autoriserRevendeur` (`grantRole` refusé) |
| détenteur (`ownerOf`) | compte de l'acheteur | — | transfert, `modifierStatut`, `detruire` |

**Timelock** (OpenZeppelin `TimelockController`) :
- `PROPOSER_ROLE` et `CANCELLER_ROLE` : la Safe seule ;
- `EXECUTOR_ROLE` : `address(0)`, donc ouvert à tous ;
- `DEFAULT_ADMIN_ROLE` : le timelock lui-même ;
- délai minimal : 7 jours hors testnet.

**Paymaster** : propriétaire = Safe. Il retire les fonds et gère la mise en jeu. La clé de
sponsoring est immuable : sa rotation passe par un nouveau paymaster.

**L'adresse de déploiement ne détient aucun rôle, à aucun moment** : les rôles sont donnés
dans l'initialisation et le constructeur.

**Procédure de mise à jour** (0005, « Procédure d'une mise à jour ») :
1. la nouvelle implémentation est déployée et vérifiée ; le stockage est contrôlé par
   `CompatibiliteMiseAJour.t.sol` ;
2. la Safe programme `upgradeToAndCall(nouvelle, "")` dans le timelock. Le sel est dérivé
   de l'implémentation, il n'y a pas de prédécesseur ;
3. pendant 7 jours, l'opération est publique (`CallScheduled`) et annulable par la Safe ;
4. ensuite, n'importe qui l'exécute.

**Gel** (phase 4) : le timelock renonce à `METTEUR_A_JOUR`. Plus personne ne peut alors
mettre à jour le registre, pour toujours. `DEFAULT_ADMIN_ROLE` ne garde que la désignation
du gestionnaire des revendeurs.

## 5. Invariants

Chaque invariant est suivi des tests qui le couvrent (`test/`). Nous demandons à l'auditeur
de les éprouver, et de signaler tout invariant manquant.

**Registre**

| N° | Invariant | Tests |
|---|---|---|
| R1 | Au plus **un jeton vivant par HMAC** : `jetonParHmac[h] = id ≠ 0` ⇔ le jeton `id` existe et porte `h` | `invariant_UnSeulJetonVivantParHmac`, `invariant_IndexHmacCoherent`, `testFuzz_EmissionUniqueParImei`, `test_EmettreRefuseUnDoublon*` |
| R2 | Émission réservée à `REVENDEUR` ; HMAC non nul, CID non vide ; `revendeur` = `msg.sender`, jamais modifié ensuite | `test_EmettreReserveAuRevendeur`, `test_EmettreRefuseHmacNul`, `test_EmettreRefuseCidVide`, `testFuzz_SeulLeRevendeurEmet` |
| R3 | Identifiants séquentiels à partir de 1, jamais réutilisés (même après destruction) ; `nombreEmis` croissant | `testFuzz_DestructionPuisReemission`, `test_DetruireLibereLeHmac` |
| R4 | Statut modifiable **par le seul détenteur** (`ownerOf`, pas un opérateur approuvé), vers un statut différent ; toutes les transitions sont permises | `test_ModifierStatut*`, `test_ToutesLesTransitionsSontPermises`, `testFuzz_SeulLeDetenteurModifieLeStatut` |
| R5 | Un jeton **volé ou perdu** n'est ni transféré ni détruit, même par un opérateur approuvé ; le statut est conservé au transfert | `test_TransfertRefuseSi*`, `test_DetruireRefuseSiVole`, `test_StatutNeSePerdPasAuTransfert`, `testFuzz_TransitionsEtTransferts` |
| R6 | Destruction par le seul détenteur d'un jeton actif ; elle libère le HMAC et efface les données du jeton | `test_DetruireLibereLeHmac`, `test_DetruireReserveAuDetenteur` |
| R7 | `REVENDEUR` ne s'obtient que par `autoriserRevendeur` avec une clé non vide ; toute perte du rôle (révocation, renonciation) efface la clé ; les jetons émis restent valides et désignent leur revendeur | `test_GrantRoleRevendeurInterdit`, `test_RevoquerRevendeurEffaceLaCleEtGardeLesJetons`, `test_RenonciationDuRevendeurEffaceLaCle` |
| R8 | **L'administration n'a aucun pouvoir sur les jetons** : ni pause, ni transfert forcé, ni destruction, ni changement de statut. Seule exception : une mise à jour, sous timelock | revue de code ; `test_PersonneNeMetAJourSansLeTimelock` |
| R9 | `METTEUR_A_JOUR` s'administre lui-même : `DEFAULT_ADMIN_ROLE` ne peut ni l'attribuer ni le retirer ; après la renonciation du dernier détenteur, aucune mise à jour n'est possible (**gel irréversible**) | `test_MetteurAJourAutoAdministre`, `test_GelParRenonciationAuRole`, `test_GelIrreversible` |
| R10 | Mise à jour réservée à `METTEUR_A_JOUR` ; implémentation non initialisable ; double initialisation refusée ; adresses nulles refusées à l'initialisation | `test_MiseAJourReserveAuMetteurAJour`, `test_ImplementationNonInitialisable`, `test_RefuseUneSecondeInitialisation`, `test_InitialisationRefuseLesAdressesNulles` |
| R11 | Disposition du stockage figée (ERC-7201 et emplacements d'OpenZeppelin) ; une mise à jour conserve tout l'état lisible | `test_DispositionDuStockageFigee`, `test_MiseAJourDuRegistreDeploye`, `test_MiseAJourConserveLesDonnees` |

**Paymaster**

| N° | Invariant | Tests |
|---|---|---|
| P1 | Sponsorise seulement : `executeUserOp` ou `executeUserOpWithErrorString` du module Safe 4337 (sélecteurs `0x7bb37428`, `0x541d63c8`), cible = `REGISTRE`, valeur 0, `operation` = 0 (CALL), fonction ∈ {`emettre`, `transferFrom`, `modifierStatut`, `detruire`} | `test_sponsoriseLesFonctionsDuRegistre`, `test_refuseUneAutreCible`, `test_refuseUnAppelDelegue`, `test_refuseUneFonctionNonSponsorisee`, `test_refuseUneValeur`, `test_refuseUnAutreFormatDeCompte` |
| P2 | Exige la signature de `SIGNATAIRE` sur le condensat EIP-712 de l'opération (hors signature du compte) et de sa fenêtre de validité ; toute modification après signature invalide | `test_refuseUneSignatureEtrangere`, `test_refuseUneOperationModifieeApresSignature`, `test_refuseSansSignature`, `test_validUntilTransmis` |
| P3 | Validation **sans état** : seuls des immuables sont lus | revue de code |
| P4 | Seul le point d'entrée valide ; seul le propriétaire (Safe) retire les fonds et gère la mise en jeu ; dépôt ouvert à tous | `test_seulLePointDEntreeValide`, `test_seulLEditeurRetire`, `test_miseEnJeuReserveeALEditeur`, `test_RetraitDesFondsDuPaymasterParLaSafe` |
| P5 | Le paymaster ne sponsorise ni la récupération du compte ni aucun autre module | `test_paymasterNeSponsorisePasLaRecuperation`, `test_paymasterRefuseUneAutreCible` |

**Gouvernance**

| N° | Invariant | Tests |
|---|---|---|
| G1 | L'adresse de déploiement ne reçoit **aucun rôle** (registre, timelock, Safe), à aucun moment | `test_DeploiementReelAvecUneVraieSafe`, `test_DeploiementReelSurUneCopieDArbitrumOne`, `test_VerificationRefuseChaqueEcart` |
| G2 | Délai ≥ 7 jours hors testnet ; seuil ≥ 2 ; plus de signataires que le seuil ; ni l'adresse de déploiement ni la clé de sponsoring parmi les signataires | `test_ConfigurationFaibleRefusee`, `test_DelaiNulRefuseMemeSurTestnet`, `test_VerificationDeLaSafe` |
| G3 | Aucun contournement du timelock : la Safe n'a ni `DEFAULT_ADMIN_ROLE` ni `METTEUR_A_JOUR` ; seule la Safe propose et annule ; exécution ouverte ; timelock auto-administré | `test_SeuleLaSafeProgramme`, `test_AnnulationParLaSafe`, `test_ExecutionAvantLeDelaiRefusee`, `test_ChangementDeDelaiSousTimelock`, `test_VerificationRefuseChaqueEcart` |
| G4 | Changer le gestionnaire des revendeurs passe par le timelock ; autoriser ou révoquer un revendeur est direct pour la Safe | `test_ChangementDeGestionnaireSousTimelock`, `test_RevendeursAutorisesEtRevoquesDirectementParLaSafe` |
| G5 | `Gouvernance.verifier` refuse toute configuration qui s'écarte de 0005 (17 écarts testés) | `test_VerificationRefuseChaqueEcart`, `test_VerificationDeLaSafe` |
| G6 | Les scripts refusent Arbitrum One tant que les conditions de 0005 ne sont pas remplies | revue de code (`require(block.chainid != 42161)`) |

**Couverture** (`forge coverage`, 2026-11-24) :
- `RegistreJetons`, `PaymasterRegistre`, `Gouvernance.sol` : **100 %** des lignes, des
  instructions, des branches et des fonctions ;
- `DeployerGouverne` et `MiseAJourGouvernee` : 0 % en tests. Leur logique est dans
  `Gouvernance.sol`, et ils ont été joués sur Arbitrum Sepolia le 2026-11-20 :
  transfert de gouvernance, mise à jour proposée, exécution anticipée refusée, mise à jour
  exécutée par un tiers. Voir 0005, « Démonstration sur Arbitrum Sepolia ».

## 6. Modèle de menace

**Hypothèses de confiance**
- La Safe de l'éditeur réunit trois signataires distincts, munis de portefeuilles
  matériels. Deux signatures suffisent.
- Le service de sponsoring a une clé non exportable (KMS ou HSM). Il applique ses quotas
  et ses plafonds hors chaîne (décision 0021 : AWS KMS en production, SoftHSM2 en phase 1).
- Le pepper du HMAC ne sort pas du coffre. Le service de consultation ne remet le HMAC
  qu'à un revendeur authentifié, par jeton d'API lié à son adresse (0014).
- Les contrats tiers du § 7 sont corrects.
- Le séquenceur d'Arbitrum peut retarder ou censurer, mais l'inclusion forcée par L1 reste
  possible.

**Adversaires et scénarios à examiner**

| Adversaire | Capacité | Ce qui doit tenir | Mesure en place |
|---|---|---|---|
| Quiconque | appeler toute fonction publique, front-running | R1 à R10, P1 à P4 | contrôles d'accès ; aucune fonction privilégiée hors rôles |
| Revendeur malveillant ou compromis | émettre pour un HMAC obtenu du service, vers n'importe quelle adresse, avec n'importe quel CID ou clé | ne pas toucher aux jetons existants ; ne pas émettre un doublon | R1, R2 ; **un revendeur peut « occuper » un IMEI** en émettant le premier : le jeton le désigne, la Safe le révoque, le service coupe son jeton d'API |
| Opérateur approuvé du détenteur | transférer un jeton actif | ne pas changer le statut, ne pas détruire, ne pas transférer un jeton volé | R4, R5, R6 |
| Détenteur | détruire puis faire réémettre | — | **prix accepté** : rupture volontaire de l'historique ; l'indexeur relie les jetons d'un même HMAC par les événements |
| Voleur de la passkey du détenteur | agir comme le détenteur | hors périmètre du contrat | récupération par gardiens (0015, module Candide) |
| Clé de sponsoring compromise | faire sponsoriser des opérations valides vers le registre | perte bornée au dépôt | P1 ; dépôt limité à quelques semaines ; rotation par un nouveau paymaster |
| Bundler malveillant | rejouer, réordonner, faire échouer | aucune perte au-delà du gaz des opérations signées | P2 (nonce et condensat), fenêtre `validUntil` |
| Deux signataires de la Safe compromis | programmer une mise à jour malveillante | visibilité 7 jours, avant exécution | **prix accepté** (0005) : le troisième ne peut pas annuler seul ; gel en phase 4 |
| Un signataire compromis | rien seul | seuil 2 | `GS020` testé |
| Adresse de déploiement compromise après déploiement | rien | G1 | vérification en fin de script |
| Mise à jour défectueuse | collision de stockage, perte d'état, gel annulé | R9, R11 | contrôle du stockage avant chaque proposition |

**Questions précises pour l'auditeur**
1. Surcharges d'OpenZeppelin dans `RegistreJetons` :
   - `_update` : refus d'un jeton non actif ; `Transfere` émis hors création et destruction ;
   - `_revokeRole` : effacement de la clé, y compris par `renounceRole` ;
   - `grantRole` : seule la voie externe est bloquée, `autoriserRevendeur` utilise `_grantRole` ;
   - `getRoleAdmin` : `METTEUR_A_JOUR` auto-administré, combiné à `_setRoleAdmin(REVENDEUR, …)`.

   Existe-t-il un chemin qui contourne l'une de ces règles ?
2. `detruire` lit le HMAC avant `_burn`, puis efface les données. L'ordre est-il sûr dans
   tous les cas, avec un jeton inexistant ou non actif ?
3. `emettre` utilise `_mint` et non `_safeMint`, par choix : le destinataire est un compte
   ERC-4337. Quelles conséquences pour un destinataire erroné ?
4. Le CID et la clé publique sont de longueur libre. Y a-t-il un risque de gaz ou de
   stockage, par exemple un `tokenURI` illisible ?
5. Paymaster :
   - `abi.decode` d'un `callData` mal formé revient en erreur au lieu de renvoyer `false`.
     Est-ce acceptable pendant la validation, au regard d'ERC-7562 ?
   - Le format `executeUserOp` est-il le seul exploitable par le module Safe 4337 v0.3.0 ?
   - Une opération sponsorisée peut-elle faire exécuter autre chose que l'appel décodé ?
     Penser à `initCode` et aux modules du compte.
6. Gouvernance :
   - Une configuration acceptée par `Gouvernance.verifier` permet-elle un contournement
     du délai ?
   - Les transactions Safe construites par les scripts sont-elles sûres ? Elles n'ont pas
     de remboursement, et le relais paie le gaz.
   - Le sel dérivé de l'implémentation est-il approprié ?
7. Stockage : la disposition ERC-7201 et l'ordre des champs permettent-ils les évolutions
   prévues ? On pense par exemple à une validation des déclarations de vol en phase 4.

## 7. Hypothèses sur les contrats tiers

Ils sont utilisés **tels quels**. Leur code n'est pas dans le périmètre ; leur
**intégration** l'est.

| Composant | Version, adresse | Ce que nous supposons | Ce qui est dans le périmètre |
|---|---|---|---|
| OpenZeppelin Contracts (Upgradeable) | v5.7.0, sous-modules | `ERC721`, `AccessControl`, `UUPSUpgradeable`, `ERC1967Proxy`, `TimelockController`, `Paymaster`, `PaymasterSigner`, `EIP712`, `ECDSA` corrects | nos surcharges et leur combinaison |
| Safe | v1.4.1 `SafeL2` `0x29fcB43b46531BcA003ddC8FCB67FFE91900C762`, fabrique `0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67`, gestionnaire de repli `0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99` | multisignature correcte, mêmes adresses sur Arbitrum One et Sepolia | création par `Gouvernance.creerSafe` ; signatures assemblées par les scripts |
| Point d'entrée ERC-4337 | v0.7, `0x0000000071727De22E5E9d8BAf0edAc6f37da032` | appelle `validatePaymasterUserOp` selon la spécification | notre validation et la gestion des fonds |
| Module Safe 4337 | v0.3.0 | format `executeUserOp(to, value, data, operation)` | décodage dans `_appelAutorise` |
| Signataire WebAuthn Safe | v0.2.1 ; précompilé P-256 (RIP-7212) d'Arbitrum | vérification correcte des passkeys | — (tests d'intégration seulement) |
| Module de récupération Candide | v0.2.0 (audits Ackee, Nethermind, Certora) | — | le paymaster ne le sponsorise pas (P5) |

## 8. Hors périmètre

- Code des contrats tiers ci-dessus, hors intégration.
- Scripts et utilitaires de test, qui ne servent que sur le testnet : `Deployer`,
  `DeployerPaymaster`, `Scenario`, `ScenarioCompte`, `PreuvePossession`,
  `JeuConsultation` et `test/utils/`. Aussi `TransfererGouvernance`, qui ne sert qu'au
  déploiement existant d'Arbitrum Sepolia.
- Outils d'exploitation de la Safe (décision 0020) : `script/operation_safe.py`, pour
  préparer, vérifier, signer avec un portefeuille matériel et relayer une transaction Safe,
  et `script/publier_sourcify.py`. En production, les signatures de la Safe passent par
  eux ou par Safe{Wallet}, car `vm.sign` de `ScriptEditeur` ne fonctionne pas avec un
  portefeuille matériel. La logique des transactions reste celle de `Gouvernance.sol`, que
  l'outil reproduit (`autotest`). Leur lecture est bienvenue, mais facultative.
- Services hors chaîne : consultation et HMAC, sponsoring (`services/sponsoring`,
  décision 0021), veilleur (`services/veilleur`, décision 0022, lecture seule et sans
  clé), IPFS, indexeur. Le service de sponsoring signe le condensat de
  `condensatASigner` avec une clé secp256k1 de coffre. `test/SponsoringCoffre.t.sol`
  vérifie qu'une signature de ce coffre est acceptée par `PaymasterRegistre`, et que sa
  forme à `s` haut est refusée. Ce test s'ajoute après `rc1` : il ne change pas le code
  audité.
- Bibliothèques d'attestation (décisions 0006 et 0017) : audit distinct, décidé avec 0017.
- Applications.

## 9. Limites connues et risques acceptés

Ils sont décidés dans 0005 et ne sont pas des constats à rouvrir, sauf s'ils cachent un
défaut :
- correctif de sécurité public 7 jours avant son application ;
- deux signataires compromis : mise à jour malveillante visible mais exécutable ;
- rupture volontaire de l'historique par destruction et réémission ;
- pas de pause : en cas de faille, la seule réponse est une mise à jour, sous délai ;
- `revoquerRevendeur` sur une adresse qui n'est pas revendeur ne fait rien, sans erreur ;
- `DeployerGouverne` et `MiseAJourGouvernee` ne sont pas couverts par des tests (§ 5).

## 10. Documents utiles

- [0005](../../decisions/0005-contrat-du-registre.md) : conception, gouvernance, procédure
  de mise à jour, acceptation et périmètre.
- [0007](../../decisions/0007-portefeuille-safe-pimlico.md) : comptes, paymaster, bundler.
- [0004](../../decisions/0004-frais-sponsorises.md) : frais sponsorisés et mode de repli.
- [0014](../../decisions/0014-emission-authentifiee-et-scenario.md) : accès au HMAC pour
  l'émission.
- [0015](../../decisions/0015-recuperation-par-gardiens.md) : récupération par gardiens.
- [contracts/README.md](../../../contracts/README.md) : commandes, déploiements, procédure.
