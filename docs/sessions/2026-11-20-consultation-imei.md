# 2026-11-20 — Consultation de statut par IMEI, pepper dans un coffre PKCS#11 (phase 1)

Session ouverte dans la même conversation que la précédente, à la demande de l'utilisateur
(rappel reçu par e-mail à 8 h).

## Bilan

**Fait** (commits `83179aa`, `3fd51a3`, `77e7cbb`)
- **Service** [services/consultation/](../../services/consultation/README.md), API TypeScript
  (Node 22, viem), exécutée sans compilation :
  - IMEI normalisé (espaces, tirets, points retirés), 15 chiffres, Luhn ; phase 1 : IMEI de
    test (`00`) seulement ;
  - **HMAC dans SoftHSM2 par PKCS#11** : clé `pepper-imei-v1` sensible et non extractible ;
    le service refuse de démarrer si elle est lisible ;
  - lecture `jetonParHmac` puis statut sur Arbitrum Sepolia ; refus d'un autre réseau ;
  - réponse : **statut seul**, plus `concordant` si le demandeur fournit l'identifiant d'un
    jeton ; l'identifiant n'est jamais renvoyé ;
  - limitation de débit (10 par minute par client, 600 au total), journal d'audit sans IMEI,
    sans IP, sans identifiant ;
  - image Docker, jeton SoftHSM2 et PIN aléatoires dans un volume, hors dépôt.
- **Vecteur partagé** `HMAC(pepper de test, 002611200000018)` = `0xaa4e693d…c39c8b1` :
  OpenSSL, SoftHSM2 et `ImeiFictif.hmacTest` (Solidity) concordent.
- **Tests** : 14 tests du service (dont 4 sur le vrai SoftHSM2 : même HMAC, pepper
  illisible, génération dans le coffre), 1 test Solidity.
- **Sepolia** ([JeuConsultation.s.sol](../../contracts/script/JeuConsultation.s.sol)) :
  jetons n° 5 actif, 6 volé, 7 perdu d'IMEI fictifs connus
  ([consultation-421614.json](../../contracts/deployments/consultation-421614.json)).
  Service réel : quatre statuts corrects, concordance vraie et fausse, saisie avec
  espaces acceptée, 400, 422, 429 au-delà de la limite. ≈ 0,0002 ETH de test.
- `.gitattributes` : fins de ligne LF pour les `.sh` et le Dockerfile (autocrlf sous
  Windows).

**Décisions**
- [0013](../decisions/0013-service-de-consultation.md) **acceptée** sur décision de
  l'utilisateur : coffre PKCS#11 (SoftHSM2 en phase 1), API TypeScript, réponse « statut +
  concordance », limitation de débit, journal sans IMEI.
- [Pile technologique](../../constitutions/piletechnologique.md) amendée (commit
  `constitution:`) ; [0001](../decisions/0001-index-imei-hmac.md) renvoie vers 0013.
- **Rotation du pepper** : laissée en question ouverte, sur décision de l'utilisateur
  (libellé de clé versionné déjà en place).

**Sujets apparus et reportés**
- **HMAC pour l'émission** : l'application revendeur doit obtenir le HMAC d'un IMEI ; ce
  point d'accès doit être réservé aux revendeurs authentifiés (rôle `REVENDEUR`), sinon il
  deviendrait un oracle d'énumération.
- **Coffre de production** (fournisseur, hébergement CEDEAO ou autorisation ARTCI) et
  **sauvegarde du pepper** sous enveloppe : sa perte rendrait la recherche impossible pour
  tous les jetons existants.
- Authentification légère des demandeurs, conservation du journal d'audit (ARTCI), cache
  PostgreSQL de 0008 si la latence (≈ 0,5 s par consultation) gêne, conteneur exécuté en
  `root`.
- Restent des sessions précédentes : vérification ERC-6492 par viem, condensat SD-JWT,
  vraie passkey, rapprochement IMEI affiché / jeton, récupération par gardiens, bundler
  public, service de sponsoring, pistes d'économie de gaz, émission par un revendeur à
  compte intelligent, `deployments/<chainId>.json` écrit avant confirmation, indexeur,
  préfixe `00` (GSMA), licence du code, clé du détenteur compromise.

**Jalon 1 → 2** : toutes les briques sont démontrées séparément (émission, compte passkey
et paymaster, preuve de possession, cession, vol, consultation). Manque **un scénario
unique de bout en bout** qui les enchaîne. Restent aussi, hors technique, l'acceptation
de 0005 avant Arbitrum One et les formalités légales.

## Prompt de passation

```text
Sujet : scénario de bout en bout du jalon 1 → 2 sur Arbitrum Sepolia — émission
(HMAC obtenu du service par un revendeur authentifié), preuve de possession, consultation
avec concordance, cession, déclaration de vol, consultation, en un seul déroulé
reproductible (phase 1).

Contexte : registre, paymaster, comptes Safe protégés par passkey (0007), preuve de
possession (0012) et service de consultation par IMEI avec pepper dans SoftHSM2 (0013)
sont démontrés séparément sur Arbitrum Sepolia. Voir
docs/sessions/2026-11-20-consultation-imei.md. Le jalon 1 → 2 exige un scénario de bout en
bout qui passe sur le testnet.

À lire d'abord :
- CLAUDE.md et constitutions/ (mission art. 5 CU1-CU3, roadmap jalon 1 → 2) ;
- docs/decisions/0013, 0012, 0007, 0001, 0005 ;
- services/consultation/README.md, contracts/README.md,
  contracts/script/ScenarioCompte.s.sol, PreuvePossession.s.sol, verifier_preuve.sh.

Contraintes :
- art. 7 règle 7 : IMEI fictifs (préfixe 00) ; règle 3 : preuves vérifiables sans
  l'éditeur ; art. 6 : divulgation minimale ;
- aucun déploiement sur Arbitrum One ; aucune clé ni PIN dans le dépôt ; Foundry dans
  ~/.foundry/bin, keystore « phonetok-sepolia », toujours --sender ; limites de gaz
  d'après cast estimate (0007) ;
- service de consultation : docker compose dans services/consultation (volume du coffre
  déjà initialisé avec le pepper de test).

Objectif et livrables :
- point d'accès HMAC réservé aux revendeurs (preuve par signature d'une adresse ayant le
  rôle REVENDEUR, ou autre mécanisme à trancher), sans ouvrir d'oracle d'énumération ;
- déroulé unique : revendeur obtient le HMAC → émet vers un compte Safe pas encore
  déployé → acquéreur consulte (actif, concordance) → vendeur prouve sa possession
  (ERC-6492 ou compte déployé) → cession sponsorisée → nouveau détenteur déclare le vol
  → consultation « volé » ; chaque étape vérifiée ;
- coût total mesuré (mesurer_couts.py) ; décision ou complément consigné.

Points à trancher pendant la session :
- authentification du revendeur auprès du service (signature EIP-191/EIP-712 vérifiée
  contre hasRole, jeton d'API, mTLS) ;
- orchestration : un script Foundry qui appelle le service (ffi) ou un script TypeScript
  (viem) qui pilote tout ;
- vérification ERC-6492 sans déploiement (viem verifyHash) dans le déroulé ou non.

Hors sujet : applications mobiles et web, coffre de production, rotation du pepper,
SD-JWT et IPFS, récupération par gardiens, bundler public, service de sponsoring,
indexeur, timelock et multisignature.

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
