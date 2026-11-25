# 2026-11-25 — Clé de sponsoring du paymaster en coffre (condition 4 de 0005)

## Bilan

**Fait** (commits du 2026-11-25) :
- `décision 0021 : clé de sponsoring en coffre, service de sponsoring, rotation répétée sur Sepolia` ;
- `session : clé de sponsoring en coffre, bilan et passation`.

**Constats au départ**
- **Aucun KMS cloud ne signe en secp256k1 par PKCS#11.** AWS KMS (`ECC_SECG_P256K1`),
  Google Cloud KMS (niveau HSM seulement) et Azure Key Vault (`P-256K`) le font par leur
  API native. La bibliothèque PKCS#11 de Google se limite à P-256 et P-384, et AWS KMS n'en
  a pas. L'interface PKCS#11 du pepper (0013) ne suffit donc pas pour la production.
- Un coffre rend `r` et `s`, sans `v`, et SoftHSM2 rend des `s` hauts environ une fois sur
  deux. **OpenZeppelin refuse un `s` haut** : le service doit normaliser `s` et calculer `v`.
- **moto** (émulateur AWS) n'implémente pas `MessageType: DIGEST`, et hache de nouveau le
  condensat.
- `ScenarioCompte.s.sol` (preuve de concept du 2026-11-18) signait le sponsoring par
  keystore. Il ne fonctionne plus avec le paymaster en service.

**Choix de l'utilisateur** (toutes les recommandations, une seule série de questions)

| Point | Choix |
|---|---|
| Coffre | **KMS cloud** de l'hébergeur de 0016, AWS KMS par défaut ; dépendance acceptée, la clé étant remplaçable par rotation |
| Quotas | **gradués** : 5 opérations par compte par 24 h et 20 par 30 jours ; 3 transferts par jeton par 30 jours ; vol et perte toujours sponsorisés ; 100 émissions par revendeur par 24 h ; budget global de 25 % du dépôt par 24 h ; blocage de 30 jours après 3 refus en 24 h |
| Dépôt | **4 semaines** de consommation, 0,02 ETH au plus au départ ; alerte à 50 %, réapprovisionnement par la Safe à 25 % |
| Ancien paymaster de Sepolia | **vidé par la Safe et consigné** comme remplacé |

**Service de sponsoring** ([services/sponsoring/](../../services/sponsoring/README.md),
TypeScript, conteneur SoftHSM2)
- `POST /v1/sponsoriser`. Contrôles, dans l'ordre :
  1. forme de l'opération ;
  2. P1 hors chaîne et fabrique Safe v1.4.1 ;
  3. plafonds de gaz, `maxFeePerGas` ≤ 4 fois le prix de base, 0,0005 ETH par opération ;
  4. quotas ;
  5. existence du compte et simulation de l'appel au registre depuis le compte ;
  6. signature par le coffre, avec une fenêtre de 10 minutes ;
  7. journal.
- Deux pilotes de coffre :
  - **PKCS#11** : génération de la paire dans le coffre, `CKA_NEVER_EXTRACTABLE`
    contrôlé ;
  - **AWS KMS** : `DescribeKey`, `GetPublicKey`, `Sign` en `DIGEST`, requêtes SigV4 par
    `node:crypto`, sans SDK.
- **Refuse de démarrer** si la clé n'est pas le `SIGNATAIRE` du paymaster, ou si elle est
  exportable.
- État des quotas persisté et relu à chaque décision ; `administrer.ts` pour bloquer et
  débloquer.
- **33 tests**, dont 6 sur un vrai SoftHSM2 dans le conteneur. SigV4 contre un vecteur de
  botocore 1.44.11. Pilote KMS éprouvé contre moto : 3 tests.

