# 0024 — Passerelle de l'éditeur : dépôts signés, bundler standard, relais de la récupération

- **Statut** : **Accepté** le 2026-11-27
- **Date** : 2026-11-27
- **Constitution** : art. 7 règles 1 à 4 et 6 ; pile technologique, règles de choix ; aucun
  amendement
- **Met en œuvre** : [0023](0023-modele-c4-et-mvp.md) § 2 et § 4 (brique 1 du MVP) ;
  [0015](0015-recuperation-par-gardiens.md) (relais de la récupération) ;
  [0006](0006-attestation.md) (dépôt sur IPFS)
- **Étend** : [0022](0022-veilleur-et-alertes.md) (surveillance de l'adresse de relais,
  opération `alimenter-relais` de l'outil de la Safe)

## Contexte

0023 a fixé la passerelle de l'éditeur : seule porte d'entrée publique côté serveur, sans
clé de valeur, qui dépose les attestations chiffrées sur le nœud IPFS, soumet les
opérations ERC-4337 (`handleOps`) et relaie les transactions de la récupération. Jusqu'ici,
le scénario de bout en bout faisait tout cela par l'adresse de testnet `phonetok-sepolia`,
qui est aussi l'**adresse de déploiement** et l'ancienne clé de sponsoring, et par l'API
RPC du nœud IPFS.

**Contraintes**
- Art. 7 règles 3 et 4 : la passerelle ne décide pas du sponsoring (c'est le service de
  0021) et n'a aucun pouvoir sur les jetons. Sans elle, tout bundler, relais ou service
  d'épinglage fait le même travail.
- Art. 7 règles 1 et 2 : elle ne voit que des données chiffrées ou publiques.
- Périmètre audité (0019) : inchangé.

**Points à trancher** (passation du 2026-11-27) : contrôles contre l'abus (taille et débit
des dépôts, opérations relayées), simulation avant soumission, nonce et gaz de l'adresse
de relais, alimentation et surveillance.

### Constats (2026-11-27)

- Une enveloppe chiffrée réelle (deux destinataires, MLKEM768-X25519) pèse **5 681 octets**.
- **Seuls les revendeurs déposent** : le CID est fixé à l'émission (0006). Leur clé ES256 est
  déjà inscrite dans le registre par la Safe ; elle peut authentifier le dépôt sans base de
  comptes.
- Les deux `handleOps` du scénario précédent ont **remboursé** l'adresse qui les a soumis
  (+0,35 et +0,03 µETH) : le point d'entrée lui verse le gaz mesuré plus le
  `preVerificationGas`. Ce dernier doit couvrir le coût intrinsèque, les données d'appel
  et, sur Arbitrum, la **composante L1** (publication sur Ethereum), estimée par
  `NodeInterface.gasEstimateL1Component` : 835 gaz pour 2 000 octets sur Sepolia, bien plus
  sur Arbitrum One. La marge du scénario précédent était de 1 500 gaz.
