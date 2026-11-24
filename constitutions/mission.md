# Constitution — Système de tokénisation de téléphone reconditionné

## Préambule

Ce texte est la référence du projet. Toute spécification, décision, ligne de code ou vue
d'architecture doit s'y conformer. En cas de conflit, il prime.

Il ne contient que ce qui est **tranché et durable**. Le détail, les données datées, les
choix révisables et les questions ouvertes vivent dans les
[dossiers de décision](../docs/decisions/README.md). Il se complète de la
[pile technologique](piletechnologique.md) et de la [roadmap](roadmap.md).

## Article 1 — Raison d'être

Donner à chaque téléphone reconditionné une **identité numérique vérifiable**, qui relie
l'appareil à sa facture de vente et à ses propriétaires successifs.

Le jeton remplace la **copie papier de la facture** remise à l'acheteur. Il suit le
téléphone de main en main et permet à son détenteur de **prouver sa légitimité sans tout
révéler**.

## Article 2 — Problème adressé

- La preuve d'origine et de propriété d'un téléphone reconditionné repose sur des documents
  dispersés, qui se perdent, se falsifient ou restent chez un seul acteur.
- Un téléphone cédé de particulier à particulier arrive souvent **sans facture**.
- En cas de vol, la victime peine à fournir aux forces de l'ordre les éléments de traçage.

## Article 3 — Acteurs

| Acteur | Rôle |
|---|---|
| **Revendeur** | Relie la facture de vente au téléphone et signe l'attestation d'origine. |
| **Propriétaire** | Détient le jeton et la clé de ses données ; prouve sa légitimité. |
| **Acquéreur d'occasion** | Vérifie un téléphone avant achat et reçoit le jeton à la cession. |
| **Forces de l'ordre / PLCC** | Reçoivent les éléments de traçage d'un appareil volé. |
| **Système de tokénisation** | Émet les jetons, gère les attestations et le registre de statut. |
| **IPFS** (externe) | Stocke les attestations chiffrées. |
| **Blockchain publique** (externe) | Registre des jetons : unicité, propriété, transferts. |

Le modèle C4 ([workspace.dsl](../architechtures/workspace.dsl)) doit rester conforme à cet
article.

## Article 4 — Mission

1. **Tokéniser** : à chaque vente, le revendeur émet un jeton qui associe de façon
   infalsifiable le téléphone et une attestation d'achat qu'il signe.
2. **Rendre la preuve au propriétaire** : seul le propriétaire détient la clé de ses données
   et choisit ce qu'il révèle.
3. **Assurer la traçabilité de main en main** : à la cession, le jeton est transféré et
   l'historique suit le téléphone.
4. **Permettre de vérifier qu'un téléphone n'est pas volé** avant un achat.
5. **Coopérer avec les forces de l'ordre**, à l'initiative de la victime.
6. **Décentraliser** : les preuves survivent à la disparition de tout acteur, y compris de
   l'éditeur.

## Article 5 — Cas d'usage fondateurs

- **CU1 — Prouver sa légitimité.** Le propriétaire signe un défi aléatoire avec la clé qui
  détient le jeton, et ne révèle, s'il le faut, que les champs choisis de l'attestation.
- **CU2 — Céder un téléphone sans facture.** L'acquéreur consulte le statut du téléphone par
  son IMEI ; le vendeur prouve sa possession (CU1) ; le jeton est transféré et l'acquéreur
  hérite de l'historique. Un vendeur incapable de transférer le jeton est un signal
  d'alerte.
- **CU3 — Déclarer un vol et coopérer.** Le propriétaire déclare le vol, qui devient visible
  à toute consultation, et transmet aux forces de l'ordre les éléments de traçage par
  divulgation sélective. Sans le propriétaire, la blockchain désigne le revendeur émetteur,
  et la réquisition passe par lui, par la voie judiciaire normale.

## Article 6 — Principes directeurs

- **Vérifiabilité** : toute attestation est signée par son émetteur et vérifiable par un
  tiers.
- **Divulgation minimale** : chaque vérification révèle le strict nécessaire.
- **Décentralisation par défaut, centralisation explicite** : voir l'article 7, règle 4.
- **Protection des données personnelles** dès la conception.
- **Simplicité pour les acteurs** : la cryptographie est invisible pour l'utilisateur.

## Article 7 — Règles intangibles

1. **Aucune donnée personnelle ni IMEI** n'est publié sur la blockchain ou sur IPFS, ni en
   clair, ni sous une forme réversible sans clé secrète.
2. **Le système ne détient jamais** de clé permettant de déchiffrer une attestation.
3. **Les jetons, les transferts et les preuves de possession restent valides et
   utilisables sans l'éditeur.**
4. **Toute centralisation** fait l'objet d'une décision acceptée, limitée à une seule
   fonction, et compensée.
5. **Le jeton se rattache à la facture légale, il ne la remplace pas.**
6. **Les utilisateurs n'ont jamais à acquérir ni à manipuler de crypto-actifs.**
7. **Aucune donnée personnelle réelle** n'est traitée avant l'accomplissement des
   formalités légales du pays concerné. Jusque-là, seules des données fictives sont
   utilisées.

## Article 8 — Périmètre

**Pays pilote** : Côte d'Ivoire.

**Dans le périmètre** : émission du jeton et de l'attestation signée ; preuve de possession
et divulgation sélective (CU1) ; cession (CU2) ; déclaration de vol et consultation de
statut par IMEI (CU3).

**Hors périmètre** : réclamations SAV ; place de marché ou paiement ; preuves à divulgation
nulle de connaissance (ZK).

## Article 9 — Décisions fondatrices

Décisions acceptées qui engagent la constitution :

| Décision | Dossier |
|---|---|
| Recherche de statut par IMEI via un index HMAC à clé secrète, seule centralisation de la recherche | [0001](../docs/decisions/0001-index-imei-hmac.md) |
| Jetons ERC-721 sur Arbitrum One | [0003](../docs/decisions/0003-blockchain-arbitrum-one.md) |
| Frais sponsorisés par l'éditeur ; comptes intelligents protégés par passkey | [0004](../docs/decisions/0004-frais-sponsorises.md) |
| Registre évolutif sous timelock et multisignature de l'éditeur, gel irréversible des mises à jour au plus tard en phase 4 | [0005](../docs/decisions/0005-contrat-du-registre.md) |
| Rattachement de l'attestation à la FNE | [0009](../docs/decisions/0009-rattachement-fne.md) |
| Une conversation, un sujet, une passation | [0011](../docs/decisions/0011-une-conversation-un-sujet.md) |

## Article 10 — Amendement

- La constitution ne se modifie que par un **dossier de décision accepté** qui le demande,
  dans le même commit, préfixé `constitution:`.
- Elle ne contient ni donnée datée, ni proposition, ni question ouverte.

## Article 11 — Méthode de travail

1. Chaque conversation de travail porte sur **un seul sujet**, annoncé dès le début.
2. Elle se termine par un **prompt de passation** pour la conversation suivante, enregistré
   dans [docs/sessions/](../docs/sessions/README.md) et commité.
3. Toute décision prise en conversation est consignée dans un dossier de décision. Rien
   d'important ne reste uniquement dans la conversation.
4. Un sujet qui émerge hors du sujet courant est noté pour plus tard, pas traité.

Décision : [0011](../docs/decisions/0011-une-conversation-un-sujet.md).
