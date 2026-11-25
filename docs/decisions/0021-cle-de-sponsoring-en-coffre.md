# 0021 — Clé de sponsoring du paymaster dans un coffre non exportable

- **Statut** : **Accepté** le 2026-11-25
- **Date** : 2026-11-25
- **Constitution** : art. 7 règles 3, 4 et 6 ; pile technologique, règles de choix ;
  aucun amendement
- **Met en œuvre** : [0004](0004-frais-sponsorises.md), [0007](0007-portefeuille-safe-pimlico.md)
  (service de sponsoring) et la condition 4 du premier déploiement sur Arbitrum One
  ([0005](0005-contrat-du-registre.md#conditions-du-premier-déploiement-sur-arbitrum-one))
- **Surveillance (§ 5) et réapprovisionnement (§ 4)** : mis en œuvre par
  [0022](0022-veilleur-et-alertes.md)

## Contexte

Le paymaster ([PaymasterRegistre](../../contracts/src/PaymasterRegistre.sol)) ne paie une
opération que si le **service de sponsoring** de l'éditeur l'a signée (invariant P2 du
[dossier pour l'auditeur](../audit/registre/dossier-auditeur.md)). Sa clé, `SIGNATAIRE`, est
**immuable** (0005) : sa rotation passe par un nouveau paymaster, puis par le retrait du
dépôt de l'ancien par la Safe.

Jusqu'ici, sur Arbitrum Sepolia, cette clé était le keystore `phonetok-sepolia`, qui relaie
aussi les transactions et sert de bundler. Le condensat était signé par `cast`, sans
service, sans quotas et sans plafonds. La condition 4 de 0005 exige une clé **non
exportable** (KMS ou HSM), distincte des signataires de la Safe et de l'adresse de
déploiement, avant tout déploiement sur Arbitrum One.

Il fallait donc :
- choisir un coffre capable de signer en **secp256k1**, la courbe d'Ethereum. C'est elle
  que vérifie `ECDSA.tryRecover` d'OpenZeppelin ;
- écrire le service et ses règles contre l'abus, prévues par 0004 et laissées ouvertes par
  0007 : quotas par compte, par jeton et par revendeur ;
- fixer le montant du dépôt, la surveillance, la rotation et la conduite à tenir en cas de
  compromission ;
- le démontrer, puis répéter la rotation sur Arbitrum Sepolia.

**Contrainte du périmètre audité** (0019) : le paymaster fait partie de
`registre-audit-rc1`. Rien n'y change : la clé reste une adresse immuable, et la signature
du coffre est une signature ECDSA ordinaire. Le service, les scripts de testnet et l'outil
de la Safe sont hors périmètre.

### Constats (2026-11-25)

| Coffre | secp256k1 | Interface | Source |
|---|---|---|---|
| **AWS KMS** | oui, `ECC_SECG_P256K1`, `Sign` avec `MessageType` = `DIGEST` | API native ; pas de PKCS#11 | [spécifications de clés](https://docs.aws.amazon.com/kms/latest/developerguide/symm-asymm-choose-key-spec.html), [Sign](https://docs.aws.amazon.com/kms/latest/APIReference/API_Sign.html) |
| **Google Cloud KMS** | oui, `EC_SIGN_SECP256K1_SHA256`, **niveau HSM seulement** ; `s` déjà bas | API native ; la bibliothèque PKCS#11 (`kmsp11` v1.9) se limite à P-256 et P-384 | [algorithmes](https://docs.cloud.google.com/kms/docs/algorithms), [kmsp11](https://github.com/GoogleCloudPlatform/kms-integrations/blob/master/kmsp11/docs/user_guide.md) |
| **Azure Key Vault** (Premium) et Managed HSM | oui, `P-256K`, algorithme `ES256K` | API native | [types de clés](https://learn.microsoft.com/en-us/azure/key-vault/managed-hsm/about-keys-details) |
| **YubiHSM 2** (HSM matériel) | oui | PKCS#11 | [fiche technique](https://docs.yubico.com/hardware/yubihsm-2/datasheet/_static/YubiHSM_2_Technical_Data_Sheet.pdf) |
| **AWS CloudHSM** | oui | PKCS#11 | ordre de grandeur non revérifié : environ 1 100 $ par mois et par HSM |
| **SoftHSM2** 2.6 (phase 1) | oui, démontré ici | PKCS#11 | tests du service |

Ce qu'il faut en retenir :
- **aucun KMS cloud ne propose secp256k1 par PKCS#11**. L'interface PKCS#11 du pepper
  ([0013](0013-service-de-consultation.md)) ne suffit donc pas à elle seule. Le service a
  deux pilotes derrière une même interface : PKCS#11, et l'API native du KMS ;
- un coffre rend `r` et `s`, jamais `v`, et **ne normalise pas forcément `s`**. SoftHSM2
  et l'émulateur KMS rendent des `s` hauts environ une fois sur deux. AWS KMS ne promet pas
  un `s` bas ; Google Cloud KMS, si. OpenZeppelin refuse un `s` haut :
  `test_SignatureEnSHautRefusee` le montre. Le service ramène donc `s` dans la moitié basse
  et calcule `v` en récupérant l'adresse ;
- la perte de cette clé est **sans effet sur les utilisateurs** : un nouveau paymaster la
  remplace, et le mode de repli joue entre-temps. Le pepper est dans le cas inverse
  ([0013](0013-service-de-consultation.md#conséquences)) : le perdre, c'est perdre la
  recherche. Pour cette clé-ci, dépendre du fournisseur coûte peu.

## Options

**Coffre de production**
1. **KMS cloud de l'hébergeur retenu en [0016](0016-donnees-personnelles-du-pilote.md)**,
   AWS KMS par défaut (retenue). Coffre géré adossé à des HSM, clé générée dans le KMS.
   Environ 1 $ par mois pour la clé et 0,15 $ pour 10 000 signatures, selon l'exemple de la
   page des tarifs, à revérifier à l'ouverture du compte. Le service tourne chez
   le même hébergeur.
2. **HSM matériel PKCS#11** (YubiHSM 2), en deux exemplaires chez l'éditeur, sur un hôte
   de signature dédié. Aucun fournisseur cloud, mais du matériel à exploiter sur site, et
   un hôte hors du cloud prévu en 0016.
3. **HSM cloud dédié** (AWS CloudHSM) : même interface PKCS#11 que le pepper, environ
   1 100 $ par mois, disproportionné pour le pilote.
4. **SoftHSM2 en production** : écartée. La clé est chiffrée sur le disque de l'hôte :
   l'attribut « non extractible » est une promesse logicielle, pas une barrière matérielle.

**Quotas**
1. **Quotas gradués** (retenue) : par compte, par jeton, par revendeur, et un budget global.
2. **Quotas stricts** : moins de risque, mais plus de refus légitimes.
3. **Budget global seul** : un seul compte pourrait consommer le budget du jour.

**Dépôt**
1. **Quatre semaines de consommation, réapprovisionnement à une semaine** (retenue).
2. Deux semaines, seuil à trois jours : la Safe signe deux fois plus souvent.
3. Trois mois : exposition triple, au-delà des « quelques semaines » de 0005.

**Ancien paymaster de Sepolia**
1. **Vider et consigner** (retenue).
2. Le garder en parallèle pendant une transition.
3. Retrait partiel, pour rejouer l'ancien chemin.

## Décision

Choix de l'utilisateur : toutes les recommandations, en une seule série de questions.

### 1. Coffre

- **Production : KMS cloud de l'hébergeur de [0016](0016-donnees-personnelles-du-pilote.md)**,
  AWS KMS par défaut :
  - clé `ECC_SECG_P256K1`, usage `SIGN_VERIFY`, **générée dans le KMS**
    (`Origin` = `AWS_KMS`, jamais importée), région de l'Union européenne ;
  - signature par `Sign`, `MessageType` = `DIGEST`, `SigningAlgorithm` = `ECDSA_SHA_256` ;
  - droit IAM du service limité à `kms:Sign`, `kms:GetPublicKey` et `kms:DescribeKey` sur
    cette seule clé ; personne n'a `kms:ScheduleKeyDeletion` hors de la direction ;
  - un autre KMS (Azure `P-256K`, Google `EC_SIGN_SECP256K1_SHA256` en niveau HSM) ne
    demande qu'un autre pilote. L'interface du service et le paymaster ne changent pas.
- **Phase 1 : SoftHSM2 par PKCS#11**, dans le conteneur du service, avec un **jeton
  distinct** de celui du pepper (`phonetok-sponsoring`). La paire est générée dans le
  coffre (`CKM_EC_KEY_PAIR_GEN`). La clé privée est `CKA_SENSITIVE` et non
  `CKA_EXTRACTABLE`, et le coffre atteste `CKA_ALWAYS_SENSITIVE` et `CKA_NEVER_EXTRACTABLE`.
  Le pilote PKCS#11 vaut aussi pour un HSM matériel qui gère secp256k1.
- **Le service refuse de démarrer** dans trois cas :
  - la clé du coffre n'est pas le `SIGNATAIRE` du paymaster visé ;
  - la clé est exportable (PKCS#11) ;
  - la clé n'a pas été générée dans le KMS, ou n'est pas une clé secp256k1 de signature.
- **Séparation** : la clé de sponsoring n'est ni l'adresse de déploiement ni un signataire
  de la Safe (0005), ni l'adresse de relais et de bundler. `DeployerPaymaster` refuse les
  deux premiers cas, et l'outil de la Safe refuse qu'elle devienne signataire ou revendeur.
- **Dépendance au fournisseur acceptée** pour cette seule clé. Elle est remplaçable par
  construction (§ 6), et sans service le compte paie lui-même (art. 7 règle 3). Elle
  n'engage pas le choix du coffre du pepper, qui reste à faire avec 0013.

### 2. Service de sponsoring

[services/sponsoring/](../../services/sponsoring/README.md), en TypeScript (Node.js, viem,
pkcs11js), conteneur avec SoftHSM2 en phase 1. Il est hébergé avec les autres services de
0016.

```text
POST /v1/sponsoriser  {"operation": {…, "paymasterAndData": <en-tête du paymaster seul>}}
200 {"paymasterAndData", "validAfter", "validUntil", "signataire"}
400 mal formée · 403 compte bloqué · 422 non sponsorisable · 429 quota ou débit · 503 budget
```

Contrôles, dans cet ordre ; rien n'est signé sans les cinq premiers :
1. **forme** de l'opération ERC-4337 v0.7 ;
2. **règles** :
   - P1 hors chaîne : `executeUserOp` vers le registre, sans valeur ni appel délégué, et
     l'une des quatre fonctions sponsorisées ;
   - en-tête du paymaster attendu, gaz de `postOp` nul ;
   - compte déployé par la **fabrique Safe v1.4.1** seulement ;
3. **plafonds** :

   | Grandeur | Plafond |
   |---|---|
   | Validation du compte | 400 000 gaz, 1 000 000 avec déploiement |
   | Exécution | 300 000 gaz |
   | Pré-vérification | 150 000 gaz |
   | Validation du paymaster | 60 000 gaz |
   | `maxFeePerGas` | 4 fois le prix de base du dernier bloc |
   | Coût maximal réservé par opération | 0,0005 ETH |

4. **quotas** (§ 3) ;
5. **chaîne** :
   - le compte existe, ou l'opération le déploie ;
   - l'appel au registre, **simulé depuis le compte**, réussirait. On ne paie pas une
     opération vouée à l'échec (droits, statut, jeton cédé) ;
6. **signature par le coffre** du condensat EIP-712 de `PaymasterSigner`, calculé par le
   service sans faire confiance au nœud. Fenêtre `validUntil` de **10 minutes** ;
7. **journal** : une ligne JSON par décision, avec l'horodatage, la décision, le motif, le
   compte, la fonction, le jeton et le coût maximal. Le journal ne contient ni IMEI ni
   adresse IP : seulement des données déjà publiques sur la chaîne. Sa durée de conservation
   suit 0016.

Limitation de débit par client, comme la consultation : 10 demandes par minute, plafond
global de 600.

### 3. Quotas et réponse à l'abus

| Règle | Valeur au pilote |
|---|---|
| Compte détenteur | **5** opérations sponsorisées par 24 h, **20** par 30 jours |
| Transferts d'un même jeton | **3** par 30 jours, quel que soit le compte |
| Déclaration de vol ou de perte | **toujours sponsorisée**, hors budget global épuisé ou compte bloqué ; le retour à « actif » compte dans le quota |
| Revendeur (émissions par compte ERC-4337) | **100** par 24 h, ajustable par revendeur |
| Budget global | coût maximal signé ≤ **25 % du dépôt cible par 24 h** |

**Réponse à l'abus**, graduée :
1. **Refus** au-delà d'un quota : 429 avec délai d'attente. Le compte peut toujours payer
   lui-même (mode de repli, 0004).
2. **Blocage automatique d'un compte pour 30 jours** après 3 refus pour quota en 24 h,
   levé à la main (`administrer.ts debloquer`) après examen.
3. **Revendeur** : un dépassement déclenche une alerte, pas de blocage automatique. Sur
   décision de l'éditeur :
   - le sponsoring est suspendu (`administrer.ts bloquer`) ;
   - son jeton d'API est coupé dans l'heure (0014, 0020) ;
   - en cas de fraude, la Safe le révoque.
4. **Budget global atteint** : le service cesse de signer jusqu'à la fenêtre suivante
   (503), et une alerte est émise. C'est le signe d'un abus réparti ou d'un défaut du
   service, à examiner avant de relever le budget.
5. **Soupçon sur la clé** : rotation (§ 6).

### 4. Dépôt et réapprovisionnement

- **Dépôt cible : quatre semaines de consommation mesurée.** Au départ du pilote :
  **0,02 ETH au plus**, soit environ 35 $ au cours retenu en 0007 (1 744 $). Il sera ajusté
  sur la consommation réelle relevée par la surveillance.
- **Alerte à 50 %** du dépôt cible. **Réapprovisionnement à 25 %**, soit une semaine de
  consommation :
  - par la Safe, avec deux signatures, pour atteindre le dépôt cible ;
  - `deposer()` est ouvert à tous, mais les fonds de l'éditeur passent par la Safe.
- **Perte maximale si la clé est compromise : le dépôt**, au plus. Le budget journalier
  (25 %) la ralentit encore tant que le service lui-même n'est pas compromis.
- Arbitrum Sepolia : dépôt de 0,003 ETH, budget journalier de 0,00075 ETH.

### 5. Surveillance

À relever au moins chaque heure, par l'indexeur ou une tâche planifiée (à mettre en place
avec les services, 0008) :
- solde du dépôt : alerte à 50 %, réapprovisionnement à 25 % ;
- **dépense réelle du paymaster** (`UserOperationEvent` où il paie), comparée aux
  signatures du journal. **Une opération payée sans ligne « signee » au journal** signifie
  que la clé est utilisée hors du service : on la traite comme une compromission (§ 7) ;
- refus, blocages et alertes du journal, et budget journalier consommé ;
- disponibilité du service. S'il est indisponible, les utilisateurs passent au mode de
  repli.

### 6. Rotation

La clé est immuable dans le paymaster. Une rotation est donc **un nouveau paymaster** :
1. générer une nouvelle clé dans le coffre :
   - PKCS#11 : libellé `sponsoring-v2` ;
   - KMS : une nouvelle clé, jamais un nouveau matériel sous la même clé ;
2. déployer le paymaster avec cette clé, propriété de la Safe, et un dépôt
   (`DeployerPaymaster`, puis le script de production quand il existera) ;
3. publier son code (Sourcify, Arbiscan) et consigner l'ancien sous `paymasterPrecedent` ;
4. faire pointer le service et les applications vers le nouveau paymaster. Le service
   refuse de démarrer si sa clé n'est pas celle du paymaster ;
5. **retirer tout le dépôt de l'ancien** par la Safe :
   `operation_safe.py preparer retirer-fonds <vers> tout <ancien paymaster>`. L'outil
   accepte le paymaster en service et le précédent, et refuse toute autre cible ;
6. désactiver l'ancienne clé : `ScheduleKeyDeletion` après le délai minimal, ou
   destruction de l'objet PKCS#11. L'ancien paymaster sans dépôt est inerte.

**Rotation planifiée chaque année**, et à chaque changement de fournisseur de coffre.
Coût : environ 2 millions de gaz pour le déploiement, et une transaction de la Safe.

### 7. Compromission ou perte de la clé

| Cas | Réponse |
|---|---|
| **Compromission soupçonnée** : opération payée hors journal, accès anormal au coffre | **Dans l'heure** : arrêt du service, puis retrait de tout le dépôt par la Safe, en procédure d'urgence (0020 : deux signatures en 24 h, en pratique au plus vite). Le paymaster vidé ne paie plus rien. Ensuite, rotation (§ 6) et examen des journaux du coffre (CloudTrail, journaux du HSM) |
| **Perte** : clé supprimée, fournisseur défaillant | Rotation chez le même fournisseur ou chez un autre ; retrait du dépôt de l'ancien paymaster, toujours possible par la Safe. Entre-temps, mode de repli |
| **Service compromis sans la clé** | Le budget journalier et les plafonds bornent la dépense. Arrêt du service, examen, redéploiement ; pas de rotation si la clé n'est pas en cause |

Dans tous les cas, **les jetons, transferts et preuves ne sont pas touchés** (art. 7
règle 3). La perte se limite au dépôt, c'est-à-dire aux fonds de l'éditeur.

## Démonstration et répétition sur Arbitrum Sepolia (2026-11-25)

Session [2026-11-25-cle-de-sponsoring](../sessions/2026-11-25-cle-de-sponsoring.md).
Données fictives seulement ; keystores de test pour les signataires de la Safe.

**Coffre et signature**
- **SoftHSM2 gère secp256k1** : paire générée dans le coffre, clé privée
  `CKA_ALWAYS_SENSITIVE` et `CKA_NEVER_EXTRACTABLE`, lecture de `CKA_VALUE` refusée
  (`CKR_ATTRIBUTE_SENSITIVE`).
- Sur 50 signatures, certaines sont rendues avec un `s` haut. Toutes sont ramenées en `s`
  bas, et toutes sont attribuées à l'adresse du coffre.
- **33 tests** du service, dont 6 sur un vrai SoftHSM2 dans le conteneur :
  - règles, avec P1 hors chaîne et les plafonds ;
  - quotas, exemption de la déclaration de vol, blocage et état persisté ;
  - décision complète ;
  - signature SigV4, contre un vecteur calculé indépendamment par botocore 1.44.11.
- **Pilote AWS KMS contre l'émulateur moto** (5.2, sans compte AWS) :
  - clé `ECC_SECG_P256K1` acceptée, clé P-256 refusée ;
  - 20 signatures DER mises au format Ethereum, dont des `s` hauts corrigés.

  **Écart constaté** : moto n'implémente pas `MessageType` = `DIGEST` et hache de nouveau
  le condensat. Le test en tient compte ; le comportement réel se vérifiera sur AWS KMS.
- **Suite Foundry : 140 tests** (136 + 4), copies d'Arbitrum Sepolia et d'Arbitrum One
  comprises. `SponsoringCoffre.t.sol` installe `PaymasterRegistre` à l'adresse de Sepolia
  avec la clé du coffre, puis vérifie quatre points :
  - le condensat du service est celui du contrat ;
  - la signature du coffre est **acceptée** ;
  - une opération modifiée après signature est refusée ;
  - la même signature sous sa forme à `s` haut est refusée.

  Vecteur : [sponsoring-coffre-421614.json](../../contracts/deployments/sponsoring-coffre-421614.json).
  Le même vecteur, soumis par `eth_call` au paymaster réel, est accepté.

**Rotation**
1. Clé `sponsoring-v1` générée dans le jeton SoftHSM2 `phonetok-sponsoring` (volume
   Docker, hors dépôt). Son adresse : `0x4c2cEe6F89DcEb3177B0e464a3b3916aC2566b65`.
2. `DeployerPaymaster`, avec `SIGNATAIRE_SPONSOR` :
   - en simulation, refus de la clé quand elle est l'adresse de déploiement ou un
     signataire de la Safe ;
   - puis déploiement de
     [`0x2de2…DcC2`](https://sepolia.arbiscan.io/address/0x2de295354D80E7045b5BCbbc96D4622Aff8DDcC2#code),
     propriété de la Safe dès sa création, avec un dépôt de 0,003 ETH (1 491 918 gaz) ;
   - code de `rc1` inchangé (SHA-256 `fe12bc31…`) : Sourcify `exact_match`, et vérifié sur
     Arbiscan.
3. Le service refuse de démarrer sur l'ancien paymaster, dont la clé n'est pas celle du
   coffre. Il démarre sur le nouveau.
4. **Scénario de bout en bout réussi, 86 contrôles** (jeton n° 14). Le sponsoring passe par
   le service, et deux opérations ERC-4337 sont signées par le coffre et payées par le
   nouveau paymaster :

   | Opération | Gaz | Coût maximal réservé | Coût réel |
   |---|--:|--:|--:|
   | Cession | 203 529 | 0,0000294 ETH | 0,0000044 ETH |
   | Déclaration de vol, avec déploiement du compte et inscription des gardiens | 742 375 | 0,0000631 ETH | 0,0000149 ETH |

   Le coût réel est celui de 0014 : la signature du coffre ne change rien sur la chaîne.
   Le service a aussi refusé trois demandes, sans rien signer :
   - un appel au module de récupération ;
   - la cession d'un jeton déjà cédé (simulation sur la chaîne) ;
   - un prix du gaz cent fois le prix de base.

   Le journal du service compte 2 lignes « signee » et 3 « refusee ». La dépense du
   paymaster est de 0,0000193 ETH : les deux opérations signées, rien d'autre.
5. **Retrait de tout le dépôt de l'ancien paymaster** par la Safe : 0,00276 ETH, nonce 15,
   signatures EIP-712 de S1 et S2, transaction
   [`0xb031…e62a`](https://sepolia.arbiscan.io/tx/0xb031d06fee9fa7e9cb980ec5c1929cfd11bb310d269d5af15fbdfe4303dde62a)
   (83 640 gaz).
   - `operation_safe.py` reconnaît la cible `paymasterPrecedent` et refuse une autre
     adresse ;
   - l'ancien paymaster a un dépôt nul : il est inerte ;
   - [fichier d'opération](../../contracts/deployments/operations-421614/README.md).

**Ancienne clé** : le keystore `phonetok-sepolia` reste l'adresse de relais et de bundler
du testnet. Il n'a plus aucun pouvoir de sponsoring utile, puisque son paymaster est vide.

## Conséquences

**Condition 4 de 0005** : *choix fait, démontré et répété sur Arbitrum Sepolia*. Reste,
sur accord de l'utilisateur, la **création de la clé dans AWS KMS** :
- compte cloud de l'éditeur et région, avec l'hébergement de 0016 ;
- droits IAM du § 1 ;
- vérification sur le vrai KMS de la signature `DIGEST`, que l'émulateur ne reproduit pas ;
- puis le déploiement du paymaster d'Arbitrum One avec cette clé, au moment du premier
  déploiement.

**Prix accepté**
- Une dépendance à un fournisseur cloud pour la clé de sponsoring, compensée par la
  rotation et le mode de repli.
- Un service de plus à exploiter, à surveiller et à auditer dans le test d'intrusion des
  services (jalon 2 → 3).
- Des refus légitimes possibles : un compte très actif peut dépasser 5 opérations par jour.
  Il paie alors lui-même, ce qui suppose de l'ETH, contraire à l'esprit de l'art. 7
  règle 6. Les quotas seront revus sur les mesures du pilote.
- Un état des quotas centralisé chez l'éditeur. Il contient des adresses de comptes,
  pseudonymes et déjà publiques sur la chaîne.

**Compensations** (art. 7 règle 4 : une seule fonction, limitée et compensée)
- Le service ne décide que du **paiement du gaz** : il ne peut ni bloquer un transfert ni
  modifier un jeton. Sans lui, le compte paie lui-même.
- La perte maximale est le dépôt, au plus quatre semaines de consommation.
- Le paymaster et ses règles sur la chaîne (P1 à P5) sont inchangés : aucune nouvelle
  version candidate n'est nécessaire.

## Sources

- AWS KMS : [spécifications de clés](https://docs.aws.amazon.com/kms/latest/developerguide/symm-asymm-choose-key-spec.html),
  [API Sign](https://docs.aws.amazon.com/kms/latest/APIReference/API_Sign.html),
  [tarifs](https://aws.amazon.com/kms/pricing/) (consultés le 2026-11-25).
- Google Cloud KMS : [algorithmes](https://docs.cloud.google.com/kms/docs/algorithms) ;
  bibliothèque PKCS#11 [kmsp11](https://github.com/GoogleCloudPlatform/kms-integrations/blob/master/kmsp11/docs/user_guide.md)
  (v1.9, P-256 et P-384 seulement).
- Azure : [types de clés de Managed HSM](https://learn.microsoft.com/en-us/azure/key-vault/managed-hsm/about-keys-details).
- Yubico : [fiche technique du YubiHSM 2](https://docs.yubico.com/hardware/yubihsm-2/datasheet/_static/YubiHSM_2_Technical_Data_Sheet.pdf).
- OpenZeppelin Contracts 5.7 : `PaymasterSigner`, `ECDSA` (refus des `s` hauts).
- moto 5.2 : `MessageType` = `DIGEST` non implémenté (`moto/kms/models.py`).
