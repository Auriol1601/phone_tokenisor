# 0012 — Preuve de possession : défi EIP-712 signé par le compte, vérifié par ERC-1271

- **Statut** : Accepté (2026-11-19), après la preuve de concept sur Arbitrum Sepolia
- **Date** : 2026-11-19
- **Constitution** : [pile technologique](../../constitutions/piletechnologique.md) (met en
  œuvre l'article 5, CU1, et l'article 7, règle 3)

## Contexte

CU1 : le propriétaire signe un défi aléatoire avec la clé qui détient le jeton. Depuis
[0007](0007-portefeuille-safe-pimlico.md), le jeton est détenu par un **compte Safe** dont
le seul propriétaire est une **passkey** (signataire partagé WebAuthn de Safe). La « clé qui
détient le jeton » est donc un contrat : la preuve passe par ERC-1271
(`isValidSignature`). Il fallait fixer le format du défi, la façon de le vérifier sans
l'éditeur (art. 7 règle 3) et la place de la divulgation sélective (0006).

## Décision

**Défi : données typées EIP-712**, tirées par le vérificateur.

- Domaine : `name` = `PhoneTok`, `version` = `1`, `chainId`, `verifyingContract` = adresse
  du registre (proxy). Le registre ne vérifie rien : il sert de séparateur de domaine.
- Type :
  `PreuveDePossession(uint256 idJeton,address detenteur,bytes32 nonce,uint64 echeance,string verificateur,bytes32 divulgation)`

