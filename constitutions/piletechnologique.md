# Pile technologique — Système de tokénisation de téléphone reconditionné

> Découle de [mission.md](mission.md) (arbitrages n°1 à n°4) et des conteneurs du modèle C4
> ([architechtures/workspace.dsl](../architechtures/workspace.dsl)).
>
> **Statuts** : **DÉCIDÉ** (validé, figé sauf nouvel arbitrage) · **PAR DÉFAUT** (retenu
> pour démarrer, révisable sans arbitrage formel) · **OUVERT** (options listées, pas de
> choix).

## 1. Synthèse

| Conteneur / brique | Technologie | Statut |
|---|---|---|
| Blockchain | L2 publique compatible EVM | DÉCIDÉ (arbitrage n°3) |
| Réseau L2 | Arbitrum One (testnet : Arbitrum Sepolia) | DÉCIDÉ |
| Smart contracts du registre | Solidity, ERC-721, OpenZeppelin, Foundry ; proxy UUPS avec timelock | PAR DÉFAUT |
| Portefeuille | Compte intelligent ERC-4337 et passkey | DÉCIDÉ (arbitrage n°4) |
| Paiement des frais | Paymaster ERC-4337 alimenté par l'éditeur | DÉCIDÉ (arbitrage n°4) |
| Compte intelligent et bundler / paymaster | Safe (module passkey), Pimlico via permissionless.js | PAR DÉFAUT |
| Format de l'attestation | SD-JWT VC signé par le revendeur | PAR DÉFAUT |
| Chiffrement de l'attestation | AES-256-GCM et clé enveloppée par HPKE (X25519) | PAR DÉFAUT |
| Stockage des attestations | IPFS, avec épinglage redondant | PAR DÉFAUT |
| Service de consultation IMEI | HMAC-SHA-256, pepper non exportable dans un KMS ou HSM | PAR DÉFAUT |
| API backend et indexeur | TypeScript (Node.js), viem | PAR DÉFAUT |
| Base d'index | PostgreSQL, reconstructible depuis les événements de la chaîne | PAR DÉFAUT |
| Application propriétaire | Flutter (Android, iOS) | PAR DÉFAUT |
| Application revendeur | Application web (Next.js) | PAR DÉFAUT |

## 2. Blockchain et smart contracts

### 2.1 Réseau — Arbitrum One (DÉCIDÉ)

Les critères qui ont départagé Arbitrum One, Base et Polygon PoS :
- **coût** d'une émission ERC-721 et stabilité de ce coût ;
- **support des passkeys** : précompilé de vérification P-256 (RIP-7212), qui rend peu
  coûteuse la signature par biométrie ;
- **écosystème ERC-4337** : bundlers et paymasters disponibles ;
- **degré de décentralisation** du séquenceur et possibilité de sortie forcée vers L1 ;
- **pérennité** du réseau (mission 6).

Développement et tests sur le testnet du réseau retenu.

#### Comparaison (données de novembre 2026, à revérifier sur L2BEAT avant décision)

| Critère | Arbitrum One | Base | Polygon PoS |
|---|---|---|---|
| Nature | Rollup optimiste sur Ethereum | Rollup optimiste sur Ethereum (OP Stack) | **Chaîne latérale** : sécurité assurée par ses propres validateurs, pas par Ethereum |
| Maturité L2BEAT | Stage 1 | Stage 1 (depuis novembre 2026, sous revue) | Non classé (hors rollups) |
| Mises à jour du protocole | Délai de plusieurs jours : les utilisateurs peuvent sortir avant une mise à jour qu'ils refusent | **Sans délai** : multisig coordinateur et Security Council | Gouvernance Polygon |
| Gouvernance | DAO Arbitrum | Coinbase (opérateur du séquenceur) | Polygon Labs et validateurs |
| Frais (transaction simple) | Quelques millièmes à quelques centimes de $ | Environ 1 à 10 fois moins cher qu'Arbitrum | Inférieurs au centime |
| Précompilé passkey (RIP-7212) | Oui (ArbOS 30) | Oui | Probable, non confirmé |
| Écosystème ERC-4337 / paymaster | Large (fournisseurs multiples) | Large, plus Coinbase Smart Wallet et paymaster Coinbase intégrés | Large |

**Lecture pour le projet.**
- **Polygon PoS est écarté.** Ce n'est pas un L2 au sens de l'arbitrage n°3 : les jetons ne
  bénéficieraient pas de la sécurité d'Ethereum.
