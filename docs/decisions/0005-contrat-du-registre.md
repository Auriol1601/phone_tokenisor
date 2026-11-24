# 0005 — Contrat du registre et évolutivité

- **Statut** : **Accepté** le 2026-11-24 (voir [Acceptation](#acceptation-2026-11-24))
- **Date** : 2026-11-09, complété le 2026-11-20 (gouvernance), accepté le 2026-11-24
- **Constitution** : art. 4 (mission 6), art. 7 règles 3 et 4, art. 9 ; pile technologique

## Contexte

Le contrat porte l'unicité, la propriété, les transferts et le statut des jetons. Un contrat
évolutif permet de corriger des bugs, mais donne à l'éditeur un pouvoir sur le registre,
ce qui contredit la mission 6.

## Décision

**Conception**
- **Solidity** avec les contrats audités **OpenZeppelin** : `ERC721` et `AccessControl`.
- Données par jeton : CID IPFS de l'attestation chiffrée, `HMAC(pepper, IMEI)`, adresse du
  revendeur émetteur, statut (`actif`, `volé`, `perdu`).
- **Unicité** : un seul jeton actif par HMAC. Le contrat refuse une seconde émission.
- **Rôle `REVENDEUR`** : seules les adresses autorisées peuvent émettre. Le rôle enregistre
  aussi la clé publique de signature des attestations du revendeur.
- **Statut** : modifiable par le **détenteur du jeton** uniquement.
- **Événements** (`Emis`, `Transfere`, `StatutModifie`) : ils alimentent l'indexeur.
- Outillage : **Foundry** (tests, fuzzing, déploiement). **Audit externe avant le premier
  déploiement sur Arbitrum One** (périmètre : voir [Acceptation](#acceptation-2026-11-24)),
  puis audit de la version finale avant le gel.

**Évolutivité**
- **Proxy UUPS**, mises à jour soumises à un **timelock** (7 jours minimum) et à une
  **multisignature** de l'éditeur : les détenteurs voient toute mise à jour à l'avance.
  Configuration détaillée : section [Gouvernance](#gouvernance-2026-11-20).
- **Gel** des mises à jour (renonciation au droit de mise à jour) une fois le contrat audité
  et stabilisé, au plus tard en phase 4. Le gel est **irréversible** : `METTEUR_A_JOUR`
  s'administre lui-même.

## Précisions de la phase 1 (2026-11-18)

Arbitrages faits lors de l'écriture de la preuve de concept
([contracts/](../../contracts/README.md)). Ils sont acceptés avec le dossier.

**Statut et transferts**
- Un jeton **volé ou perdu ne peut être ni transféré ni détruit**, y compris par un
  opérateur approuvé. Le détenteur doit d'abord le repasser « actif ». Raison : un
  acquéreur ne doit jamais recevoir un jeton marqué volé, et le statut ne doit pas pouvoir
  être effacé par une destruction.
- **Toutes les transitions** entre actif, volé et perdu sont permises, par le **seul
  détenteur** (`ownerOf`, pas les opérateurs approuvés). Une transition vers le statut
  courant est refusée. Raison : seul le détenteur déclare (décision
  [0010](0010-regles-du-pilote.md)), il doit pouvoir corriger une erreur ou signaler qu'il
  a retrouvé son téléphone. Le cas d'une clé compromise n'est pas traité par le contrat.
- Le statut est conservé lors d'un transfert (qui n'est de toute façon possible qu'à
  l'état actif).

**Destruction et HMAC**
- Le détenteur peut **détruire** un jeton **actif**. Le HMAC est alors **libéré** : une
  réémission est possible, sous un nouvel identifiant.
- Raisons : corriger une émission erronée, ou retirer un téléphone détruit, sans bloquer à
  jamais l'IMEI. Le blanchiment d'un téléphone volé est empêché car un jeton volé ne peut
  pas être détruit. L'historique reste lié par le HMAC, présent dans les événements `Emis`
  et `Detruit`.
- Prix accepté : un détenteur peut rompre volontairement la chaîne d'historique en
  détruisant puis en faisant réémettre son jeton. L'indexeur doit relier les jetons
  successifs d'un même HMAC.

**Revendeurs**
- Rôle `REVENDEUR` attribué **uniquement** par `autoriserRevendeur(adresse, clé publique)` ;
  `grantRole` est refusé pour ce rôle. La perte du rôle (révocation ou renonciation) efface
  la clé. Les jetons déjà émis restent valides et désignent toujours leur revendeur.
- La clé publique est stockée en `bytes`, sans format imposé : le format dépend de la
  décision [0006](0006-attestation.md). Seule la clé courante est stockée ; l'historique
  des clés se lit dans les événements `RevendeurAutorise`.
- La liste blanche est gérée par un rôle distinct, `GESTIONNAIRE_REVENDEURS`, administrateur
  du rôle `REVENDEUR`.

**Émission**
- Unicité : un seul jeton **vivant** par HMAC, quel que soit le revendeur. HMAC nul et CID
  vide refusés.
- Identifiants séquentiels à partir de 1 ; `jetonParHmac(hmac)` donne l'identifiant
  (0 si aucun), ce qui permet au service de consultation de lire le statut directement sur
  la chaîne.
- `_mint` et non `_safeMint` : les comptes intelligents ERC-4337 n'implémentent pas tous
  `onERC721Received`.
- Convention de normalisation : le HMAC porte sur les **15 chiffres de l'IMEI en ASCII**,
  sans séparateur. `tokenURI` renvoie `ipfs://<CID>`.

**Événements** : `Emis`, `Transfere` (en plus du `Transfer` standard), `StatutModifie`,
`Detruit`, `RevendeurAutorise`, `RevendeurRevoque`.

**Évolutivité**
- La mise à jour est réservée au rôle `METTEUR_A_JOUR`, distinct de l'administration des
  rôles. Le stockage propre suit ERC-7201. Le gel (phase 4) consiste à renoncer à ce rôle.
- **Timelock et multisignature hors du périmètre de la phase 1** (traités le 2026-11-20, voir
  [Gouvernance](#gouvernance-2026-11-20)) : ils relèvent de la
  configuration du déploiement, pas du code du contrat. Au déploiement sur Arbitrum One,
  `METTEUR_A_JOUR` et `DEFAULT_ADMIN_ROLE` seront confiés à un `TimelockController`
  (7 jours) piloté par une multisignature. Le script de déploiement refuse Arbitrum One
  tant que les conditions de déploiement ne sont pas remplies (voir
  [Acceptation](#acceptation-2026-11-24)).

**Coût mesuré (gaz d'exécution L2, tests Foundry)** : émission ≈ 210 000, transfert
≈ 43 000, changement de statut ≈ 10 000, destruction ≈ 49 000. Coût réel : voir
ci-dessous.

## Déploiement sur Arbitrum Sepolia (2026-11-18)

**Adresses** : registre (proxy) `0x43bb930C544036027269B5Fb706b0088389D3524`,
implémentation `0xeF8735f2121d9C8f84F09Ee60161Fa87f4c90D28`, code vérifié sur Arbiscan
et Sourcify. Consignées dans
[contracts/deployments/](../../contracts/deployments/README.md).

**Choix du testnet**
- Adresses déployées : **un fichier JSON par réseau**, `contracts/deployments/<chainId>.json`,
  écrit par le script de déploiement et lisible par les futurs services et l'indexeur.
- Rôles : **une seule adresse de testnet** détient `DEFAULT_ADMIN_ROLE`,
  `GESTIONNAIRE_REVENDEURS` et `METTEUR_A_JOUR`. Les acteurs du scénario (revendeur,
  propriétaires) sont des **comptes jetables** créés à chaque exécution. La séparation
  des rôles relève du déploiement réel (timelock et multisignature).
- Clés : keystore chiffré de Foundry, mot de passe dans un fichier hors dépôt.
- Le script de déploiement **refuse de s'exécuter sans `--sender`**. Raison : un premier
  déploiement a attribué les rôles à l'expéditeur fictif de Foundry, une adresse que
  personne ne contrôle ; sur Arbitrum One, l'erreur aurait rendu le contrat
  inadministrable et non évolutif. Ce proxy (`0x8C6A…13FA`) est abandonné.

**Scénario de bout en bout** ([Scenario.s.sol](../../contracts/script/Scenario.s.sol)) :
autorisation d'un revendeur → émission → transfert → vol → retour actif → destruction →
révocation, IMEI fictif, passé sur Arbitrum Sepolia. La preuve de possession et la
consultation par IMEI, également exigées au jalon 1 → 2, ne sont pas couvertes : elles
dépendent de l'attestation (0006) et du service de consultation (0008).

**Coût réel** (mesure du 2026-11-18 16:15 UTC, [mesurer_couts.py](../../contracts/script/mesurer_couts.py)) :
gaz lu dans les reçus d'Arbitrum Sepolia, projeté sur Arbitrum One au prix de base du
moment (0,020 gwei) avec la part L1 estimée par le NodeInterface d'Arbitrum One ;
ETH = 1 762 $.

| Opération | Gaz total | dont part L1 sur One | Coût sur One | Pour 10 000 |
|---|--:|--:|--:|--:|
| Émission | 237 988 + 2 856 | 2 856 | 0,0085 $ | 85 $ |
| Transfert | 64 748 + 2 037 | 2 037 | 0,0024 $ | 24 $ |
| Changement de statut (vol, retour actif) | 36 238 + 1 770 | 1 770 | 0,0013 $ | 13 $ |
| Destruction | 59 897 + 1 495 | 1 495 | 0,0022 $ | 22 $ |
| Autorisation d'un revendeur | 79 348 + 2 307 | 2 307 | 0,0029 $ | — |
| Révocation d'un revendeur | 34 622 + 1 493 | 1 493 | 0,0013 $ | — |
| Déploiement (implémentation + proxy) | 2 804 667 + 61 646 | 61 646 | 0,10 $ | — |

Lecture :
- Le coût est dominé par l'**exécution L2** ; la part L1 représente 1 à 5 % (elle était
  environ trois fois plus élevée le matin du même jour, sans changer l'ordre de
  grandeur).
- Sur Arbitrum Sepolia, le prix L1 est nul : le testnet ne facture pas la part L1, seule
  la projection sur Arbitrum One la donne.
- Limites : transactions envoyées par des comptes classiques. Le passage par un compte
  ERC-4337 et un paymaster (décision 0004) ajoutera un surcoût par opération, à mesurer
  avec le paymaster. Le coût varie avec le prix de base d'Arbitrum One (congestion) et
  le cours de l'ETH.

**Données de test** : IMEI fictifs préfixés `00` (identifiant d'organisme réservé aux IMEI
de test, à confirmer auprès de la GSMA), chiffre de Luhn valide, pepper de test public.
Limite connue de Luhn : la transposition `09` ↔ `90` n'est pas détectée.

## Gouvernance (2026-11-20)

Session [2026-11-20-gouvernance-registre](../sessions/2026-11-20-gouvernance-registre.md).
Choix de l'utilisateur : toutes les recommandations ci-dessous.

### Constat : le gel par renonciation n'était pas irréversible

`METTEUR_A_JOUR` avait pour administrateur `DEFAULT_ADMIN_ROLE`. Dès lors que le timelock
détient les deux rôles, il pouvait renoncer à `METTEUR_A_JOUR` (le « gel »), puis se le
réattribuer par une simple opération. Le test du gel ne couvrait pas ce cas.

**Correctif** : `METTEUR_A_JOUR` **s'administre lui-même** (`getRoleAdmin`, fixé dans le
code). `DEFAULT_ADMIN_ROLE` ne peut ni l'attribuer ni le retirer ; seul son détenteur le
transmet. Quand le dernier détenteur y renonce, plus personne ne peut mettre à jour le
contrat, pour toujours. Le correctif vaut aussi pour un proxy déjà initialisé, dès sa mise
à jour, sans fonction de migration. Sans lui, `test_GelIrreversible` échoue : le timelock
reprend le rôle.

### Configuration retenue

| Élément | Choix |
|---|---|
| Timelock | `TimelockController` d'**OpenZeppelin 5.7**, tel quel (aucun contrat de gouvernance propre) |
| Délai | **7 jours**, au pilote comme en production. Le changer est une opération du timelock, soumise au délai en cours |
| Proposeur | la **Safe de l'éditeur**, seule |
| Annulateur | la **Safe de l'éditeur**, seule ; à réexaminer au jalon 2 → 3, après l'audit |
| Exécuteur | **tout le monde**, une fois le délai écoulé : le contenu est figé et public, et il n'y a pas de second tour de signatures |
| Administrateur du timelock | **aucun** : le timelock s'administre lui-même |
| Multisignature | **Safe v1.4.1** (`SafeL2`, contrats audités, mêmes adresses sur toutes les chaînes), sans module ni garde ; **2 sur 3**, une Safe unique au pilote |
| Signataires | trois personnes distinctes de l'éditeur, chacune avec un **portefeuille matériel** ; aucun n'est l'adresse de déploiement ni la clé de sponsoring. La Safe gère elle-même ses signataires (événements `AddedOwner`, `RemovedOwner`, `ChangedThreshold`) |
| Registre | `DEFAULT_ADMIN_ROLE` et `METTEUR_A_JOUR` au **timelock** ; `GESTIONNAIRE_REVENDEURS` à la **Safe** |
| Revendeurs | autorisation et révocation **directes** par la Safe (révocation urgente possible). Changer le titulaire du rôle de gestionnaire passe par le timelock |
| Paymaster | propriété de la **Safe** : retrait des fonds et mise en jeu **directs** (ce sont les fonds de l'éditeur, sans effet sur les droits des détenteurs) |
| Clé de sponsoring | **immuable** dans le paymaster ; clé non exportable (KMS ou HSM, décision 0007), distincte des signataires. Sa **rotation** passe par un nouveau paymaster, puis le retrait du dépôt de l'ancien. Dépôt limité à quelques semaines de consommation |
| Adresse de déploiement | elle **paie le gaz, rien de plus** : les rôles sont attribués dès l'initialisation, et le script vérifie qu'elle n'en garde aucun |
| Gel | le timelock **renonce à `METTEUR_A_JOUR`** par une opération soumise au délai ; irréversible. `DEFAULT_ADMIN_ROLE` reste au timelock pour confier un jour la liste blanche à un successeur |
| Date du gel | **en phase 4**, après l'audit de la dernière version et l'instruction des questions qui touchent le contrat (agrément des revendeurs, validation des déclarations de vol). **Annonce publique au moins 30 jours avant**, puis opération sous délai. Au plus tard en phase 4 (roadmap) |

Après le gel, le timelock garde un seul pouvoir sur le registre : désigner le gestionnaire
des revendeurs. Il ne peut plus toucher ni au code ni aux jetons.

### Options de gouvernance écartées

- **Délai de 14 ou 30 jours** : un correctif de sécurité est public dès sa proposition (le
  code de la nouvelle implémentation se lit sur la chaîne). Une faille connue resterait
  ouverte deux à quatre semaines, alors que le code du pilote n'est pas encore audité.
- **Pause d'urgence** (`Pausable`) : l'éditeur pourrait bloquer les transferts et les
  déclarations ; contraire à l'art. 7 règle 3.
- **3 sur 5** : plus robuste (deux pertes, deux compromissions), mais il faut cinq détenteurs
  de confiance dès le pilote. À réexaminer au jalon 2 → 3.
- **Deux Safes** (gouvernance à clés froides, exploitation pour les revendeurs et le
  paymaster) : sépare les risques, mais double le matériel et les procédures pour quelques
  revendeurs pilotes. Les rôles distincts du contrat permettent de séparer plus tard : le
  gestionnaire change par le timelock, le paymaster par la Safe.
- **Signataires par passkey** (signataire WebAuthn Safe) : une passkey synchronisée dépend
  d'un compte Apple ou Google ; l'outillage de signature multiple est moins mûr.
- **Revendeurs sous timelock** : une clé de revendeur compromise resterait autorisée 7 jours.
  **Autorisation sous timelock et révocation directe** : rôle supplémentaire dans le contrat
  pour un bénéfice faible, car le public ne peut pas évaluer un revendeur en 7 jours. Le
  service peut en outre couper aussitôt le calcul du HMAC (jeton d'API, décision 0014).
- **Annulation par chaque signataire, ou par un tiers indépendant** : un seul signataire
  honnête pourrait bloquer une majorité compromise. Mais un annulateur malveillant pourrait
  annuler sans fin, y compris sa propre révocation, qui passe par le timelock : ce serait un
  gel de fait, avant l'audit.
- **Exécution réservée à la Safe** : second tour de signatures sans gain de sécurité ; le
  même groupe propose et annule déjà.
- **Administrateur du timelock** (option d'OpenZeppelin) : pouvoir de reconfiguration
  immédiat, hors délai.
- **Paymaster détenu par le timelock** : une clé de sponsoring compromise viderait le dépôt
  pendant les 7 jours du retrait. **Clé de sponsoring modifiable** : modification du
  paymaster et lecture d'un stockage pendant la validation, donc mise en jeu exigée par
  ERC-7562 ; nouveau code à auditer.
- **Gel par renonciation aux deux rôles**, sans correctif : la liste blanche serait figée à
  jamais chez la Safe. **Version finale sans mise à jour** (phase 4) : le correctif serait
  repoussé, et le rôle resterait réattribuable d'ici là.
- **Gel dès le jalon 2 → 3** : la phase 4 risque d'exiger une modification du contrat (par
  exemple, la validation des déclarations de vol), devenue impossible.

### Procédure d'une mise à jour

1. La nouvelle implémentation est **déployée et son code vérifié** (Arbiscan, Sourcify)
   avant toute proposition ; la disposition du stockage (ERC-7201) est contrôlée par
   [CompatibiliteMiseAJour.t.sol](../../contracts/test/CompatibiliteMiseAJour.t.sol) :
   emplacements figés ; mise à jour du registre déployé vers l'implémentation candidate,
   par son vrai timelock, sur une copie de la chaîne, avec l'état comparé avant et après.
   Si un test échoue, on ne propose pas.
2. La Safe (2 signatures) **programme** `upgradeToAndCall` dans le timelock. L'événement
   `CallScheduled` publie la cible et l'appel complet, donc l'implémentation visée ;
   l'éditeur l'annonce publiquement.
3. Pendant **7 jours**, chacun peut lire le code et alerter ; la Safe peut annuler.
   L'exécution anticipée est refusée (`TimelockUnexpectedOperationState`).
4. Après le délai, **n'importe qui exécute**.

Le service d'indexation (0008) devra alerter sur `CallScheduled`, `Cancelled`,
`RoleGranted` et `RoleRevoked`, et sur les changements de signataires de la Safe.

**Limite assumée** : les détenteurs ne peuvent pas « sortir » du registre. Le délai donne à
tous le temps de voir et d'alerter, et à l'éditeur celui d'annuler ; il n'arrête pas deux
signataires compromis et déterminés. Compensations : portefeuilles matériels détenus par des
personnes distinctes, audit, puis gel.

### Outils

- [Gouvernance.sol](../../contracts/script/utils/Gouvernance.sol) : création de la Safe et du
  timelock, déploiement complet, transfert, vérification de la configuration, transactions
  Safe. Code commun aux scripts et aux tests.
- [DeployerGouverne.s.sol](../../contracts/script/DeployerGouverne.s.sol) : **déploiement
  réel prêt**. Il refuse Arbitrum One tant que le jalon 1 → 2 n'est pas franchi, ainsi
  qu'un seuil inférieur à 2, une Safe sans signataire de réserve, un délai inférieur à
  7 jours hors testnet, une adresse de déploiement ou une clé de sponsoring parmi les
  signataires, et un fichier de déploiement existant. Il vérifie la configuration avant de
  la consigner.
- [TransfererGouvernance.s.sol](../../contracts/script/TransfererGouvernance.s.sol) :
  transfert d'un déploiement existant, renonciation de l'ancien détenteur.
- [MiseAJourGouvernee.s.sol](../../contracts/script/MiseAJourGouvernee.s.sol) : `proposer()`,
  `executer()`, `annuler()` ; opération consignée dans `deployments/mise-a-jour-<chainId>.json`.
- Les scripts de la phase 1 et le [scénario](../../scenario/README.md) autorisent et
  révoquent les revendeurs par la Safe.

### Tests Foundry

- [Gouvernance.t.sol](../../contracts/test/Gouvernance.t.sol), 14 tests :
  - configuration du déploiement réel ; configurations faibles refusées ;
  - mise à jour visible (`CallScheduled`) puis exécutée par un tiers après le délai, données
    conservées ;
  - exécution avant le délai refusée ; délai inférieur au minimum refusé ;
  - programmation réservée à la Safe ; annulation par la Safe seule ;
  - personne ne met à jour ni ne s'attribue `METTEUR_A_JOUR` hors du timelock ; changement de
    délai sous timelock ;
  - revendeurs autorisés et révoqués directement par la Safe ; changement de gestionnaire
    sous timelock ;
  - **gel irréversible** : après renonciation, le timelock ne peut ni reprendre le rôle ni
    mettre à jour ; il peut encore désigner un gestionnaire ; les jetons restent cessibles ;
  - paymaster réservé à la Safe ;
  - transfert d'un déploiement existant **sans rôle résiduel**.
- [GouvernanceSafe.t.sol](../../contracts/test/GouvernanceSafe.t.sol), 6 tests, avec une
  **vraie Safe 2 sur 3** sur une copie d'Arbitrum Sepolia :
  - déploiement réel complet ;
  - une signature refusée (`GS020`), un intrus refusé (`GS026`), deux signatures acceptées ;
  - annulation ; retrait des fonds du paymaster ;
  - registre de Sepolia : répétition du transfert et de la mise à jour, puis vérification de
    la gouvernance en place ;
  - **déploiement réel répété sur une copie locale d'Arbitrum One** (rien n'est diffusé).
- [MiseAJour.t.sol](../../contracts/test/MiseAJour.t.sol) : `METTEUR_A_JOUR` auto-administré ;
  le gel résiste à l'administrateur des rôles.
- Suite complète : **127 tests**.

### Démonstration sur Arbitrum Sepolia (2026-11-20)

Délai de **5 minutes** (testnet). Les signataires sont trois keystores de test hors dépôt,
à la place des portefeuilles matériels. Adresses consignées dans
[contracts/deployments/](../../contracts/deployments/README.md).

1. **Transfert de la gouvernance** du registre `0x43bb…3524` et du paymaster :
   - Safe 2 sur 3 [`0x9c56…B00a`](https://sepolia.arbiscan.io/address/0x9c562DFD8dA2D5A10cbf454c2eBC4Ad2F9dFB00a) ;
   - timelock [`0xedA9…0465`](https://sepolia.arbiscan.io/address/0xedA9C667028f2eCda763e4e6CcFb7D5b49390465#code),
     code vérifié sur Arbiscan et Sourcify ;
   - rôles attribués, propriété du paymaster transférée, puis **renonciation** de l'adresse
     de testnet. Contrôle par `cast` : elle n'a plus aucun rôle, ni dans le registre ni dans
     le timelock.
2. **Mise à jour proposée** : nouvelle implémentation
   [`0x90Da…10Ec`](https://sepolia.arbiscan.io/address/0x90Da6B5e6F868b4129c67996faBBbEe37d5510Ec#code)
   (le correctif du gel), code vérifié. Elle est programmée par la Safe, avec deux
   signatures, dans la transaction `0xa594…432b`.
3. **Visible** : l'événement `CallScheduled` donne la cible et `upgradeToAndCall(0x90Da…, 0x)`.
   **Exécution anticipée refusée** : `eth_call` de `execute` par une adresse quelconque,
   réponse `TimelockUnexpectedOperationState(0xfc84…5790, Ready)`. Le script refuse aussi
   tant que l'opération n'est pas prête.
4. **Exécutée après le délai** (échéance 1795186830, bloc à 1795186868) par l'adresse de
   testnet, **sans aucun rôle**, dans la transaction `0xdc0d…6663`. L'implémentation est
   `0x90Da…10Ec`, `getRoleAdmin(METTEUR_A_JOUR) = METTEUR_A_JOUR`, et les données sont
   conservées (jeton n° 4, 11 jetons émis).
5. **Scénario de bout en bout rejoué sur le registre gouverné** : 16 étapes, **79 contrôles** (74 auparavant), jeton n° 12. Les 5 contrôles ajoutés : gouvernance consignée ; l'adresse de l'éditeur n'a aucun rôle ; timelock et Safe en place ; l'éditeur seul ne peut pas autoriser un revendeur ; une seule signature de la Safe ne suffit pas. Autorisation et révocation du revendeur par la Safe (2 signatures), sans délai.

**Coût** (projection sur Arbitrum One : 0,020 gwei, ETH = 1 740 $ ; [mesurer_couts.py](../../contracts/script/mesurer_couts.py)) :

| Opération | Gaz | Coût sur One |
|---|--:|--:|
| Création de la Safe 2 sur 3 | 306 195 | 0,011 $ |
| Déploiement du timelock | 1 608 736 | 0,060 $ |
| Attribution d'un rôle | ≈ 56 500 | 0,002 $ |
| Renonciation à un rôle | ≈ 30 000 | 0,001 $ |
| Transfert de propriété du paymaster | 28 669 | 0,001 $ |
| Déploiement d'une nouvelle implémentation | 2 509 605 | 0,094 $ |
| Programmation d'une mise à jour (Safe, 2 signatures) | 124 532 | 0,005 $ |
| Exécution de la mise à jour | 55 678 | 0,002 $ |
| Autorisation d'un revendeur (Safe 2 sur 3) | 195 800 | 0,008 $ |
| Révocation d'un revendeur (Safe 2 sur 3) | 84 395 | 0,004 $ |

La gouvernance coûte moins de 0,20 $ à mettre en place, et environ 0,10 $ par mise à jour,
surtout pour le déploiement de l'implémentation.

## Acceptation (2026-11-24)

Session [2026-11-24-acceptation-registre](../sessions/2026-11-24-acceptation-registre.md).
Choix de l'utilisateur : toutes les recommandations ci-dessous.

### Vérifications avant l'acceptation

| Point | État au 2026-11-24 |
|---|---|
| Conception, statut, destruction, revendeurs | **129 tests** Foundry passent, y compris sur des copies d'Arbitrum Sepolia et d'Arbitrum One |
| Gouvernance en place sur Arbitrum Sepolia | `test_RegistreDeSepoliaGouverne` vérifie la configuration consignée : rôles, timelock, Safe, aucun rôle résiduel |
| Déploiement réel | `test_DeploiementReelSurUneCopieDArbitrumOne` passe : Safe 2 sur 3, timelock de 7 jours, configuration vérifiée |
| Coût | Mesuré : registre (2026-11-18), gouvernance (2026-11-20), surcoût ERC-4337 ([0007](0007-portefeuille-safe-pimlico.md)) ; émission inchangée après [0017](0017-chiffrement-post-quantique.md) |
| Effet de 0017 | Aucun sur le contrat : la clé inscrite est la clé de **signature** du revendeur, pas celle du KEM |
| Contrôle du stockage (procédure, étape 1) | **N'était pas outillé** : `forge inspect storageLayout` est vide avec ERC-7201. Ajout de [CompatibiliteMiseAJour.t.sol](../../contracts/test/CompatibiliteMiseAJour.t.sol). Un test de mutation (deux champs inversés) fait échouer les deux tests |

### Paramètres de gouvernance

Les paramètres de la section [Gouvernance](#gouvernance-2026-11-20) sont **définitifs pour
le pilote** : délai de 7 jours ; une Safe 2 sur 3 de signataires distincts munis de
portefeuilles matériels ; gel en phase 4, annoncé 30 jours avant. Les réexamens prévus au
jalon 2 → 3 (3 sur 5, annulateur indépendant, Safes de gouvernance et d'exploitation
séparées) passeront par un **nouveau dossier**.

### Audit externe avant Arbitrum One

Le premier déploiement sur Arbitrum One est irréversible : l'adresse du proxy reste, et les
jetons ont de vrais détenteurs. Le code du pilote n'est pas encore audité, et un correctif
mettrait 7 jours à s'appliquer. Un audit externe est donc exigé **avant** ce déploiement.
Il s'ajoute à celui de la roadmap au jalon 2 → 3.

**Périmètre** :
- [RegistreJetons.sol](../../contracts/src/RegistreJetons.sol), y compris la compatibilité
  du stockage entre versions ;
- [PaymasterRegistre.sol](../../contracts/src/PaymasterRegistre.sol) ;
- la configuration de gouvernance : [Gouvernance.sol](../../contracts/script/utils/Gouvernance.sol),
  [DeployerGouverne.s.sol](../../contracts/script/DeployerGouverne.s.sol) et
  [MiseAJourGouvernee.s.sol](../../contracts/script/MiseAJourGouvernee.s.sol). L'auditeur
  vérifie qu'aucun contournement du timelock n'existe, que l'adresse de déploiement ne garde
  aucun rôle et que les paramètres sont bien ceux de ce dossier.

**Hors périmètre** :
- les contrats tiers audités utilisés tels quels (OpenZeppelin 5.7, Safe v1.4.1, module
  Candide, point d'entrée ERC-4337), sauf leur intégration ;
- les bibliothèques d'attestation ([0006](0006-attestation.md),
  [0017](0017-chiffrement-post-quantique.md)). Elles relèvent de la cryptographie appliquée
  en TypeScript, et leur audit se décide avec 0017. Il conditionne les données réelles, pas
  le déploiement du contrat.

**Critère** : celui de la roadmap au jalon 2 → 3, appliqué à la version déployée : aucun
point critique ouvert. Le rapport est publié.

### Conditions du premier déploiement sur Arbitrum One

Le script [DeployerGouverne.s.sol](../../contracts/script/DeployerGouverne.s.sol) refuse
Arbitrum One tant que les conditions suivantes ne sont pas remplies. Lever ce refus est une
modification consignée :
1. formalités légales accomplies (art. 7 règle 7 ; [0016](0016-donnees-personnelles-du-pilote.md)) ;
2. audit externe ci-dessus, sans point critique ouvert ;
3. trois signataires désignés, chacun avec un portefeuille matériel, et procédure de
   signature écrite (outil de la Safe sur Arbitrum One, annonce publique d'une mise à jour) ;
4. clé de sponsoring dans un coffre non exportable (KMS ou HSM, [0007](0007-portefeuille-safe-pimlico.md)) ;
5. licence du code des contrats choisie : le code vérifié est public, et la mission 6 veut
   qu'il survive à l'éditeur.

## Options écartées

- **Contrat non évolutif dès le départ** : plus sûr pour la mission 6, mais une faille
  découverte pendant le pilote imposerait une migration de tous les jetons.
- **Proxy sans timelock** : pouvoir immédiat de l'éditeur, contraire à la mission 6.
- **Jeton volé transférable** (le statut suivant le jeton) : un acquéreur pourrait recevoir
  un jeton volé ; rien ne justifie de céder un téléphone qu'on déclare volé.
- **Retour « volé → actif » interdit** : empêcherait la victime de corriger une erreur ou
  de signaler un téléphone retrouvé.
- **HMAC réservé à jamais après destruction** : une faute de saisie bloquerait
  définitivement l'IMEI d'un autre téléphone.
- **Pas de destruction du tout** : aucun moyen de corriger une émission erronée.
- Options de gouvernance écartées : voir [Gouvernance](#options-de-gouvernance-écartées).

## Conséquences

- Jusqu'au gel, l'éditeur conserve un pouvoir de modification, encadré et visible : délai de
  7 jours, Safe 2 sur 3, aucun contournement (l'adresse de déploiement n'a aucun rôle, la
  Safe ne peut pas mettre à jour sans le timelock).
- Le gel est un engagement de la roadmap (phase 4) ; il est irréversible.

**Centralisation (art. 7 règle 4)** : trois fonctions distinctes, chacune portée par un
rôle distinct, limitée et compensée.

| Fonction | Détenteur | Limite | Compensation |
|---|---|---|---|
| Mise à jour du registre, administration des rôles | timelock, piloté par la Safe | 7 jours de délai, 2 signatures sur 3, jusqu'au gel | visibilité ; code vérifié avant la proposition ; annulation ; gel irréversible en phase 4 |
| Liste blanche des revendeurs ([0010](0010-regles-du-pilote.md)) | Safe | autoriser ou révoquer un émetteur ; aucun pouvoir sur les jetons émis | événements publics ; les jetons émis restent valides et désignent leur revendeur (art. 7 règle 3) ; changer de gestionnaire passe par le timelock |
| Fonds du paymaster ([0004](0004-frais-sponsorises.md), [0007](0007-portefeuille-safe-pimlico.md)) | Safe | les fonds de l'éditeur seulement | mode de repli : sans paymaster, les comptes paient eux-mêmes |

**Prix accepté**
- Un correctif de sécurité est public 7 jours avant d'être appliqué.
- Deux signataires compromis peuvent programmer une mise à jour malveillante que le
  troisième ne peut pas annuler seul ; il reste la visibilité, et le gel en phase 4.
- Trois portefeuilles matériels et une signature à deux pour chaque mise à jour,
  autorisation ou révocation de revendeur et retrait de fonds.
- Coût négligeable : moins de 0,20 $ pour la mise en place, environ 0,10 $ par mise à jour.

**Amendement de la constitution** (art. 10), dans le commit d'acceptation :
- [pile technologique](../../constitutions/piletechnologique.md) : contrat du registre
  (Solidity, OpenZeppelin, proxy UUPS) et sa gouvernance (`TimelockController` d'OpenZeppelin
  d'au moins 7 jours, piloté par une multisignature Safe de l'éditeur d'au moins deux
  signatures ; gel irréversible au plus tard en phase 4). Le seuil et le nombre de
  signataires restent dans ce dossier ;
- [article 9](../../constitutions/mission.md) : 0005 parmi les décisions fondatrices (mission 6).