**Répétition sur Arbitrum Sepolia** (détail dans
[0021](../decisions/0021-cle-de-sponsoring-en-coffre.md#démonstration-et-répétition-sur-arbitrum-sepolia-2026-11-25))
- Clé `sponsoring-v1` générée dans SoftHSM2 : `0x4c2c…6b65`.
- `DeployerPaymaster` refuse une clé égale à l'adresse de déploiement ou à un signataire de
  la Safe. Nouveau paymaster
  [`0x2de2…DcC2`](https://sepolia.arbiscan.io/address/0x2de295354D80E7045b5BCbbc96D4622Aff8DDcC2#code) :
  - propriété de la Safe dès sa création, dépôt de 0,003 ETH ;
  - code de `rc1` inchangé : Sourcify `exact_match`, et vérifié sur Arbiscan.
- Vecteur du coffre accepté par le paymaster réel (`eth_call`) et par
  `SponsoringCoffre.t.sol` ; sa forme à `s` haut est refusée. **Suite Foundry : 140 tests.**
- Le service refuse de démarrer sur l'ancien paymaster.
- **Scénario de bout en bout réussi, 86 contrôles** (jeton n° 14) :
  - cession et déclaration de vol, avec déploiement du compte, signées par le coffre ;
  - trois demandes refusées sans signature ;
  - le journal correspond exactement à la dépense du paymaster (0,0000193 ETH).
- **Dépôt de l'ancien paymaster** (0,00276 ETH) retiré par la Safe : nonce 15, S1 et S2 en
  EIP-712, `operation_safe.py retirer-fonds … tout <ancien>`. L'outil refuse toute autre
  cible.

**Documents**
- Décision [0021](../decisions/0021-cle-de-sponsoring-en-coffre.md) : **Accepté**. Elle
  couvre le coffre, le service, les quotas et la réponse à l'abus, le dépôt, la
  surveillance, la rotation et la compromission.
- Mis à jour :
  - index des décisions et tableau des conditions : condition 4 « choix fait, démontré et
    répété » ;
  - 0007 : renvoi vers 0021 ;
  - procédure du signataire : retrait de l'ancien paymaster, réapprovisionnement ;
  - dossier pour l'auditeur, § 6 et § 8 ;
  - README des contrats, des déploiements et du scénario ;
  - `deployments/421614.json` : `paymaster`, `paymasterPrecedent` et
    `paymasterSignatairePrecedent` ;
  - `deployments/operations-421614/` : premier fichier d'opération exécutée.

**Choix faits sans question, à corriger si besoin**
- La clé de sponsoring **n'entre pas dans la pile technologique** de la constitution :
  c'est un choix de mise en œuvre de 0007, sans amendement.
- Deux appels sont **exemptés de quota** mais restent soumis au budget global et au
  blocage : la déclaration de vol et celle de perte. Le retour à « actif » compte dans le
  quota.
- Gaz de `postOp` exigé nul, car le paymaster ne renvoie pas de contexte. Comptes
  déployés par la fabrique Safe v1.4.1 seulement.
- Revendeurs : **alerte, pas de blocage automatique** ; suspension à la main avec la coupure
  du jeton d'API.
- Le vecteur du coffre est rangé dans `deployments/`, que Foundry peut lire, plutôt que de
  modifier `foundry.toml`.
- `DeployerPaymaster` (hors périmètre audité) prend la Safe pour propriétaire par défaut.
- Rotation planifiée **chaque année**.
- Retrait de l'ancien dépôt vers l'adresse de testnet : il n'y a pas encore d'adresse de
  trésorerie.
- `node_modules` du service copié de la consultation (mêmes versions exactes), sans npm.

**Aucune démarche externe** : aucun compte cloud, aucun achat, rien poussé.

**Sujets apparus et reportés**
- **Condition 4, fin** (sur accord de l'utilisateur) :
  - compte AWS de l'éditeur et région (avec 0016) ;
  - clé `ECC_SECG_P256K1` et droits IAM ;
  - vérifier sur le vrai KMS la signature `DIGEST` et le `s` rendu ;
  - pilote d'identifiants par rôle d'instance, au lieu de clés d'accès.
- **Opération `alimenter-paymaster`** dans `operation_safe.py`, pour un `deposer()` avec
  valeur : à ajouter avant Arbitrum One.
- **Surveillance** (0021 § 5) :
  - rapprocher la dépense du paymaster du journal du service ;
  - suivre les seuils du dépôt.

  Elle rejoint les alertes de 0020 (`CallScheduled`, `Cancelled`, signataires) : sujet
  proposé pour la prochaine session.
- **Coffre du pepper en production** (0013) : AWS KMS n'a pas de PKCS#11. Il faudra
  choisir entre CloudHSM (PKCS#11, coûteux), l'API native `GenerateMac` (sortie de
  PKCS#11, ce qui touche la pile technologique), ou un autre fournisseur.
- `ScenarioCompte.s.sol` : à adapter au service, ou à garder comme preuve de concept
  historique.
- Bundler public et règles ERC-7562 (0007, reste à démontrer). Un paymaster vérifiant sans
  état n'exige pas de mise en jeu, mais la simulation d'un bundler tiers reste à faire.
- Restent des sessions précédentes :
  - fin de la condition 3 (désignation, portefeuilles, première cérémonie) ;
  - pousser `registre-audit-rc1` et les commits, sur accord ;
  - consultation des cabinets ;
  - avis du juriste sur 0016 et les droits sur le code ;
  - republier sur Sourcify les anciennes implémentations ;
  - intégration continue ;
  - `forge fmt` des scripts.

## Prompt de passation

```text
Sujet : surveillance et alertes de l'éditeur — un veilleur minimal qui lit la chaîne et
alerte sur ce que les décisions 0020 et 0021 demandent de surveiller : opérations du
timelock (CallScheduled, Cancelled, Executed) non annoncées sous 24 h, changements de
signataires de la Safe, dépense du paymaster rapprochée du journal du service de
sponsoring, solde du dépôt (alerte à 50 %, réapprovisionnement à 25 %) ; et l'opération
alimenter-paymaster dans operation_safe.py.

Contexte : 0005 accepté. Conditions du premier déploiement sur Arbitrum One :
1. formalités : 0016 chez le juriste, puis ARTCI ;
2. audit externe : préparé (0019), registre-audit-rc1 ; consultation sur accord ;
3. signataires : procédure écrite et répétée (0020) ; restent désignation, portefeuilles,
   première cérémonie, sur accord ;
4. clé de sponsoring : choix fait, démontré et répété (0021) ; reste la clé AWS KMS, sur
   accord ;
5. licence : remplie (0018).
Sur Arbitrum Sepolia : paymaster 0x2de2…DcC2 (clé dans le coffre SoftHSM2 du service
services/sponsoring), ancien paymaster 0xFFE0…6085 vidé. Scénario de bout en bout : 86
contrôles (jeton n° 14). Suite Foundry : 140 tests. Le journal du service de sponsoring
(volume Docker) a une ligne JSON par décision : c'est la référence du rapprochement.
Voir docs/sessions/2026-11-25-cle-de-sponsoring.md.

À lire d'abord :
- CLAUDE.md et constitutions/ ;
- docs/decisions/0021-cle-de-sponsoring-en-coffre.md (§ 4 dépôt, § 5 surveillance, § 7
  compromission) ;
- docs/decisions/0020-signature-safe-editeur.md (§ 6 annonce sous 24 h, § 7 urgence) et
  docs/annonces/ ;
- docs/decisions/0008-services-et-applications.md (indexeur, pile proposée) ;
- contracts/script/operation_safe.py (examiner, retirer-fonds), services/sponsoring/.

Contraintes :
- art. 7 règles 3 et 4 : la surveillance ne doit donner aucun pouvoir sur les jetons ;
- pile technologique, règles de choix ; 0008 reste « Proposé » ;
- ne pas modifier le périmètre audité sans nouvelle version candidate (0019) ;
- données fictives seulement (art. 7 règle 7) ; aucune démarche externe (service
  d'alerte, compte cloud) ni poussée sans accord de l'utilisateur.

Objectif et livrables :
- dossier de décision : ce qui est surveillé, seuils, canal d'alerte, qui reçoit, quoi
  faire de chaque alerte (lien avec les fiches réflexes de la procédure du signataire) ;
- veilleur démontré sur Arbitrum Sepolia : détection d'une opération du timelock et de son
  annonce (ou de son absence), d'un changement de signataire, d'une dépense du paymaster
  sans ligne « signee » au journal (simulée), d'un dépôt sous le seuil ;
- operation_safe.py : préparer et vérifier alimenter-paymaster, répété sur Sepolia ;
- index des décisions à jour.

Points à trancher pendant la session :
- indexeur complet (0008) ou veilleur minimal sans base ;
- canal d'alerte (courriel, messagerie, page publique) et destinataires ;
- fréquence de lecture et conservation des alertes ;
- annonce publique automatique ou seulement contrôlée.

Hors sujet : clé AWS KMS et pepper de production, signataires (condition 3), audit,
formalités ARTCI, applications.

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