- Les transactions de récupération (0015) sont payées **sans remboursement**.
- Le coffre du service de sponsoring (PKCS#11, AWS KMS, secp256k1, `s` bas, `v` calculé)
  sait signer le condensat d'une transaction : il sert tel quel à l'adresse de relais.
- Kubo lit un bloc **sans le chercher sur le réseau** (`block/get` avec `offline`) : la
  passerelle ne sert ainsi que ce que l'éditeur épingle.

## Options

**Dépôts IPFS**
1. **Revendeur inscrit, dépôt signé ES256** avec sa clé du registre (retenue).
2. Jeton d'API du revendeur, vérifié auprès du service de consultation : lie la passerelle
   à ce service et à son magasin de jetons.
3. Ouvert, avec limites et désépinglage des dépôts qu'aucun jeton n'inscrit : le plus
   exposé au remplissage.

**API du bundler**
1. **JSON-RPC standard des bundlers** (ERC-7769, v0.7) (retenue) : les applications
   changent de bundler par une URL (0007).
2. API REST propre : plus simple, mais propre à l'éditeur.

**Règles du relais**
1. **Strictes** (retenue) : notre paymaster ou aucun ; simulation ; prix et
   `preVerificationGas` qui remboursent le relais ; liste fermée pour la récupération ;
   quotas et budget.
2. Souples : tout paymaster, tout appel qui passe en simulation. La passerelle deviendrait
   un bundler et un relais généralistes, payés par l'éditeur.

**Clé et alimentation de l'adresse de relais**
1. **Clé en coffre, alimentée par la Safe** (retenue).
2. Clé en coffre, alimentée directement par l'exploitant.
3. Keystore chiffré monté dans le conteneur.

## Décision

Choix de l'utilisateur : toutes les recommandations, en une seule série de questions.

### 1. Service

[services/passerelle/](../../services/passerelle/README.md), en TypeScript (Node.js, viem),
conteneur avec SoftHSM2 en phase 1. Il réutilise le coffre du service de sponsoring et le
calcul du CID d'`attestation/`.

| Route | Rôle |
|---|---|
| `POST /v1/attestations` | dépôt signé par un revendeur inscrit |
| `GET /ipfs/<cid>` | lecture d'un bloc épinglé par l'éditeur, jamais cherché sur le réseau |
| `POST /rpc` | bundler ERC-4337 standard |
| `POST /v1/relais` | transaction de récupération, liste fermée |
| `GET /sante` | adresse de relais et solde, paymaster, registre, nœud IPFS |

L'API RPC du nœud IPFS n'est **jamais exposée** : la passerelle la joint par le réseau
Docker du nœud.

**Démarrage refusé** si le nœud n'est pas Arbitrum Sepolia (phase 1), si le point d'entrée
du paymaster n'est pas le v0.7, ou si l'adresse de relais est la clé de sponsoring, le
propriétaire du paymaster, ou a un rôle dans le registre.

### 2. Dépôts : signés par un revendeur inscrit

- Le revendeur signe en ES256, avec la clé que la Safe a inscrite dans le registre, le
  message `phonetok-depot-v1` : chaîne, registre, adresse du revendeur, CID, horodatage
  ([attestation/src/ipfs.ts](../../attestation/src/ipfs.ts)). Ce message contient des
  deux-points et des retours à la ligne : il ne peut pas être pris pour l'entrée signée
  d'un JWS, que la même clé signe.
- Contrôles, dans cet ordre :
  1. taille : **32 Kio** au plus ;
  2. en-têtes, horodatage à **± 5 minutes** ;
  3. forme d'une enveloppe JWE de 0006 et 0017, sans rien déchiffrer ;
  4. clé lue dans le registre, gardée **une minute** : un revendeur révoqué ne dépose plus
     dans la minute ;
  5. rejeu de la même signature refusé ;
  6. **200 dépôts par revendeur et par 24 h**.
- Le bloc est épinglé sur le nœud de l'éditeur, puis chez le **second fournisseur** par
  l'API standard *IPFS Pinning Service*, s'il est configuré. Son échec est signalé, sans
  faire échouer le dépôt. En phase 1, aucun compte n'est ouvert.

### 3. Bundler : API standard, règles strictes

- Méthodes : `eth_sendUserOperation`, `eth_getUserOperationReceipt`,
  `eth_supportedEntryPoints`, `eth_chainId`. Point d'entrée v0.7 seulement, **une
  opération par lot**.
- Règles avant simulation :
  - paymaster : **le nôtre** (opération sponsorisée par le service de 0021) **ou aucun**
    (le compte paie, mode de repli de 0004). Tout autre paymaster est refusé (-32504) ;
  - `maxFeePerGas` au moins égal au prix de base, au plus 10 fois ;
  - plafonds : validation 1 500 000, appel 1 000 000, `preVerificationGas` 300 000,
    paymaster 200 000 et 200 000, total 3 000 000 ;
  - **`preVerificationGas` ≥ 21 000 + gaz des données du lot + composante L1 + 5 000**. Le
    client l'estime avant les signatures (`estimerPreVerification` : signatures fictives de
    la longueur finale, 16 gaz par octet, L1 + 25 %) ; l'estimation dépasse toujours
    l'exigence ;
  - 30 opérations par compte et par 24 h.
- **Simulation** : `eth_call` de `handleOps([op], relais)` depuis l'adresse de relais. Elle
  exécute la validation du compte et du paymaster comme la transaction le fera. Un refus
  est rendu avec le motif du point d'entrée (`AA3x` : paymaster, -32501 ; sinon -32500).
- Puis estimation du gaz (+ 25 %) et diffusion, au `maxFeePerGas` de l'opération, sans
  pourboire : le relais ne paie jamais plus par unité de gaz que ce que l'opération
  rembourse.
- Le reçu est suivi : la dépense de l'adresse de relais et le remboursement du point
  d'entrée sont consignés. Un `handleOps` qui échoue après la simulation est signalé.
- `eth_estimateUserOperationGas` n'est **pas** fourni au MVP : les applications fixent
  leurs limites, comme le scénario.

### 4. Relais de la récupération : liste fermée

