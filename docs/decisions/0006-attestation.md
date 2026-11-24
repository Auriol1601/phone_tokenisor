# 0006 — Attestation : SD-JWT signé par le revendeur, chiffrement multi-destinataires, IPFS

- **Statut** : Accepté (2026-11-20), sur décision de l'utilisateur, après la preuve de concept
  sur Arbitrum Sepolia
- **Date** : 2026-11-09, complété le 2026-11-20
- **Complété par** : [0017](0017-chiffrement-post-quantique.md) (Proposé, 2026-11-24) : KEM
  hybride post-quantique des entrées destinataires, en remplacement de X25519 seul
- **Constitution** : [pile technologique](../../constitutions/piletechnologique.md) (met en
  œuvre l'art. 4 missions 1 et 2, l'art. 5 CU1 et CU3, l'art. 6 et l'art. 7 règles 1, 2, 3,
  5 et 7)

## Contexte

L'attestation d'achat est signée par le revendeur, chiffrée, stockée hors chaîne, et doit
permettre la divulgation sélective (CU1, CU3) sans que le système puisse la lire (art. 7
règle 2). Elle se rattache à la facture légale, FNE ou RNE ([0009](0009-rattachement-fne.md)).
Le détenteur du jeton est un compte Safe protégé par passkey : la preuve de possession passe
par ERC-1271 ([0012](0012-preuve-de-possession.md)), qui a réservé le champ `divulgation`
du défi pour y lier la présentation. Restaient à fixer : bibliothèques, champs, calcul du
condensat, liaison de l'attestation au jeton, format de la clé du revendeur, épinglage.

## Décision

**Format — SD-JWT VC** ([RFC 9901](https://www.rfc-editor.org/rfc/rfc9901), profil
draft-ietf-oauth-sd-jwt-vc). En-tête `{"typ":"dc+sd-jwt","alg":"ES256"}`.

| Champ | Visible | Contenu |
|---|---|---|
| `iss` | toujours | compte du revendeur au format CAIP-10 : `eip155:<chaîne>:<adresse>` |
| `vct` | toujours | `urn:phonetok:attestation-achat:1` (provisoire, voir conséquences) |
| `modele` | au choix | modèle, capacité, mention « reconditionné » |
| `date_vente` | au choix | AAAA-MM-JJ |
| `prix` | au choix | `{montant, devise: "XOF"}` |
| `imei` | au choix | 15 chiffres |
| `numero_serie` | au choix | numéro de série |
| `acheteur` | au choix | `{nom, prenoms}` : le minimum pour CU3 |
| `revendeur` | au choix | `{raison_sociale, ncc}` (NCC : numéro de compte contribuable) |
| `facture` | au choix | `{type: "FNE" ou "RNE", numero, empreinte}`, empreinte SHA-256 du document ([0009](0009-rattachement-fne.md)) |

- Aucun autre champ en clair dans le JWT signé : ni `iat`, ni `exp` (l'attestation n'expire
  pas ; la date de vente est un champ divulgable), ni `cnf`. Pas de leurres : toutes les
  attestations ont les mêmes huit champs, leur nombre ne révèle rien.
- Données fictives jusqu'aux formalités légales (art. 7 règle 7).

**Liaison au détenteur : le condensat de la présentation dans le défi de 0012**, sans
*key binding JWT*.
- `divulgation = SHA-256(ASCII("<JWT signé>~<divulgation 1>~…~<divulgation N>~"))`, en
  bytes32 : c'est le calcul du `sd_hash` de RFC 9901 §4.3.1, sur une présentation sans
  KB-JWT.
- Le vérificateur tire le défi (`divulgation` à zéro) et dit quels champs il demande. Le
  détenteur choisit les divulgations, place le condensat dans le défi et le signe avec sa
  passkey : possession et champs révélés en une seule signature. Le vérificateur
  **recalcule** le condensat sur la présentation reçue, sans jamais se fier à celui du
  détenteur.

**Liaison au jeton : l'empreinte du JWT dans l'enveloppe, le CID dans le registre.**
- L'en-tête protégé de l'enveloppe porte en clair l'empreinte du JWT signé (SHA-256,
  base64url). Elle ne révèle rien : le JWT ne contient que des condensats salés et une
  signature.
