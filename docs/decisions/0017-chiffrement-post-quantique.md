# 0017 — Chiffrement post-quantique des attestations : KEM hybride MLKEM768-X25519 (HPKE-9-KE)

- **Statut** : Proposé (2026-11-24). Acceptation **subordonnée** à la condition du § Bibliothèque
  (audit indépendant de l'implémentation ML-KEM, ou passage au WebCrypto natif)
- **Date** : 2026-11-24
- **Constitution** : [pile technologique](../../constitutions/piletechnologique.md), lignes
  « Chiffrement des attestations » et « Sauvegarde de la clé de chiffrement » (à amender à
  l'acceptation) ; règle de choix n° 2. Met en œuvre l'art. 7 règles 1 et 2 dans la durée.
  Complète [0006](0006-attestation.md) (chiffrement) et [0015](0015-recuperation-par-gardiens.md)
  (sauvegarde de la clé), sans toucher au reste de ces décisions.

## Contexte

Les enveloppes d'attestation sont publiques et permanentes (IPFS, CID inscrit dans le jeton).
La clé de contenu y est scellée par HPKE en X25519 seul ([0006](0006-attestation.md)) : un
attaquant qui les copie aujourd'hui pourrait les ouvrir avec un futur ordinateur quantique
(« stocker maintenant, déchiffrer plus tard »). C'est le risque R5 de
l'[analyse d'impact](../recherche/dossier-artci.md#6-analyse-dimpact), et
[0016](0016-donnees-personnelles-du-pilote.md) § 6 en fait une condition avant toute donnée
réelle.

Contraintes : standards ouverts et bibliothèques auditées (règle de choix n° 2) ; aucune clé de
déchiffrement chez l'éditeur (art. 7 règle 2) ; JWE en sérialisation JSON et enveloppe d'un
seul bloc IPFS ; clé du propriétaire dérivable d'une graine sauvegardée par les gardiens (0015).

État de l'art daté : [chiffrement-post-quantique.md](../recherche/chiffrement-post-quantique.md).

## Décision

### KEM : MLKEM768-X25519 de draft-ietf-hpke-pq, suite HPKE-9-KE

- KEM hybride **MLKEM768-X25519** (draft-ietf-hpke-pq-05, identifiant 0x647a) : ML-KEM-768
  ([FIPS 203](https://csrc.nist.gov/pubs/fips/203/final)) et X25519, combinés selon X-Wing.
  Le secret reste sûr tant que l'un des deux l'est.
- KDF **SHAKE256** (0x0011), AEAD **AES-256-GCM** (0x0002) : la suite exacte de `HPKE-9-KE`
  (draft-ietf-jose-hpke-pq-pqt-02).
- **X-Wing ou combinaison HPKE ?** Les deux ne font qu'un sur le fil : mêmes tailles, même
  combinaison, même identifiant ; nos tests reproduisent le vecteur d'X-Wing. Nous suivons
  hpke-pq, document du groupe de travail HPKE en voie normative, que JOSE et COSE citent ;
  X-Wing reste une soumission individuelle non adoptée.

### Enveloppe : mode « Key Encryption » de draft-ietf-jose-hpke-encrypt-22

Structure inchangée (JWE JSON général, contenu AES-256-GCM authentifiant l'en-tête protégé,
empreinte du JWT en clair, aucun identifiant de destinataire). Par destinataire :

| Élément | Avant (0006) | Maintenant |
|---|---|---|
| `alg` | `HPKE-X25519-SHA256-A256GCM` (valeur privée) | **`HPKE-9-KE`** |
| `ek` | 32 octets | **1 120 octets** |
| `info` HPKE | `phonetok/attestation/1` | **`Recipient_structure`** : `"JOSE-HPKE rcpt" ‖ 0xFF ‖ "A256GCM" ‖ 0xFF` |
| `aad` HPKE | en-tête protégé | **vide** (l'en-tête reste authentifié par le contenu) |

Une enveloppe du pilote sera lisible par toute bibliothèque JOSE-HPKE une fois les RFC
publiées. Si `HPKE-9-KE` est renommé avant la RFC, seul le libellé change : les lecteurs
accepteront les deux.

### Clé du propriétaire et sauvegarde (0015)

- La clé dérive toujours d'une **graine de 32 octets** : `DeriveKeyPair` de hpke-pq-05 §4
  (SHAKE256 étiqueté, puis génération X-Wing). Clé publique de **1 216 octets**.
- Partage de Shamir, seuil, gardiens, contexte authentifié, règle de remise : **inchangés**.
  Les parts sont scellées avec la même suite, pour la clé (hybride) de chaque gardien ;
  `info` passe à `phonetok/sauvegarde/part/2` et `…/remise/2`.
- Le message EIP-712 de remise devient `RemiseDePart(address compte, bytes cle, uint64 echeance)`
  : la clé temporaire (1 216 octets) ne tient plus dans un `bytes32` ; EIP-712 hache le champ
  `bytes` (keccak256), la signature engage toute la clé. Rien ne change sur la chaîne.

### Bibliothèque : `@panva/hpke-noble` sur `@noble/post-quantum`, choix de l'utilisateur

| Rôle | Paquet | Version |
|---|---|---|
| Cadre HPKE, AEAD AES-256-GCM (WebCrypto, OpenSSL) | `hpke` | 1.1.9 (inchangé) |
| KEM MLKEM768-X25519, KDF SHAKE256 | `@panva/hpke-noble` | 1.1.9 |
| ML-KEM et combinaison X-Wing | `@noble/post-quantum` | 0.7.1 |
| X25519, SHAKE256 (dépendances) | `@noble/curves`, `@noble/hashes` | 2.4.0 |

- JavaScript pur : tourne sur tout moteur (Node 22, navigateurs, applications), sans attendre
  le WebCrypto natif, qui n'existe aujourd'hui que dans Node ≥ 24.22 et Chromium.
- L'AEAD reste celui de la plateforme : l'AES de noble, écarté en 0006, n'est pas utilisé.
- **Écart à la règle de choix n° 2** : `@noble/post-quantum` n'a **aucun audit indépendant**
  (auto-audit d'avril 2026), et sa documentation ne promet aucune protection contre les
  canaux auxiliaires. `@noble/curves` est audité (Trail of Bits, août 2026), `@noble/hashes`
  l'a été en 2022.
- **Condition d'acceptation**, avant toute donnée réelle, l'une des deux :
  1. audit indépendant publié de `@noble/post-quantum` (ML-KEM, hybride) et de
     `@panva/hpke-noble`, à défaut inclus dans l'audit externe du jalon 2 → 3 ;
  2. passage au WebCrypto natif (`hpke` seul : `HPKE.KEM_MLKEM768_X25519`,
     `HPKE.KDF_SHAKE256`) sur les plateformes du pilote.
- Le passage de l'un à l'autre ne touche qu'une ligne
  ([attestation/src/hpke.ts](../../attestation/src/hpke.ts)) : le **format est le même**, et un
  test d'interopérabilité le vérifie à chaque exécution sous Node ≥ 24.22.

Option recommandée et écartée par l'utilisateur : `hpke` seul sur le WebCrypto natif de Node
24.22 LTS (OpenSSL 3.5), qui imposait Node 24 et laissait les navigateurs autres que Chromium
sans solution.

### Migration : tout de suite

- La bibliothèque n'écrit et ne lit plus que le nouveau format, sauvegarde comprise. Aucun
  code pour l'ancien : une enveloppe `HPKE-X25519-SHA256-A256GCM` est refusée.
- Les enveloppes de test déjà publiées (jetons n° 9 à 11, données fictives) restent sur IPFS
  et sur la chaîne, mais ne sont plus lisibles par la bibliothèque. Le scénario de bout en
  bout est rejoué et son vecteur public remplacé.

## Preuve de concept (2026-11-24)

**Tests** ([attestation/test/](../../attestation/test/)) : 45 tests hors ligne sous Node 22,
48 sous Node 24.22.3 (interopérabilité native), 3 tests IPFS ; types vérifiés.
- **Vecteurs des normes** :
  - hpke-pq-05 (fichier du groupe de travail), MLKEM768-X25519 + SHAKE256 : la dérivation
    redonne `pkRm` et la graine `skRm`, l'ouverture redonne le clair ;
  - X-Wing-11 annexe C : graine → clé publique, encapsulation et décapsulation redonnent
    l'encapsulation et le secret publiés (ML-KEM-768 de FIPS 203 compris) ;
  - jose-hpke-encrypt-22 §6.1.1 : `Recipient_structure` publiée ;
  - RFC 9901 et CID d'IPFS : inchangés.
- **Enveloppe** : le propriétaire et le revendeur déchiffrent, un tiers non ; clé privée non
  extractible ; entrées `HPKE-9-KE`, `ek` de 1 120 octets, CEK scellée de 48 octets, un seul
  bloc ; refus d'une altération, d'un algorithme inconnu, de l'ancien format, d'une entrée
  transplantée d'une autre enveloppe.
- **Interopérabilité** (Node 24.22.3) : même graine, même clé publique en natif et avec noble ;
  enveloppe chiffrée par noble, ouverte par le natif ; CEK scellée par le natif, ouverte par
  noble.
- **Sauvegarde** : les 13 tests de 0015 passent sans changement de fond (toute paire de
  gardiens reconstitue la clé, qui déchiffre l'attestation ; refus d'une part seule, étrangère,
  altérée).

**Scénario de bout en bout rejoué** ([scenario/](../../scenario/README.md), journal
[bout-en-bout-421614.json](../../scenario/resultats/bout-en-bout-421614.json)) : 16 étapes,
**79 contrôles, tous passés**, jeton n° 13, compte du vendeur
`0x87f78C4474a681968130F27b025EE1b28cC314cf`.
- Enveloppe `HPKE-9-KE` pour le vendeur et le revendeur, **5 681 octets**, un bloc IPFS :
  CID `bafkreigbe5otg5b2sldhnthev63pkcuiib3uzpenwk5tbvrsda67krigha`, recalculé localement.
- Le vendeur et le revendeur la déchiffrent après lecture par la passerelle ; un tiers non.
- Graine de la clé hybride partagée entre les trois gardiens ; récupération frauduleuse
  annulée ; après la perte du téléphone, les parts du proche et du service, remises sur
  présentation d'un `RemiseDePart` signé par le compte (champ `bytes`), redonnent la même clé,
  qui déchiffre de nouveau l'attestation lue sur IPFS.
- CU1, cession, CU3 et révocation du revendeur inchangés.
- Le nouveau vecteur public ([attestation-421614.json](../../scenario/resultats/attestation-421614.json))
  est revérifié sur la chaîne par `attestation/test/registre.test.ts` (6 tests passés).

Coût sur la chaîne (mesure du 2026-11-24 09:17 UTC, projection Arbitrum One à 0,020 gwei,
ETH = 1 680 $) : émission **221 140 gaz, 0,0075 $**, identique à 0006 au gaz près ; les autres
opérations sont inchangées.

**Taille et temps** (attestation fictive de 1 667 octets ; Node 22, poste de développement ;
colonne X25519 recalculée à partir des tailles base64url, elle retrouve les 2 813 octets
mesurés en 0006) :

| Mesure | X25519 (0006) | MLKEM768-X25519 |
|---|--:|--:|
| Enveloppe, 2 destinataires | 2 813 o | **5 681 o** |
| Enveloppe, 1 destinataire | 2 631 o | 4 065 o |
| Par destinataire de plus | 182 o | 1 616 o |
| Clé publique du propriétaire | 32 o | 1 216 o |
| Part de sauvegarde (JSON) | 277 o | 3 307 o |
| Chiffrer (2 destinataires) | — | 9,9 ms (noble) ; 6,7 ms sous Node 24 |
| Déchiffrer (revendeur, 2ᵉ entrée) | — | 10,6 ms (noble) |
| Sceller ou ouvrir une CEK en natif (Node 24) | — | 0,6 à 0,7 ms |

L'enveloppe reste dans un seul bloc IPFS (limite de 256 Kio de `cidBrut`). Coût sur la chaîne
**inchangé** : seul le CID est inscrit. Stockage IPFS : ≈ +2,9 Ko par jeton, soit ≈ 29 Mo pour
10 000 téléphones.

## Options écartées

- **X-Wing (draft-connolly-cfrg-xwing-kem)** comme référence : même format, mais soumission
  individuelle non adoptée, et dérivation de clé différente de celle de hpke-pq.
- **Double scellement** (une entrée ML-KEM et une entrée X25519 combinées par notre code) :
  combinaison maison (règle de choix n° 2), deux fois plus d'entrées.
- **ML-KEM-768 seul** : aucune garantie si ML-KEM tombe, alors que X25519 coûte 32 octets.
- **ML-KEM-1024 / MLKEM1024-P384** : +550 octets par destinataire, sans besoin identifié ;
  P-384 sort de la famille X25519 de 0006 et 0015.
- **Garder notre construction** (`info` et `aad` propres, valeur `alg` privée) : aucun risque de
  renommage, mais des enveloppes permanentes que seules nos bibliothèques sauraient lire.
- **WebCrypto natif seul** (recommandé) : écarté par l'utilisateur pour l'instant (Node 24
  imposé, navigateurs limités) ; reste la cible de la condition d'acceptation.
- **Migration au pilote seulement** : deux formats à maintenir et à tester d'ici là.

## Conséquences

**Prix accepté**
- Enveloppes deux fois plus grosses (≈ 5,7 Ko pour deux destinataires) et clé publique de
  1 216 octets, à transmettre au revendeur à la vente : un QR code de cette taille reste
  possible (≈ 2,9 Ko au maximum) mais dense. Mode de transmission à traiter avec
  [0008](0008-services-et-applications.md).
- Bibliothèque ML-KEM **non auditée** tant que la condition n'est pas remplie ; la décision
  reste « Proposé » d'ici là.
- Les clés noble vivent dans la mémoire JavaScript : « non extractible » est garanti par
  l'interface, pas par un magasin de clés natif comme WebCrypto. En production, la graine et la
  clé relèvent du trousseau sécurisé du téléphone (0015) ; à préciser avec 0008.
- Les applications (Flutter selon 0008) devront disposer d'une implémentation MLKEM768-X25519
  conforme ; les vecteurs de ce dossier servent de critère.
- Les enveloppes de test des jetons n° 9 à 11 ne sont plus lisibles par la bibliothèque.

**Compensations**
- Les attestations publiées à partir du pilote résistent au « stocker maintenant, déchiffrer
  plus tard » : risque R5 traité, condition 3 de 0016 § 6 remplie à l'acceptation.
- Format normalisé (JOSE HPKE, hpke-pq), vérifié par les vecteurs publiés et par une seconde
  implémentation (OpenSSL).
- Récupération par les gardiens inchangée dans son principe ; l'éditeur ne détient toujours
  aucune clé de déchiffrement.

**Restent ouverts**
- Signatures post-quantiques (ES256 de l'attestation, ECDSA de la chaîne, passkeys) : risque
  différent, sans « stocker maintenant » ; sujet distinct.
- Valeur `alg` définitive à la publication de draft-ietf-jose-hpke-pq-pqt.
- À l'acceptation : amender la pile technologique (chiffrement des attestations, sauvegarde de
  la clé).

## Sources

Voir [chiffrement-post-quantique.md](../recherche/chiffrement-post-quantique.md#sources).