| Cible | Appel | Compte du quota |
|---|---|---|
| module de récupération Candide v0.2.0 (3 jours, 7 jours, 3 minutes d'essai) | `multiConfirmRecovery`, `finalizeRecovery` | le compte récupéré |
| compte Safe | `execTransaction` vers le module, sans valeur, appel délégué ni remboursement : `cancelRecovery`, `addGuardianWithThreshold`, `revokeGuardianWithThreshold`, `changeThreshold` | ce compte |
| fabrique Safe v1.4.1 | `createProxyWithNonce` du singleton SafeL2, initialisé par `setup` | le compte créé, lu en simulation |
| fabrique des signataires WebAuthn v0.2.1 | `createSigner` | le signataire créé, lu en simulation |

- Tout autre appel est refusé (422), le registre compris : le paymaster en couvre les appels
  (0007).
- Simulation, puis **1 000 000 de gaz** au plus, **10 transactions par compte et par
  24 h**, prix de base × 2 au plus.
- **Budget journalier** de la dépense non remboursée : 25 % du solde cible par 24 h
  (0,0005 ETH sur Sepolia). Au-delà, 503 : l'utilisateur peut soumettre lui-même, ou passer
  par un autre relais.

### 5. Adresse de relais

- **Clé en coffre**, générée dedans et non exportable, comme la clé de sponsoring (0021) :
  jeton SoftHSM2 **distinct** `phonetok-relais` en phase 1, AWS KMS en production. Elle
  n'est ni l'adresse de déploiement, ni la clé de sponsoring, ni un signataire, ni la Safe,
  et n'a **aucun rôle**. L'outil de la Safe refuse qu'elle devienne revendeur ou
  signataire.
- **Nonce et gaz** : une transaction à la fois, dans une file sérialisée (simulation,
  nonce, signature, diffusion). Nonce = max(nonce « pending » du nœud, nonce local). Une
  erreur de nonce remet le nonce local à zéro, avec un nouvel essai. EIP-1559 sans
  pourboire.
- **Alimentation par la Safe** : `operation_safe.py preparer alimenter-relais
  complement`, deux signatures. C'est la seconde exception à « la Safe n'envoie pas
  d'ETH », après `deposer()` : un **virement sans données** vers la seule adresse `relais`
  du fichier de déploiement. L'outil refuse toute autre cible, des données ajoutées, et une
  adresse de relais qui aurait un rôle ou serait une autre clé de l'éditeur.
- **Solde cible : quatre semaines de dépense non remboursée** ; 0,002 ETH sur Sepolia, à
  mesurer au pilote. **Perte maximale si la clé est compromise : ce solde.**
- **Surveillance** par le veilleur : alerte sous 50 %, réapprovisionnement sous 25 % ; le
  virement de la Safe vers l'adresse de relais est une transaction prévue, tout autre
  virement reste critique. Le bilan quotidien donne le solde.
- **Compromission** : arrêt de la passerelle, nouvelle clé (`relais-v2`), nouvelle adresse
  consignée. L'ancienne n'a aucun pouvoir ; son solde est perdu au pire. Aucun jeton n'est
  touché.

### 6. Fichier de déploiement

`contracts/deployments/<chainId>.json` reçoit `relais` et `soldeCibleRelais`. Le veilleur
et l'outil de la Safe les lisent.

## Démonstration sur Arbitrum Sepolia (2026-11-27)

Données fictives seulement ; keystores de test pour les signataires de la Safe.

**Service et coffre**
- **43 tests** de la passerelle (chaîne simulée) : formats JSON-RPC v0.7 (aller et retour,
  `userOpHash` égal à celui de viem), règles, `preVerificationGas` (l'estimation du client
  couvre toujours l'exigence), dépôt signé (enveloppe réelle, refus 400, 401, 403, 409, 413,
  422, 429), liste fermée du relais, file et nonces de l'émetteur, bundler et relayeur,
  second fournisseur simulé. 54 tests d'`attestation/` (nœud Kubo démarré), 30 du veilleur (dont 3 nouveaux).
- Clé `relais-v1` générée dans le jeton SoftHSM2 `phonetok-relais` : adresse
  `0x7f2312fbBdC52406d53A1956Da8c08d4ed566362`, **non exportable**. La passerelle démarre,
  joint le nœud IPFS par son réseau Docker et ne sert un bloc absent qu'en 404, sans le
  chercher.

**Alimentation par la Safe**
- La trésorerie de test approvisionne la Safe (0,0025 ETH).
- `alimenter-relais complement` : 0,002 ETH, nonce 24, signatures de S1 (EIP-712) et S2
  (message), transaction
  [`0x85b3…4995`](https://sepolia.arbiscan.io/tx/0x85b3c6bfebf362f673e80bd0ebb9b00317f0dde08e5bfc3067040004fc694995)
  ([fichier d'opération](../../contracts/deployments/operations-421614/2026-11-27-24-alimenter-relais.json)).
- Deux fichiers falsifiés sont **refusés** : virement vers l'adresse de déploiement ;
  virement avec des données.
- Le veilleur, sur l'état réel, classe ce virement comme une transaction **prévue** (info),
  sans alerte critique.

**Scénario de bout en bout réussi, 103 contrôles** (jeton n° 17). Tout passe par la
passerelle, sauf les transactions de la Safe et l'approvisionnement du revendeur jetable :
- dépôt signé par la clé ES256 inscrite du revendeur ; refus d'un dépôt non signé (401),
  signé par une adresse sans clé (403), de plus de 32 Kio (413) ; après la révocation du
  revendeur, son dépôt est refusé (403) ;
- lectures de l'attestation par `GET /ipfs/<cid>` ;
- relais : déploiement du compte du vendeur et de celui du proche, confirmations des
  gardiens, annulation par le vendeur, finalisation, signataire WebAuthn de la nouvelle
  passkey. Refus d'un appel au registre (422) et d'une finalisation vouée à l'échec, sans
  rien payer ;
- bundler : cession et déclaration de vol (avec déploiement du compte), soumises par
  l'adresse de relais. Refus d'une opération d'un autre paymaster (-32504) et d'une
  opération sans paymaster ni fonds, en simulation (`AA21 didn't pay prefund`).

| `handleOps` | `preVerificationGas` estimé | Dépense du relais | Remboursement | Solde |
|---|--:|--:|--:|--:|
| Cession | 50 336 | 4 086 100 000 000 wei | 4 226 500 000 000 wei | +0,14 µETH |
| Déclaration de vol, avec déploiement du compte et des gardiens | 74 463 | 14 887 864 024 000 wei | 15 184 399 440 000 wei | +0,30 µETH |

- Dépense nette de l'adresse de relais pour tout le scénario : **0,0000381 ETH**, presque
  toute pour la récupération, non remboursée. Le budget journalier de Sepolia (0,0005 ETH)
  en permet une douzaine par jour ; le solde cible, une cinquantaine.
- Dépense du paymaster : 0,0000194 ETH, comme en 0021.

**Défaut trouvé et corrigé** : le premier passage a échoué à la cession. L'opération était
incluse et payée, mais le reçu `eth_getUserOperationReceipt` contenait un `bigint` (le
`blockTimestamp` des journaux de viem), que la sérialisation JSON refusait après l'envoi des
en-têtes. Le reçu est désormais construit champ par champ, la sérialisation précède les
en-têtes, et un test le couvre. Ce passage a émis le jeton n° 16 ; le nettoyage a révoqué
le revendeur jetable et son jeton d'API.

## Conséquences

- Le modèle C4 passe la passerelle à « **Construit** » et ajoute le **coffre de la clé de
  relais** (validé par Structurizr v2026.10.26, vues régénérées).
- Le scénario de bout en bout ne relaie plus rien par l'adresse de testnet, sauf les
  transactions de la Safe et l'approvisionnement du revendeur jetable.
- 0008 reste « Proposé » ; la passerelle confirme TypeScript et viem pour les services.

**Prix accepté**
- Un service de plus à exploiter et à faire entrer dans le test d'intrusion des services
  (jalon 2 → 3).
- Une adresse à alimenter, et une dépense non remboursée, bornée par le budget journalier.
- Une dépendance à la passerelle pour les applications, compensée par l'API standard : un
  autre bundler ou relais la remplace.
- Un état des quotas centralisé, qui ne contient que des adresses déjà publiques.

**Compensations** (art. 7 règle 4)
- Aucun pouvoir : ni rôle, ni sponsoring, ni clé de déchiffrement. Une passerelle
  compromise peut refuser de servir ou dépenser le solde de l'adresse de relais ; elle ne
  peut ni émettre, ni transférer, ni modifier un jeton, ni lire une attestation.
- Sans elle : tout bundler ERC-4337, tout relais (les appels de récupération sont sans
  permission), tout service d'épinglage.

## Sujets reportés

- `eth_estimateUserOperationGas` (avec des surcharges d'état) : utile aux applications ; à
  voir avec l'application revendeur.
- **Plafond `preVerificationGas` du service de sponsoring (150 000)** : à revoir pour
  Arbitrum One, où la composante L1 d'une opération de 3 Ko peut l'atteindre.
- Second fournisseur d'épinglage : compte, sur accord de l'utilisateur ; port de pair du
  nœud Kubo à ouvrir pour qu'il récupère les blocs.
- Bundler public et ERC-7562 (déjà reporté).

## Sources

- ERC-4337 et ERC-7769 (API JSON-RPC des bundlers) ; point d'entrée v0.7
  (`handleOps`, `FailedOp`, `UserOperationEvent`).
- Arbitrum Nitro : `NodeInterface.gasEstimateL1Component` (`0x…00C8`).
- IPFS Pinning Service API (`POST /pins`) ; Kubo 0.43.1, `block/get` avec `offline`.
- Décisions 0004, 0006, 0007, 0015, 0019, 0021 à 0023.
