# 2026-11-24 — Chiffrement post-quantique des attestations : KEM hybride MLKEM768-X25519 (jalon 1 → 2)

## Bilan

**Fait** (voir l'historique git du 2026-11-24, préfixe `session : chiffrement post-quantique`)

**État de l'art** ([chiffrement-post-quantique.md](../recherche/chiffrement-post-quantique.md),
daté du 2026-11-24) :
- **MLKEM768-X25519** de draft-ietf-hpke-pq-05 (0x647a) a le même format qu'**X-Wing** : mêmes
  tailles, même combinaison, même identifiant. hpke-pq est un document du groupe de travail HPKE ;
  X-Wing reste une soumission individuelle non adoptée.
- **draft-ietf-jose-hpke-encrypt-22** est dans la file de l'éditeur des RFC. Le mode
  « Key Encryption » a la structure de notre enveloppe. **`HPKE-9-KE`**
  (draft-ietf-jose-hpke-pq-pqt-02) = MLKEM768-X25519 + SHAKE256 + AES-256-GCM.
- Bibliothèques : `hpke` 1.1.9 (déjà utilisée) gère l'hybride sur le **WebCrypto natif**, qui
  n'existe que dans Node ≥ 24.22 (OpenSSL 3.5) et Chromium. Node 22 ne l'expose pas.
  `@panva/hpke-noble` 1.1.9 sur `@noble/post-quantum` 0.7.1 tourne partout, mais ML-KEM n'a
  **aucun audit indépendant**.

**Choix de l'utilisateur** (recommandations entre parenthèses) :
- KEM : **MLKEM768-X25519** (recommandé) ;
- bibliothèque : **`@panva/hpke-noble` + `@noble/post-quantum`** (recommandé : `hpke` sur le
  WebCrypto natif de Node 24) ;
- format : **construction JOSE HPKE**, `alg` = `HPKE-9-KE`, `info` = `Recipient_structure`, `aad`
  vide (recommandé) ;
- migration : **tout de suite**, sauvegarde des gardiens comprise, sans code pour l'ancien
  format (recommandé).

