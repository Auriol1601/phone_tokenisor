# 2026-11-19 — Preuve de possession (CU1) par le compte Safe protégé par passkey (phase 1)

## Bilan

**Fait** (commits `999a74c`, `379317c`)
- **Format du défi** : données typées EIP-712, domaine `PhoneTok` v1 + chaîne + registre,
  type `PreuveDePossession(idJeton, detenteur, nonce, echeance, verificateur, divulgation)`.
  Le Safe enveloppe lui-même le condensat dans un `SafeMessage` lié au compte et à la
  chaîne (gestionnaire de repli = module 4337, `CompatibilityFallbackHandler`) : c'est ce
  condensat que signe la passkey. Vérifié sur la chaîne avec `getMessageHashForSafe`.
- **Vérification de référence** [PreuvePossession.sol](../../contracts/test/utils/PreuvePossession.sol) :
  échéance, `ownerOf`, `isValidSignature` (ERC-1271), statut ; ERC-6492 pour un compte
  pas encore déployé. Outils ajoutés à
  [CompteSafePasskey.sol](../../contracts/test/utils/CompteSafePasskey.sol) : `messageSafe`,
  `signerMessage`, `envelopperErc6492`.
- **16 tests** sur une copie d'Arbitrum Sepolia : preuve valide ; refus d'une autre passkey,
  d'un autre compte, d'un autre compte de la même passkey, d'un défi expiré ou rejoué, de
  toute modification d'un champ, d'un jeton inconnu ; volé et perdu signalés ; cession ;
  ERC-6492 ; divulgation liée. 92 tests passent au total.
- **Sur Arbitrum Sepolia** ([PreuvePossession.s.sol](../../contracts/script/PreuvePossession.s.sol)) :
  jeton n° 4 émis vers le compte Safe `0x668ff11cA68a180C24ed46c826623Ef0956696C9`, déployé
  par la fabrique ; vecteur public
  [preuve-possession-421614.json](../../contracts/deployments/preuve-possession-421614.json).
  [verifier_preuve.sh](../../contracts/script/verifier_preuve.sh) vérifie en tiers, avec
  `cast` et le nœud public seulement : condensats recalculés identiques, `0x1626ba7e` pour
  la bonne passkey, rejet `GS024` pour une autre ou un autre condensat. ≈ 80 000 gaz
  d'`eth_call`, gratuits. Coût de la session : ≈ 0,00014 ETH de test.

**Décisions**
- [0012](../decisions/0012-preuve-de-possession.md) **acceptée** sur décision de
  l'utilisateur : défi EIP-712 (pas de défi brut ni d'ERC-7739, la protection entre comptes
  venant de `SafeMessage`) ; vérification hors chaîne seule, sans contrat vérificateur ;
  champ `divulgation` réservé, contenu fixé avec 0006.
- [Pile technologique](../../constitutions/piletechnologique.md) amendée (commit
  `constitution:`).
- [0006](../decisions/0006-attestation.md) : la présentation SD-JWT se lie au défi par
  `divulgation`, à la place du *key binding JWT*.

**Sujets apparus et reportés**
- Vérification ERC-6492 par `eth_call` **sans déploiement réel** (viem `verifyHash`) : seule
  la simulation Foundry l'a montrée.
- Calcul du condensat de la présentation SD-JWT (0006).
- Signature par une **vraie passkey** de téléphone, transport du défi (QR code, lien) et
  texte affiché à l'utilisateur (applications, 0008).
- Rapprochement de l'IMEI affiché par l'appareil (`*#06#`) et du jeton : la preuve
  établit le contrôle du jeton, pas la présence du téléphone (CU2).
- Restent des sessions précédentes : récupération par gardiens, bundler public, service
  de sponsoring, pistes d'économie de gaz, permissionless.js dans 0008, émission par un
  revendeur à compte intelligent, `deployments/<chainId>.json` écrit avant confirmation,
  indexeur et réémission d'un HMAC, préfixe `00` (GSMA), licence du code, clé du détenteur
  compromise.

**Jalon 1 → 2** : la preuve de possession est validée sur le testnet. Manque la
**consultation de statut par IMEI**, puis un scénario unique de bout en bout (émission,
preuve, transfert, vol, consultation).

## Prompt de passation

```text
Sujet : consultation de statut par IMEI (CU2, CU3) — preuve de concept de l'index HMAC à
clé non exportable (décision 0001) : à partir d'un IMEI fictif, calculer le HMAC sans que
la clé quitte son coffre, lire jetonParHmac puis le statut sur le registre de Sepolia
(phase 1).

Contexte : registre (proxy 0x43bb930C544036027269B5Fb706b0088389D3524), paymaster et
comptes Safe protégés par passkey en place sur Arbitrum Sepolia ; la preuve de possession
(CU1, décision 0012 acceptée) est démontrée et vérifiable par un tiers
(contracts/script/verifier_preuve.sh). Voir
docs/sessions/2026-11-19-preuve-de-possession.md. Le jalon 1 → 2 exige encore la
consultation par IMEI et un scénario de bout en bout.

À lire d'abord :
- CLAUDE.md et constitutions/ (mission art. 5 CU2-CU3, art. 7 règles 1 et 4, pile
  technologique, roadmap) ;
- docs/decisions/0001 (index HMAC), 0005 (registre : jetonParHmac, réémission), 0008
  (services, proposé), 0010 (règles du pilote) ; docs/recherche/cadrelegal-ci.md ;
- contracts/test/utils/ImeiFictif.sol, contracts/src/RegistreJetons.sol.

Contraintes :
- art. 7 règle 1 : aucun IMEI ni forme réversible sans clé sur la chaîne ; règle 4 : le
  service de consultation est la seule centralisation de la recherche, compensée (0001) ;
  règle 7 : IMEI fictifs uniquement (préfixe 00) ;
- clé HMAC non exportable (KMS ou HSM) ; aucune clé ni secret dans le dépôt ;
- aucun déploiement sur Arbitrum One ; Foundry dans ~/.foundry/bin, keystore
  « phonetok-sepolia », toujours --sender.

Objectif et livrables :
- calcul du HMAC dans un coffre de clé (au choix : KMS cloud de test, HSM logiciel type
  SoftHSM/PKCS#11, ou simulation documentée), même valeur que ImeiFictif.hmacTest pour
  un pepper de test ;
- consultation : IMEI → HMAC → jetonParHmac → statut (actif, volé, perdu, inconnu), en
  lecture seule sur Sepolia ; réponse minimale (art. 6 : divulgation minimale) ;
- contrôle de l'IMEI (Luhn, longueur) et limitation du service contre l'énumération ;
- décision consignée (complément de 0001 ou 0008, ou nouveau dossier).

Points à trancher pendant la session :
- coffre de clé du testnet et de la production (fournisseur, hébergement CEDEAO) ;
- forme du service minimal (script, fonction serverless, API TypeScript de 0008) ;
- contenu de la réponse (statut seul, ou aussi revendeur émetteur et identifiant du
  jeton pour enchaîner sur la preuve de possession) ;
- rotation du pepper : instruire maintenant ou laisser en question ouverte.

Hors sujet : application mobile, indexeur, SD-JWT et IPFS, récupération par gardiens,
bundler public, service de sponsoring, timelock et multisignature.

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