- Le vérificateur lit le CID dans l'événement `Emis` du jeton, contrôle que l'enveloppe (jointe
  par le détenteur ou lue sur IPFS) redonne ce CID, puis que son empreinte est celle du JWT
  présenté. Le CID ayant été inscrit par le revendeur lui-même, avec son rôle, seule
  l'attestation déposée à l'émission de **ce** jeton est acceptée.

**Clé de signature du revendeur.**
- Clé ES256 générée par WebCrypto, clé privée **non extractible**. Clé publique inscrite par
  `autoriserRevendeur` ([0005](0005-contrat-du-registre.md)) : point P-256 non compressé
  (SEC 1, 65 octets).
- Le vérificateur retient la clé **en vigueur à l'émission** : le dernier événement
  `RevendeurAutorise` du revendeur avant l'événement `Emis` du jeton. La clé courante
  (`cleRevendeur`) ne suffit pas : la révocation l'efface et un renouvellement la remplace.
  L'attestation reste ainsi vérifiable sans l'éditeur, même s'il retire le revendeur
  (art. 7 règle 3).
- Les nœuds publics limitent `eth_getLogs` (10 millions de blocs par requête sur Arbitrum
  Sepolia, environ un mois) : la recherche remonte par fenêtres. Le détenteur ou l'indexeur
  peuvent fournir le bloc d'émission comme indice : il est contrôlé, jamais cru.

