# Pile technologique — Système de tokénisation de téléphone reconditionné

> Découle de [mission.md](mission.md) (arbitrages n°1 à n°4) et des conteneurs du modèle C4
> ([architechtures/workspace.dsl](../architechtures/workspace.dsl)).
>
> **Statuts** : **DÉCIDÉ** (validé, figé sauf nouvel arbitrage) · **PROPOSÉ** (choix par
> défaut, à confirmer) · **OUVERT** (options listées, pas de choix).

## 1. Synthèse

| Conteneur / brique | Technologie | Statut |
|---|---|---|
| Blockchain | L2 publique compatible EVM | DÉCIDÉ (arbitrage n°3) |
| Réseau L2 | Base, Polygon PoS ou Arbitrum | OUVERT |
| Smart contracts du registre | Solidity, ERC-721, OpenZeppelin, Foundry | PROPOSÉ |
| Portefeuille | Compte intelligent ERC-4337 et passkey | DÉCIDÉ (arbitrage n°4) |
| Paiement des frais | Paymaster ERC-4337 alimenté par l'éditeur | DÉCIDÉ (arbitrage n°4) |
| Fournisseur bundler / paymaster | Pimlico, Alchemy, Coinbase Developer Platform | OUVERT |
| Format de l'attestation | SD-JWT VC signé par le revendeur | PROPOSÉ |
| Chiffrement de l'attestation | AES-256-GCM et clé enveloppée par HPKE (X25519) | PROPOSÉ |
| Stockage des attestations | IPFS, avec épinglage redondant | PROPOSÉ |
| Service de consultation IMEI | HMAC-SHA-256, pepper non exportable dans un KMS ou HSM | PROPOSÉ |
| API backend et indexeur | TypeScript (Node.js), viem | PROPOSÉ |
| Base d'index | PostgreSQL, reconstructible depuis les événements de la chaîne | PROPOSÉ |
| Application propriétaire | Flutter (Android, iOS) | PROPOSÉ |
| Application revendeur | Application web (Next.js) | PROPOSÉ |

## 2. Blockchain et smart contracts

### 2.1 Réseau — L2 EVM (DÉCIDÉ), réseau précis (OUVERT)

Les critères pour départager Base, Polygon PoS et Arbitrum :
- **coût** d'une émission ERC-721 et stabilité de ce coût ;
- **support des passkeys** : précompilé de vérification P-256 (RIP-7212), qui rend peu
  coûteuse la signature par biométrie ;
- **écosystème ERC-4337** : bundlers et paymasters disponibles ;
- **degré de décentralisation** du séquenceur et possibilité de sortie forcée vers L1 ;
- **pérennité** du réseau (mission 6).

Développement et tests sur le testnet du réseau retenu.

### 2.2 Contrat du registre (PROPOSÉ)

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

**Point ouvert — évolutivité du contrat.** Un contrat évolutif (proxy) permet de corriger
des bugs, mais donne à l'éditeur un pouvoir sur le registre, ce qui contredit la mission 6.
Options : contrat non évolutif avec migration explicite, ou proxy UUPS avec délai (timelock)
et multisignature.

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
- SDK de compte (Safe, ZeroDev, Coinbase Smart Wallet…) : **OUVERT**, à choisir avec le
  fournisseur de bundler et de paymaster.

## 4. Attestation : format, chiffrement, stockage

### 4.1 Format — SD-JWT VC (PROPOSÉ)

- Le revendeur signe l'attestation, et **chaque champ** (modèle, date, revendeur, prix,
  IMEI, numéro de série, identité) est divulgable séparément.
- Le propriétaire révèle uniquement les champs choisis (CU1, CU3). Le vérificateur contrôle
  la signature du revendeur sur ces champs.
- Standard IETF, compatible avec l'écosystème des identités numériques (portefeuilles
  européens et équivalents).
- Option écartée pour l'instant : les preuves ZK (hors périmètre, mission.md §8).

### 4.2 Chiffrement — multi-destinataires (PROPOSÉ)

- L'attestation est chiffrée avec une clé symétrique aléatoire (**AES-256-GCM**).
- Cette clé est enveloppée par **HPKE (RFC 9180, X25519)** pour chaque destinataire : le
  propriétaire et le revendeur émetteur (arbitrage n°2).
- La clé de chiffrement du propriétaire est **distincte** de sa passkey (une passkey sert
  à signer, pas à déchiffrer). Elle est stockée dans le trousseau sécurisé du téléphone et
  couverte par le mécanisme de récupération.
- À la cession, l'ancien propriétaire ré-enveloppe la clé pour le nouveau. Le système ne
  détient jamais de clé de déchiffrement.

### 4.3 Stockage — IPFS (PROPOSÉ)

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

### 5.2 API backend et indexeur (PROPOSÉ)

- **TypeScript sur Node.js**, avec **viem** pour lire et écouter la blockchain.
- Rôles : dépôt et lecture des attestations chiffrées sur IPFS, indexation des événements
  du contrat, calcul des règles de sponsoring du paymaster.
- L'API ne manipule que des données chiffrées et ne peut rien déchiffrer.

### 5.3 Base d'index (PROPOSÉ)

- **PostgreSQL**.
- **Rôle clarifié** : c'est un **cache** de `HMAC → identifiant du jeton → statut`, alimenté
  par les événements du contrat. La source de vérité reste la blockchain, et l'index peut
  être entièrement reconstruit à partir de la chaîne.
- Cela répond au point ouvert du conteneur « Base d'index » dans le modèle C4.

## 6. Applications

### 6.1 Application / portefeuille propriétaire — Flutter (PROPOSÉ)

- Une seule base de code pour Android et iOS.
- Accès à l'enclave sécurisée (passkeys, trousseau), à la caméra (QR codes pour les défis
  CU1 et la réception du jeton) et à la biométrie.
- Sert aussi d'application de vérification pour l'acquéreur (CU1, CU2).

### 6.2 Application revendeur — Web, Next.js (PROPOSÉ)

- Utilisée au comptoir, sur ordinateur ou tablette.
- Saisie de la facture et des informations du téléphone, signature de l'attestation,
  chiffrement côté navigateur avant envoi (le système ne voit jamais l'attestation en
  clair).
- Clé de signature du revendeur : point ouvert (passkey du poste, clé matérielle, ou KMS
  du revendeur).

## 7. Points ouverts

- **Réseau L2** : Base, Polygon PoS ou Arbitrum (§2.1).
- **Fournisseur bundler / paymaster et SDK de compte** (§3).
- **Évolutivité du contrat** : non évolutif ou proxy avec timelock (§2.2).
- **Procédure de rotation du pepper** compatible avec les HMAC inscrits sur la chaîne (§5.1).
- **Clé de signature du revendeur** (§6.2).
- **Hébergement** des services centralisés (cloud, région, conformité aux règles locales
  sur les données).
