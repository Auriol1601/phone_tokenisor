# 0005 — Contrat du registre et évolutivité

- **Statut** : Proposé — **à accepter avant le premier déploiement réel** (irréversible ensuite)
- **Date** : 2026-11-09
- **Constitution** : art. 4 (mission 6)

## Contexte

Le contrat porte l'unicité, la propriété, les transferts et le statut des jetons. Un contrat
évolutif permet de corriger des bugs, mais donne à l'éditeur un pouvoir sur le registre,
ce qui contredit la mission 6.

## Décision proposée

**Conception**
- **Solidity** avec les contrats audités **OpenZeppelin** : `ERC721` et `AccessControl`.
- Données par jeton : CID IPFS de l'attestation chiffrée, `HMAC(pepper, IMEI)`, adresse du
  revendeur émetteur, statut (`actif`, `volé`, `perdu`).
- **Unicité** : un seul jeton actif par HMAC. Le contrat refuse une seconde émission.
- **Rôle `REVENDEUR`** : seules les adresses autorisées peuvent émettre. Le rôle enregistre
  aussi la clé publique de signature des attestations du revendeur.
- **Statut** : modifiable par le **détenteur du jeton** uniquement.
- **Événements** (`Emis`, `Transfere`, `StatutModifie`) : ils alimentent l'indexeur.
- Outillage : **Foundry** (tests, fuzzing, déploiement). Audit externe avant la production.

**Évolutivité**
- **Proxy UUPS**, mises à jour soumises à un **timelock** (7 jours minimum) et à une
  **multisignature** de l'éditeur : les détenteurs voient toute mise à jour à l'avance.
- **Gel** des mises à jour (renonciation au droit de mise à jour) une fois le contrat audité
  et stabilisé, au plus tard en phase 4.

## Précisions de la phase 1 (2026-11-18)

Arbitrages faits lors de l'écriture de la preuve de concept
([contracts/](../../contracts/README.md)). Ils restent proposés jusqu'à l'acceptation du
dossier.

**Statut et transferts**
- Un jeton **volé ou perdu ne peut être ni transféré ni détruit**, y compris par un
  opérateur approuvé. Le détenteur doit d'abord le repasser « actif ». Raison : un
  acquéreur ne doit jamais recevoir un jeton marqué volé, et le statut ne doit pas pouvoir
  être effacé par une destruction.
- **Toutes les transitions** entre actif, volé et perdu sont permises, par le **seul
  détenteur** (`ownerOf`, pas les opérateurs approuvés). Une transition vers le statut
  courant est refusée. Raison : seul le détenteur déclare (décision
  [0010](0010-regles-du-pilote.md)), il doit pouvoir corriger une erreur ou signaler qu'il
  a retrouvé son téléphone. Le cas d'une clé compromise n'est pas traité par le contrat.
- Le statut est conservé lors d'un transfert (qui n'est de toute façon possible qu'à
  l'état actif).

**Destruction et HMAC**
- Le détenteur peut **détruire** un jeton **actif**. Le HMAC est alors **libéré** : une
  réémission est possible, sous un nouvel identifiant.
- Raisons : corriger une émission erronée, ou retirer un téléphone détruit, sans bloquer à
  jamais l'IMEI. Le blanchiment d'un téléphone volé est empêché car un jeton volé ne peut
  pas être détruit. L'historique reste lié par le HMAC, présent dans les événements `Emis`
  et `Detruit`.
- Prix accepté : un détenteur peut rompre volontairement la chaîne d'historique en
  détruisant puis en faisant réémettre son jeton. L'indexeur doit relier les jetons
  successifs d'un même HMAC.

**Revendeurs**
- Rôle `REVENDEUR` attribué **uniquement** par `autoriserRevendeur(adresse, clé publique)` ;
  `grantRole` est refusé pour ce rôle. La perte du rôle (révocation ou renonciation) efface
  la clé. Les jetons déjà émis restent valides et désignent toujours leur revendeur.
- La clé publique est stockée en `bytes`, sans format imposé : le format dépend de la
  décision [0006](0006-attestation.md). Seule la clé courante est stockée ; l'historique
  des clés se lit dans les événements `RevendeurAutorise`.
- La liste blanche est gérée par un rôle distinct, `GESTIONNAIRE_REVENDEURS`, administrateur
  du rôle `REVENDEUR`.

**Émission**
- Unicité : un seul jeton **vivant** par HMAC, quel que soit le revendeur. HMAC nul et CID
  vide refusés.
- Identifiants séquentiels à partir de 1 ; `jetonParHmac(hmac)` donne l'identifiant
  (0 si aucun), ce qui permet au service de consultation de lire le statut directement sur
  la chaîne.
- `_mint` et non `_safeMint` : les comptes intelligents ERC-4337 n'implémentent pas tous
  `onERC721Received`.
- Convention de normalisation : le HMAC porte sur les **15 chiffres de l'IMEI en ASCII**,
  sans séparateur. `tokenURI` renvoie `ipfs://<CID>`.

**Événements** : `Emis`, `Transfere` (en plus du `Transfer` standard), `StatutModifie`,
`Detruit`, `RevendeurAutorise`, `RevendeurRevoque`.

**Évolutivité**
- La mise à jour est réservée au rôle `METTEUR_A_JOUR`, distinct de l'administration des
  rôles. Le stockage propre suit ERC-7201. Le gel (phase 4) consiste à renoncer à ce rôle.
- **Timelock et multisignature hors du périmètre de la phase 1** : ils relèvent de la
  configuration du déploiement, pas du code du contrat. Au déploiement sur Arbitrum One,
  `METTEUR_A_JOUR` et `DEFAULT_ADMIN_ROLE` seront confiés à un `TimelockController`
  (7 jours) piloté par une multisignature. Le script de déploiement refuse Arbitrum One
  tant que ce dossier n'est pas accepté.

**Coût mesuré (gaz d'exécution L2, tests Foundry)** : émission ≈ 210 000, transfert
≈ 43 000, changement de statut ≈ 10 000, destruction ≈ 49 000. Le coût réel en dollars
(qui inclut la publication des données sur Ethereum) reste à mesurer sur Arbitrum Sepolia.

**Données de test** : IMEI fictifs préfixés `00` (identifiant d'organisme réservé aux IMEI
de test, à confirmer auprès de la GSMA), chiffre de Luhn valide, pepper de test public.
Limite connue de Luhn : la transposition `09` ↔ `90` n'est pas détectée.

## Options écartées

- **Contrat non évolutif dès le départ** : plus sûr pour la mission 6, mais une faille
  découverte pendant le pilote imposerait une migration de tous les jetons.
- **Proxy sans timelock** : pouvoir immédiat de l'éditeur, contraire à la mission 6.
- **Jeton volé transférable** (le statut suivant le jeton) : un acquéreur pourrait recevoir
  un jeton volé ; rien ne justifie de céder un téléphone qu'on déclare volé.
- **Retour « volé → actif » interdit** : empêcherait la victime de corriger une erreur ou
  de signaler un téléphone retrouvé.
- **HMAC réservé à jamais après destruction** : une faute de saisie bloquerait
  définitivement l'IMEI d'un autre téléphone.
- **Pas de destruction du tout** : aucun moyen de corriger une émission erronée.

## Conséquences

- Jusqu'au gel, l'éditeur conserve un pouvoir de modification, encadré et visible.
- Le gel est un engagement de la roadmap (phase 4).