| Champ | Rôle |
|---|---|
| `idJeton` | jeton dont la possession est prouvée |
| `detenteur` | compte lu par le vérificateur avec `ownerOf` avant de tirer le défi |
| `nonce` | 32 octets aléatoires, tirés par le vérificateur, à usage unique |
| `echeance` | horodatage Unix ; quelques minutes suffisent (5 min dans les tests) |
| `verificateur` | qui demande la preuve (origine de l'application ou nom), affiché au détenteur avant signature : contre le relais d'un défi d'un tiers |
| `divulgation` | condensat de la présentation SD-JWT jointe, `0` sinon (voir plus bas) |

**Signature** : le compte signe le condensat EIP-712. Le gestionnaire de repli du Safe (le
module 4337 v0.3.0, qui hérite du `CompatibilityFallbackHandler`) l'enveloppe dans un
message EIP-712 `SafeMessage` dont le domaine est **le compte et la chaîne** ; c'est ce
dernier condensat que la passkey signe (assertion WebAuthn). Une signature d'un compte ne
vaut donc pour aucun autre, même protégé par la même passkey : c'est la protection que
vise ERC-7739, déjà assurée.

**Vérification : hors chaîne, en lecture seule** (`eth_call` sur n'importe quel nœud),
dans cet ordre :
1. échéance non dépassée, nonce égal à celui que le vérificateur vient de tirer ;
2. `ownerOf(idJeton) == detenteur` ;
3. `isValidSignature(condensat, signature)` du détenteur renvoie `0x1626ba7e` ; un rejet
   (le Safe rejette par `GS024`) vaut refus ;
4. statut du jeton : **volé** ou **perdu** donnent une alerte, pas une preuve valide.

Aucun contrat vérificateur n'est déployé. Référence :
[PreuvePossession.sol](../../contracts/test/utils/PreuvePossession.sol) (tests) et
[verifier_preuve.sh](../../contracts/script/verifier_preuve.sh) (tiers, `cast` seul). Les
applications ([0008](0008-services-et-applications.md)) utiliseront une bibliothèque qui
gère ERC-1271 et ERC-6492 (par exemple `verifyHash` de viem).

**Compte pas encore déployé** (jeton émis vers une adresse CREATE2, compte jamais
utilisé) : signature enveloppée selon **ERC-6492** (fabrique Safe, données de déploiement,
signature). Le vérificateur simule le déploiement dans son `eth_call` ; rien n'est écrit sur
la chaîne. L'application du détenteur l'enveloppe tant que le compte n'a pas de code.

**Divulgation sélective** : le champ `divulgation` est réservé dès maintenant. Quand le
détenteur joint une présentation SD-JWT ([0006](0006-attestation.md)), son condensat y
figure : la passkey signe en une fois la possession et les champs révélés. Ce lien remplace
le *key binding JWT* de SD-JWT, qui suppose une clé JWK du détenteur alors qu'ici le
détenteur est un compte ERC-1271. Le calcul exact du condensat est fixé avec 0006.

## Preuve de concept (Arbitrum Sepolia, 2026-11-19)

**Tests** ([PreuvePossession.t.sol](../../contracts/test/PreuvePossession.t.sol), 16 tests sur
une copie d'Arbitrum Sepolia, vrais contrats Safe) : preuve valide ; condensat
`SafeMessage` calculé localement identique à celui du gestionnaire de repli ; refus d'une
autre passkey, d'un autre compte, d'une signature du même propriétaire par un autre de ses
comptes, d'un défi expiré, d'une preuve rejouée sur un nouveau défi, de toute modification
d'un champ, d'un jeton inconnu ; jeton volé ou perdu signalé ; après cession, l'ancien
détenteur est refusé et le nouveau prouve ; compte non déployé accepté par ERC-6492 et
refusé sans enveloppe ; divulgation liée.

**Sur la chaîne** ([PreuvePossession.s.sol](../../contracts/script/PreuvePossession.s.sol)) :
jeton n° 4 émis vers le compte Safe `0x668ff11cA68a180C24ed46c826623Ef0956696C9`, déployé
par la fabrique Safe. Le défi et les signatures sont publiés comme vecteur public dans
[preuve-possession-421614.json](../../contracts/deployments/preuve-possession-421614.json)
(aucune clé). Vérification par `eth_call` direct sur le nœud public : condensat EIP-712 et
`SafeMessage` recalculés avec `cast` seul, identiques ; `isValidSignature` renvoie
`0x1626ba7e` ; signature d'une autre passkey et condensat différent rejetés (`GS024`).
La vérification coûte ≈ 80 000 gaz d'`eth_call` (précompilé P-256 actif), gratuits pour
tous.

## Options écartées

- **Défi brut** (32 octets aléatoires signés tels quels) : aucune séparation de domaine ;
  la même signature pourrait valoir pour un autre usage du compte, et le détenteur ne sait
  pas pour qui, ni pour quel jeton, il signe.
- **Enveloppe ERC-7739** : non prise en charge par le gestionnaire de repli de Safe 1.4.1 (il
  faudrait en changer, donc sortir des contrats audités). Son autre intérêt, l'affichage
  lisible des données typées par un portefeuille, ne s'applique pas : une passkey n'affiche
  aucun message, c'est l'application qui présente le défi.
- **Contrat vérificateur** (lecture ou enregistrement des nonces sur la chaîne) : rien à
  ajouter à trois lectures publiques, un contrat de plus à déployer et à auditer, et un
  coût si les nonces sont écrits. Le vérificateur tire lui-même le défi : il empêche le
  rejeu sans état partagé.
- **Liaison de la divulgation plus tard** : changerait le type du défi, donc toutes les
  implémentations ; le champ réservé coûte 32 octets.
- **Signature hors du compte** (clé ECDSA dédiée ou clé publique de la passkey publiée) :
  ne prouve pas que le signataire contrôle le détenteur actuel du jeton, et doublerait le
  modèle de clés de 0002.

## Conséquences

- La preuve ne dépend que de la chaîne et de contrats Safe audités : elle reste vérifiable
  sans l'éditeur (art. 7 règle 3), avec n'importe quel nœud.
- **Valeur à l'instant** : une signature ERC-1271 dépend de l'état du compte et du
  registre. Elle est vérifiée au bloc courant ; une preuve ancienne ne vaut rien (cession,
  changement de passkey).
- La preuve établit le **contrôle du jeton**, pas la présence du téléphone : l'acquéreur
  rapproche l'IMEI affiché par l'appareil (`*#06#`) du jeton par la consultation de statut
  (CU2, 0001), hors de ce dossier.
- Le transport du défi et de la réponse (QR code, lien, en présence ou à distance) relève
  des applications (0008). La cryptographie reste invisible : l'utilisateur voit « Prouver
  à <vérificateur> que ce téléphone est à vous ? » puis la biométrie.
- Le **jeton n° 4** reste sur le testnet, détenu par un compte dont la passkey simulée n'a
  pas été conservée : il sert de vecteur de vérification permanent.

**Restent à démontrer** (sans remettre en cause ce choix) : vérification ERC-6492 en
`eth_call` sans déploiement réel (par viem) ; condensat de la présentation SD-JWT (0006,
démontré le 2026-11-20) ;
signature par une vraie passkey d'un téléphone (application, 0008).