**Code** :
- [attestation/src/hpke.ts](../../attestation/src/hpke.ts) : suite commune. KEM et KDF de noble,
  AEAD AES-256-GCM de WebCrypto (l'AES de noble reste écarté).
- [enveloppe.ts](../../attestation/src/enveloppe.ts) : entrées `HPKE-9-KE`. L'ancien format est
  refusé.
- [sauvegarde.ts](../../attestation/src/sauvegarde.ts) : clé hybride dérivée de la même graine
  de 32 octets ; parts scellées avec la même suite.
- [scenario/src/recuperation.ts](../../scenario/src/recuperation.ts) : `RemiseDePart.cle` passe
  de `bytes32` à `bytes`, car la clé publique fait 1 216 octets.

**Preuve de concept** :
- 45 tests hors ligne sous Node 22 et 48 sous Node 24.22.3, 3 tests IPFS, 6 tests de registre,
  6 tests du scénario ; types vérifiés ;
- vecteurs : hpke-pq-05 (fichier du groupe de travail), X-Wing-11 annexe C, Recipient_structure
  de jose-hpke-encrypt-22 ;
- interopérabilité vérifiée dans les deux sens entre noble et le WebCrypto natif (OpenSSL).

**Mesures** :
- enveloppe à deux destinataires : **5 681 octets**, contre 2 813 ;
- clé publique : 1 216 octets ; part de sauvegarde : 3,3 Ko ;
- chiffrement : ≈ 10 ms avec noble, 0,6 ms par scellement en natif ;
- coût sur la chaîne inchangé : émission 221 140 gaz, 0,0075 $.

**Scénario rejoué** sur Arbitrum Sepolia :
- 16 étapes, **79 contrôles, tous passés**, jeton n° 13 ;
- vecteur public remplacé et revérifié sur la chaîne.

**Environnement** : Node 24.22.3 installé par nvm à côté de Node 22.23.5, qui reste la version
active. Node 24 ne sert qu'au test d'interopérabilité.

**Décisions**
- [0017](../decisions/0017-chiffrement-post-quantique.md) créé : **Proposé**. Son acceptation est
  **subordonnée** à l'une de deux conditions, à remplir avant les données réelles :
  - un audit indépendant de `@noble/post-quantum` et de `@panva/hpke-noble` (par exemple dans
    l'audit externe du jalon 2 → 3) ;
  - ou le passage au WebCrypto natif (`hpke` seul, une ligne à changer dans `hpke.ts`, même
    format).

  À l'acceptation, la pile technologique est amendée sur deux lignes : « Chiffrement des
  attestations » et « Sauvegarde de la clé ».
- Mentions « Complété par 0017 » ajoutées en tête de [0006](../decisions/0006-attestation.md)
  et [0015](../decisions/0015-recuperation-par-gardiens.md).
- Renvois mis à jour : [0016](../decisions/0016-donnees-personnelles-du-pilote.md) § 6, risque
  R5 et étape 5 de [dossier-artci.md](../recherche/dossier-artci.md), index des décisions.

**Écart signalé** : en attendant l'acceptation, le code de `main` utilise un KEM et une
bibliothèque qui ne figurent pas dans la pile technologique, et `@noble/post-quantum` ne
satisfait pas la règle de choix n° 2. Les données restent fictives (art. 7 règle 7).

**Sujets apparus et reportés**
- Condition de 0017 : audit de la bibliothèque ML-KEM ou passage au natif. Il faut vérifier
  le WebCrypto des plateformes du pilote : Flutter (0008), navigateurs hors Chromium.
- Transmission de la clé publique de 1 216 octets au revendeur à la vente (QR code dense, lien,
  NFC), avec 0008.
- Clés noble en mémoire JavaScript : protection réelle de la clé privée dans les applications,
  avec 0008.
- Signatures post-quantiques (ES256, ECDSA de la chaîne, passkeys) : risque différent, sans
  « stocker maintenant ».
- Valeur `alg` définitive à la publication de draft-ietf-jose-hpke-pq-pqt.
- Restent des sessions précédentes :
  - acceptation de 0005 ;
  - données réelles sur le testnet ;
  - fournisseur cloud et coffre de production ;
  - vérification du service de récupération ;
  - sous-traitants des applications ;
  - un compte par téléphone ;
  - destruction et rotation du pepper ;
  - déclaration de vol pendant le délai de garde ;
  - bundler public, service de sponsoring, indexeur ;
  - cession de l'attestation ;
  - ERC-6492 par `eth_call` et vraie passkey ;
  - second fournisseur d'épinglage, `vct` définitif, licence ;
  - procédure de signature de la Safe ;
  - modèle C4.

**Jalon 1 → 2.** Il reste trois choses :
- les actions hors dépôt de code (dossier ARTCI) ;
- l'acceptation de 0005 ;
- la condition d'acceptation de 0017.

## Prompt de passation

```text
Sujet : acceptation de la décision 0005 — contrat du registre et gouvernance (proxy UUPS,
timelock de 7 jours, Safe 2 sur 3 de l'éditeur, gel irréversible en phase 4), dernière
décision technique en attente du jalon 1 → 2.

Contexte : toutes les briques de la phase 1 sont démontrées sur Arbitrum Sepolia. Le
2026-11-24, les enveloppes d'attestation sont passées au KEM hybride post-quantique
MLKEM768-X25519 (HPKE-9-KE) ; scénario de bout en bout rejoué : 79 contrôles, jeton n° 13.
La décision 0017 est Proposé, et son acceptation attend un audit de @noble/post-quantum ou
le passage au WebCrypto natif. Voir docs/sessions/2026-11-24-chiffrement-post-quantique.md.

À lire d'abord :
- CLAUDE.md et constitutions/ (art. 7 règles 3 et 4, art. 9, art. 10) ;
- docs/decisions/0005-contrat-du-registre.md (y compris la gouvernance du 2026-11-20) et
  docs/sessions/2026-11-20-gouvernance-registre.md ;
- contracts/ (registre, timelock, scripts de déploiement) et le journal du scénario.

Contraintes :
- la constitution ne change que par un dossier accepté, dans le même commit, préfixé
  « constitution: » (art. 10) ;
- règle de choix n° 2 (contrats audités) ; règle 3 (validité sans l'éditeur) ; règle 4
  (centralisation consignée et compensée) ;
- données fictives seulement (art. 7 règle 7).

Objectif et livrables :
- liste des points encore ouverts de 0005 et de leur état ;
- ce qu'il reste à démontrer ou à mesurer avant l'acceptation, et sa réalisation si
  nécessaire ;
- décision de l'utilisateur, puis, s'il accepte : 0005 « Accepté », amendement de la
  constitution (art. 9 et pile technologique) dans le même commit ;
- index des décisions et feuille de route du jalon 1 → 2 à jour.

Points à trancher pendant la session :
- les paramètres de gouvernance (délai du timelock, seuil et signataires de la Safe, moment
  du gel) sont-ils définitifs pour le pilote ?
- l'audit externe du contrat avant Arbitrum One : quel périmètre (registre, paymaster,
  bibliothèques d'attestation de 0006 et 0017) ?

Hors sujet : chiffrement des attestations (0017, en attente d'audit), formalités ARTCI,
applications.

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