**Chiffrement — multi-destinataires** (met en œuvre [0002](0002-detention-des-cles.md)).
- Format JWE en sérialisation JSON générale ([RFC 7516](https://www.rfc-editor.org/rfc/rfc7516)
  §7.2.1) : contenu (l'attestation complète) chiffré en **AES-256-GCM** avec une clé
  aléatoire, données authentifiées = en-tête protégé.
- Une entrée par destinataire, le **propriétaire** et le **revendeur émetteur** : la clé de
  contenu scellée par **HPKE** ([RFC 9180](https://www.rfc-editor.org/rfc/rfc9180)), mode de
  base, DHKEM(X25519, HKDF-SHA256), HKDF-SHA256, AES-256-GCM ; `info` =
  `phonetok/attestation/1` ; `aad` = en-tête protégé. Valeur `alg` privée
  (`HPKE-X25519-SHA256-A256GCM`), en attendant la publication de draft-ietf-jose-hpke-encrypt.
- **Aucun identifiant de destinataire** en clair : chacun essaie les entrées.
- Clés X25519 générées par WebCrypto, clé privée non extractible, distinctes des passkeys
  (0002). Le propriétaire transmet sa clé publique au revendeur au moment de la vente.
- Chiffrement fait **chez le revendeur** : le système ne voit jamais l'attestation en clair
  et ne détient aucune clé de déchiffrement.

**Stockage — IPFS, un bloc brut.**
- L'enveloppe (moins de 4 Ko) tient dans un seul bloc : CIDv1, codec `raw`, SHA-256. Tout
  lecteur recalcule le CID à partir des octets reçus et n'a pas à faire confiance à la
  passerelle.
- **Phase 1** : nœud **Kubo** de l'éditeur ([services/ipfs](../../services/ipfs/README.md)),
  seul fournisseur. **Au pilote** : au moins deux fournisseurs indépendants (un service
  d'épinglage, par l'API standard *IPFS Pinning Service*, et le nœud de l'éditeur). Le
  portefeuille du propriétaire garde une copie locale de l'enveloppe et peut la ré-épingler.

**Bibliothèques** ([attestation/](../../attestation/README.md), TypeScript)

| Paquet | Version | Rôle |
|---|---|---|
| `@sd-jwt/core` | 0.25.0 | SD-JWT (OpenWallet Foundation, RFC 9901) |
| `hpke` | 1.1.9 | HPKE (panva), sans dépendance, sur WebCrypto |

Aucune n'a d'audit public à ce jour. Les primitives (ECDSA P-256, SHA-256, X25519,
AES-GCM, aléa des sels) sont celles de la plateforme (WebCrypto ; OpenSSL dans Node) et sont
fournies à `@sd-jwt/core` par l'appelant. Versions figées ; `@sd-jwt/core` ≥ 0.20.0 corrige
CVE-2026-62374 (divulgations falsifiées ignorées au lieu d'être rejetées), cas couvert par
nos tests.

## Preuve de concept (Arbitrum Sepolia, 2026-11-20)

**Tests** ([attestation/test/](../../attestation/test/), 35 tests) :
- vecteurs des normes : RFC 9180 annexe A.1 (dérivation de clé, ouverture) ; RFC 9901
  §4.2.3 (condensat d'une divulgation) et §5.2 (notre condensat de présentation est le
  `sd_hash` publié ; `@sd-jwt/core` vérifie la présentation d'exemple) ; CID d'IPFS ;
- attestation : JWT sans aucun champ en clair ; chaque champ se révèle seul ; refus d'une
  autre clé, d'un autre émetteur, d'une divulgation modifiée (même sel, autre valeur),
  corrompue, étrangère ou en double, d'une charge modifiée, d'un KB-JWT ;
- enveloppe : propriétaire et revendeur déchiffrent, un tiers non ; rien de lisible en
  clair, aucun identifiant de destinataire ; refus d'un contenu, d'une étiquette ou d'un
  en-tête modifiés, d'un algorithme inconnu ;
- IPFS : Kubo calcule le même CID, bloc épinglé, relu par la passerelle ;
- registre (lecture seule) : émission du jeton n° 9 retrouvée avec ou sans indice (un indice
  faux est ignoré) ; clé de son revendeur, révoqué depuis, retrouvée par les événements ;
  revérification du vecteur publié par le scénario.

**Scénario de bout en bout** ([scenario/](../../scenario/README.md), journal
[bout-en-bout-421614.json](../../scenario/resultats/bout-en-bout-421614.json)) :
12 étapes, **49 contrôles, tous passés**, jeton n° 10 :
1. le revendeur jetable est autorisé avec sa vraie clé publique ES256 ;
2. il signe une attestation fictive, la chiffre pour le vendeur et pour lui-même (2 813
   octets, ni IMEI, ni nom, ni numéro en clair), la dépose sur Kubo : CID
   `bafkreigpjknicbuf5icqmhfwmuymjpql4a6n2cbbyefhtokrprezdsclrm`, recalculé localement ;
3. émission avec ce CID ; `tokenURI` = `ipfs://<CID>` ;
4. le vendeur relit l'enveloppe par la passerelle et la déchiffre ; le revendeur aussi ; une
   autre clé est refusée ;
5. **CU1** — l'acquéreur demande `modele`, `date_vente`, `facture` ; le vendeur signe le
   défi avec le condensat de sa présentation ; preuve **valide** ; présentation vérifiée
   (clé à l'émission, CID, empreinte) ; IMEI, acheteur et prix non révélés ; la même
   signature ne vaut pas pour une présentation élargie au prix ;
6. **CU3 sans le propriétaire** — après la déclaration de vol, le revendeur déchiffre sa
   copie et transmet IMEI, numéro de série et FNE, sans l'identité de l'acheteur ; l'IMEI
   révélé concorde avec le jeton « volé » (service de consultation) ;
7. après la **révocation** du revendeur (clé courante effacée), la présentation reste
   vérifiable avec la clé en vigueur à l'émission.

Vecteur public, sans aucune clé : présentation et enveloppe du jeton n° 10
([attestation-421614.json](../../scenario/resultats/attestation-421614.json)).

**Coût** (mesure du 2026-11-20 13:49 UTC, projection Arbitrum One, 0,020 gwei,
ETH = 1 738 $) : émission avec un vrai CID 221 140 gaz, **0,0078 $** (inchangé) ;
autorisation d'un revendeur avec une clé de 65 octets 147 440 gaz, 0,0052 $ (contre
79 348 gaz avec la clé fictive de 4 octets) ; révocation 46 828 gaz, 0,0018 $.

## Options écartées

- **Key binding JWT** (`cnf` + KB-JWT) : suppose une clé JWK du détenteur ; ici le détenteur
  est un compte ERC-1271, et la passkey signe déjà le défi de 0012.
- **Liaison par le seul HMAC ou le seul `iss`** : une autre attestation signée par le même
  revendeur pour le même téléphone (jeton détruit puis réémis) passerait.
- **Clé courante du revendeur seulement** : la révocation rendrait invérifiables toutes ses
  attestations, au gré de l'éditeur (contraire à l'art. 7 règle 3).
- **`iss` en URL https** (métadonnées d'émetteur SD-JWT VC) : un domaine et un serveur par
  revendeur, ou un serveur de l'éditeur, donc une centralisation ; **`did:pkh`** : sa
  résolution ne donne pas la clé ES256. La clé est dans le registre.
- **draft-ietf-jose-hpke-encrypt** : brouillon lors de notre recherche (version 22, soumise
  à l'IESG en juillet 2026), en-têtes changeants d'une version à l'autre ; la structure JWE
  est gardée pour migrer sans peine une fois la RFC publiée.
- **`@panva/hpke-noble`** : primitives @noble auditées (Cure53, 2024), mais l'audit relève des
  fuites temporelles de leur AES ; WebCrypto natif préféré.
- **`@sd-jwt/sd-jwt-vc`** : suit un brouillon antérieur (draft-15) et ajoute listes de statut
  et lecture de métadonnées de type, inutiles ici ; `@sd-jwt/core` suffit.
- **Implémentation maison** de SD-JWT ou de HPKE : code cryptographique non éprouvé
  (règle de choix n° 2).
- **Une enveloppe par destinataire** : deux CID, alors que le registre n'en garde qu'un.
- **Second fournisseur d'épinglage dès la phase 1** : un compte et une clé d'API à gérer pour
  des données fictives ; reporté au pilote.
- **Preuves ZK** : hors périmètre (art. 8).

## Conséquences

- Le système (nœud IPFS, future API) ne manipule que des enveloppes chiffrées ; il ne
  détient aucune clé de déchiffrement (art. 7 règle 2). Effacement possible par
  désépinglage et destruction des clés (*crypto-shredding*).
- Vérification sans l'éditeur : journaux de la chaîne sur n'importe quel nœud, enveloppe
  jointe par le détenteur ou lue sur n'importe quelle passerelle.
- **Le CID est fixé à l'émission** (le registre ne permet pas de le changer). À la cession,
  l'attestation passe au nouveau propriétaire hors chaîne. Piste : lui remettre une
  présentation **sans l'identité de l'acheteur** plutôt que la clé de contenu, pour que
  l'identité du premier acheteur ne suive pas le téléphone ; l'empreinte la rattache
  toujours au jeton. À instruire avec la cession de l'attestation.
- **Perte de la clé X25519 du propriétaire** : la copie du revendeur subsiste, mais le
  propriétaire perd l'accès ; couverte par la récupération de 0002 (gardiens), démontrée le
  2026-11-20 : graine de la clé partagée entre les gardiens, voir
  [0015](0015-recuperation-par-gardiens.md).
- Les enveloppes sont publiques et durables : un chiffrement X25519 pourrait être cassé par
  un futur ordinateur quantique (« stocker maintenant, déchiffrer plus tard »). HPKE et la
  bibliothèque permettent un KEM hybride (ML-KEM-768 + X25519) : à décider avant les données
  réelles.
- Bibliothèques sans audit public : à inclure dans l'audit externe du jalon 2 → 3, avec
  le contrat et le paymaster.
- `vct` et le format exact de l'empreinte FNE restent provisoires : `vct` définitif sous un
  domaine de l'éditeur ; empreinte du document FNE selon ce que fournit la DGI (piste
  d'API, 0009).
- Le revendeur doit sauvegarder ses clés (signature, chiffrement) : à traiter avec
  l'application revendeur (0008).