- Aux volumes visés, l'écart de frais entre Arbitrum et Base est négligeable : de l'ordre
  du centime par opération, payé par le paymaster.
- Le critère qui départage est la **mission 6** (les preuves survivent à la disparition
  d'un acteur). Sur Base, une seule entreprise peut modifier immédiatement le protocole.
  Sur Arbitrum, les mises à jour passent par une DAO et laissent un délai de sortie.

**Décision : Arbitrum One** (testnet : Arbitrum Sepolia). Base reste l'alternative
crédible si l'intégration avec Coinbase Smart Wallet et le paymaster Coinbase devient
prioritaire.

Sources : [L2BEAT](https://l2beat.com),
[analyse des stages](https://www.iamuvin.com/blog/l2-rollup-stages-risk-guide-2026),
[Base vs Arbitrum 2026](https://eco.com/support/en/articles/15183718-base-vs-arbitrum-2026-which-l2-fits-your-use-case),
[RIP-7212](https://github.com/ethereum/RIPs/blob/master/RIPS/rip-7212.md),
[AIP Arbitrum RIP-7212](https://forum.arbitrum.foundation/t/aip-support-rip-7212-for-account-abstraction-wallets-arbos-30/23298).

### 2.2 Contrat du registre (PAR DÉFAUT)

- **Solidity** avec les contrats audités **OpenZeppelin** : `ERC721` et `AccessControl`.
- Données par jeton : CID IPFS de l'attestation chiffrée, `HMAC(pepper, IMEI)`, adresse
  du revendeur émetteur, statut (`actif`, `volé`, `perdu`).
- Unicité : un seul jeton actif par HMAC. Le contrat refuse une seconde émission.
- Rôle `REVENDEUR` : seules les adresses autorisées peuvent émettre (lié à la question
  ouverte « revendeurs agréés »).
- Statut : modifiable par le **détenteur du jeton** uniquement.
- Événements (`Emis`, `Transfere`, `StatutModifie`) : ils alimentent l'indexeur (§5).
- Outillage : **Foundry** (tests, fuzzing, déploiement). Un audit externe est à prévoir
  avant la mise en production.

**Évolutivité du contrat (PAR DÉFAUT).** Un contrat évolutif permet de corriger des bugs,
mais donne à l'éditeur un pouvoir sur le registre, ce qui contredit la mission 6. Choix
retenu pour démarrer :
- **proxy UUPS**, mises à jour soumises à un **timelock** (7 jours minimum) et à une
  **multisignature** de l'éditeur : les détenteurs voient toute mise à jour à l'avance ;
- **gel** des mises à jour (renonciation au droit de mise à jour) une fois le contrat
  audité et stabilisé, au plus tard en phase 4 de la roadmap.

Option écartée pour démarrer : contrat non évolutif dès le départ. C'est plus sûr pour la
mission 6, mais une faille découverte pendant le pilote imposerait une migration de tous
les jetons.

## 3. Portefeuille et frais (arbitrage n°4)

- **Compte intelligent ERC-4337**, créé à la première ouverture de l'application, sans
  phrase de récupération à noter.
- **Signature par passkey** (clé P-256 dans l'enclave sécurisée du téléphone, déverrouillée
  par biométrie).
- **Paymaster** : sponsorise les opérations selon des règles (émission par un revendeur
  autorisé, nombre de transferts et de déclarations limité par jeton et par période).
- **Repli** : si le paymaster ne sponsorise plus, le compte peut payer son gas lui-même.
- **Récupération** (arbitrage n°2) : gardiens 2 sur 3 au niveau du compte intelligent
  (par exemple : un appareil de secours, un proche, un service de récupération).
- **Compte Safe** avec module passkey (PAR DÉFAUT) : standard ouvert et audité, déployé
  sur Arbitrum, qui gère nativement les gardiens de récupération.
- **Pimlico** comme bundler et paymaster, via **permissionless.js** (PAR DÉFAUT) : basé sur
  viem, comme le backend, et remplaçable par un autre fournisseur ERC-4337 sans changer
  les comptes. À confirmer au jalon 1 avec les coûts mesurés.

## 4. Attestation : format, chiffrement, stockage

### 4.1 Format — SD-JWT VC (PAR DÉFAUT)

- Le revendeur signe l'attestation, et **chaque champ** (modèle, date, revendeur, prix,
  IMEI, numéro de série, identité, **référence FNE ou RNE**) est divulgable séparément.
  La référence FNE rattache l'attestation à la facture légale (cadrelegal.md §3).
- Le propriétaire révèle uniquement les champs choisis (CU1, CU3). Le vérificateur contrôle
  la signature du revendeur sur ces champs.
- Standard IETF, compatible avec l'écosystème des identités numériques (portefeuilles
  européens et équivalents).
- Option écartée pour l'instant : les preuves ZK (hors périmètre, mission.md §8).

### 4.2 Chiffrement — multi-destinataires (PAR DÉFAUT)

- L'attestation est chiffrée avec une clé symétrique aléatoire (**AES-256-GCM**).
- Cette clé est enveloppée par **HPKE (RFC 9180, X25519)** pour chaque destinataire : le
  propriétaire et le revendeur émetteur (arbitrage n°2).
- La clé de chiffrement du propriétaire est **distincte** de sa passkey (une passkey sert
  à signer, pas à déchiffrer). Elle est stockée dans le trousseau sécurisé du téléphone et
  couverte par le mécanisme de récupération.
- À la cession, l'ancien propriétaire ré-enveloppe la clé pour le nouveau. Le système ne
  détient jamais de clé de déchiffrement.

### 4.3 Stockage — IPFS (PAR DÉFAUT)

- Épinglage chez **au moins deux fournisseurs indépendants** (un service d'épinglage et un
  nœud Kubo de l'éditeur), pour que les attestations survivent à un fournisseur.
- Le portefeuille du propriétaire conserve aussi une copie locale de son attestation
  chiffrée, et peut la ré-épingler (mission 6).

## 5. Services du système

### 5.1 Service de consultation IMEI (arbitrage n°1)

- `HMAC-SHA-256(pepper, IMEI)`, avec l'IMEI normalisé (15 chiffres, chiffre de contrôle
  vérifié) avant calcul.
- **Pepper non exportable** dans un KMS cloud qui supporte les opérations HMAC, ou dans un
  HSM : le service demande le calcul et ne voit jamais le pepper.
- Limitation de débit, authentification légère, journal d'audit des consultations.
- Rotation du pepper : nouveau pepper, recalcul de l'index à partir des émissions futures.
  La procédure exacte est à concevoir, car l'ancien HMAC est inscrit dans le contrat.

### 5.2 API backend et indexeur (PAR DÉFAUT)

- **TypeScript sur Node.js**, avec **viem** pour lire et écouter la blockchain.
- Rôles : dépôt et lecture des attestations chiffrées sur IPFS, indexation des événements
  du contrat, calcul des règles de sponsoring du paymaster.
- L'API ne manipule que des données chiffrées et ne peut rien déchiffrer.

### 5.3 Base d'index (PAR DÉFAUT)

- **PostgreSQL**.
- **Rôle clarifié** : c'est un **cache** de `HMAC → identifiant du jeton → statut`, alimenté
  par les événements du contrat. La source de vérité reste la blockchain, et l'index peut
  être entièrement reconstruit à partir de la chaîne.
- Cela répond au point ouvert du conteneur « Base d'index » dans le modèle C4.

## 6. Applications

### 6.1 Application / portefeuille propriétaire — Flutter (PAR DÉFAUT)

- Une seule base de code pour Android et iOS.
- Accès à l'enclave sécurisée (passkeys, trousseau), à la caméra (QR codes pour les défis
  CU1 et la réception du jeton) et à la biométrie.
- Sert aussi d'application de vérification pour l'acquéreur (CU1, CU2).

### 6.2 Application revendeur — Web, Next.js (PAR DÉFAUT)

- Utilisée au comptoir, sur ordinateur ou tablette.
- Saisie de la facture et des informations du téléphone, signature de l'attestation,
  chiffrement côté navigateur avant envoi (le système ne voit jamais l'attestation en
  clair).
- Clé de signature des attestations (PAR DÉFAUT) : clé ES256 **non extractible** générée
  par WebCrypto sur le poste du revendeur. Sa clé publique est enregistrée avec le rôle
  `REVENDEUR`, pour que tout vérificateur puisse contrôler les attestations. Une clé
  matérielle ou un KMS du revendeur pourront la remplacer plus tard.

## 7. Points ouverts

- **Procédure de rotation du pepper** compatible avec les HMAC inscrits sur la chaîne (§5.1).
- **Hébergement** des services centralisés : en CEDEAO, ou hors CEDEAO avec autorisation
  de transfert de l'ARTCI (cadrelegal.md §2).
