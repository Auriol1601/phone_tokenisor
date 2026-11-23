# 0013 — Service de consultation par IMEI : coffre PKCS#11, réponse minimale

- **Statut** : Accepté (2026-11-20), après la preuve de concept sur Arbitrum Sepolia
- **Date** : 2026-11-20
- **Constitution** : [pile technologique](../../constitutions/piletechnologique.md) (met en
  œuvre [0001](0001-index-imei-hmac.md) ; art. 6 et art. 7 règles 1, 4 et 7)

## Contexte

[0001](0001-index-imei-hmac.md) fixe l'index `HMAC-SHA-256(pepper, IMEI)` et un pepper non
exportable, dans un KMS ou un HSM. Il restait à choisir l'interface du coffre, la forme du
service, le contenu exact de la réponse et les protections contre l'énumération, puis à
les démontrer sur le testnet (jalon 1 → 2).

## Décision

**Coffre : interface PKCS#11.**
- Le pepper est une clé secrète `CKK_GENERIC_SECRET` marquée `CKA_SENSITIVE` et non
  `CKA_EXTRACTABLE`, libellée `pepper-imei-v1` (version pour une rotation future). Le
  service demande `CKM_SHA256_HMAC` et ne voit jamais la clé. Il **refuse de démarrer** si
  la clé est absente ou lisible.
- En production, le pepper est **généré dans le coffre** (`C_GenerateKey`). En phase 1, le
  pepper de test public de `ImeiFictif.sol` y est importé, pour que le service et les
  scripts calculent les mêmes HMAC.
- Phase 1 : **SoftHSM2**, HSM logiciel, dans le conteneur du service. PKCS#11 est
  l'interface standard des HSM matériels et des HSM cloud : changer de coffre ne change que
  la bibliothèque chargée. Le fournisseur de production reste ouvert (voir plus bas).

**Service : API HTTP en TypeScript** (Node.js, viem ; pile proposée en
[0008](0008-services-et-applications.md)),
[services/consultation/](../../services/consultation/README.md).

```text
GET /v1/statut?imei=<15 chiffres>[&jeton=<identifiant>]
200 {"statut":"non_tokenise"|"actif"|"vole"|"perdu"[,"concordant":true|false]}
```

1. L'IMEI est normalisé : espaces, tirets et points sont retirés, puis il faut 15
   chiffres et un chiffre de Luhn valide. Sinon : 400.
2. Phase 1 : un IMEI qui ne commence pas par `00` (IMEI de test) est refusé (422,
   art. 7 règle 7).
3. Le HMAC est calculé dans le coffre, puis le service lit `jetonParHmac` et le statut sur
   la chaîne, sans cache. La chaîne reste la source de vérité.

**Réponse minimale** (art. 6) : le **statut seul**. L'identifiant du jeton n'est **jamais
renvoyé** : il mènerait, sur la chaîne, au compte du propriétaire et à tout son
historique, y compris ses autres téléphones. Or quiconque a eu la boîte du téléphone en
main connaît l'IMEI. Pour la cession (CU2), l'acquéreur peut fournir l'identifiant du jeton
que lui présente le vendeur ; le service répond alors seulement `concordant` (vrai ou faux).
Il confirme ce que le demandeur sait déjà, sans rien lui apprendre d'autre. La preuve de
possession ([0012](0012-preuve-de-possession.md)) porte ensuite sur cet identifiant.

**Contre l'énumération** :
- limitation de débit : seau à jetons par client (10 consultations par minute par défaut)
  et plafond global (600 par minute), réponse 429 avec `retry-after`. À 10 par minute,
  balayer les ~10⁶ IMEI d'un seul modèle prend environ 70 jours par client ;
- les clients dont le seau est plein sont oubliés : aucune trace durable des adresses IP.

**Journal d'audit** (une ligne JSON par consultation réussie) : horodatage, HMAC, statut,
présence et résultat d'un contrôle de concordance. **Ni IMEI, ni adresse IP, ni identifiant
de jeton.**

## Preuve de concept (Arbitrum Sepolia, 2026-11-20)

- **Vecteur partagé** : `HMAC(pepper de test, 002611200000018)` =
  `0xaa4e693d…c39c8b1`, identique par OpenSSL, par SoftHSM2 via PKCS#11 et par
  `ImeiFictif.hmacTest` en Solidity (trois implémentations indépendantes).
- **Tests** : 14 tests du service, dont 4 sur un vrai SoftHSM2 (même HMAC, valeur du pepper
  illisible `CKR_ATTRIBUTE_SENSITIVE`, refus d'un second pepper, génération dans le
  coffre) ; 1 test Solidity du vecteur.
- **Jeu de données** ([JeuConsultation.s.sol](../../contracts/script/JeuConsultation.s.sol),
  [consultation-421614.json](../../contracts/deployments/consultation-421614.json)) : jetons
  n° 5 (actif), 6 (volé) et 7 (perdu) d'IMEI fictifs connus, et un IMEI non tokénisé.
- **Service réel** (conteneur, SoftHSM2, nœud public d'Arbitrum Sepolia) : les quatre
  statuts sont corrects ; la concordance est vraie pour le bon jeton et fausse pour un
  autre ; un IMEI saisi avec espaces et tiret est accepté ; un chiffre de contrôle faux
  donne 400, un IMEI réel 422 ; la 12e demande d'une rafale reçoit 429 ; le journal ne
  contient que des HMAC.

## Options écartées

- **KMS cloud** (AWS KMS `GenerateMac`, Google Cloud KMS, Azure Managed HSM) pour le
  testnet : un compte et des identifiants à gérer, sans rien démontrer de plus. Reste
  candidat pour la production, à comparer à un HSM en CEDEAO.
- **Simulation** (HMAC par OpenSSL ou Node avec la clé en mémoire) : ne démontre pas la
  non-exportabilité.
- **Script en ligne de commande** : pas de limitation de débit ni de journal à démontrer.
- **Statut et identifiant du jeton** : livre l'adresse du propriétaire à quiconque connaît
  l'IMEI.
- **Statut seul, sans concordance** : l'acquéreur ne pourrait pas vérifier que le jeton
  présenté par le vendeur est celui du téléphone (CU2).
- **Index en base (cache PostgreSQL de 0008)** dès la phase 1 : inutile au volume du
  pilote ; à introduire si la latence de lecture de la chaîne (≈ 0,5 s) gêne.

## Conséquences

- La recherche par IMEI dépend du service et de son coffre : c'est la centralisation
  assumée de 0001. Sans eux, les jetons, les cessions et les preuves de possession restent
  utilisables.
- **Perte du pepper = perte de la recherche** pour tous les jetons existants : leurs HMAC
  sont inscrits sur la chaîne et ne peuvent plus être recalculés. La production exige une
  **sauvegarde du pepper sous enveloppe** (export chiffré entre HSM, clonage, KMS
  multirégion), sans jamais l'exposer en clair.
- La concordance permet à qui connaît l'IMEI de **tester** un identifiant. Deviner le bon
  parmi tous les jetons est limité par le débit ; le statut de l'IMEI, lui, est public par
  construction (mission 4).
- Une adresse IP par client : le seau se contourne en multipliant les adresses. Le plafond
  global le borne ; une authentification légère viendra avec les applications (0008).

**Restent à décider ou à démontrer** (sans remettre en cause ce choix)
- **Coffre de production** : fournisseur et hébergement (en CEDEAO, ou hors CEDEAO avec
  autorisation de l'ARTCI, voir [cadrelegal-ci.md](../recherche/cadrelegal-ci.md) §2),
  procédure de sauvegarde du pepper.
- **Rotation du pepper** : question ouverte ([README](README.md#questions-ouvertes)).
- **Calcul du HMAC pour l'émission** : l'application revendeur doit obtenir le HMAC d'un IMEI
  (0001). Ce service doit être réservé aux revendeurs authentifiés (rôle `REVENDEUR`),
  sinon il deviendrait un oracle d'énumération. Fait : voir
  [0014](0014-emission-authentifiee-et-scenario.md).
- Conservation du journal d'audit et base légale (ARTCI) : proposées en
  [0016](0016-donnees-personnelles-du-pilote.md) (3 ans, exécution du service), qui fixe aussi
  l'hébergement (cloud hors CEDEAO).
