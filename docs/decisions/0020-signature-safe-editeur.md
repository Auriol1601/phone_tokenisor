# 0020 — Signataires et procédure de signature de la Safe de l'éditeur

- **Statut** : **Accepté** le 2026-11-25
- **Date** : 2026-11-25
- **Constitution** : art. 4 (mission 6), art. 7 règles 3 et 4 ; aucun amendement
- **Surveillance** : mise en œuvre par le veilleur de [0022](0022-veilleur-et-alertes.md)

## Contexte

La décision [0005](0005-contrat-du-registre.md#conditions-du-premier-déploiement-sur-arbitrum-one)
pose une **condition 3** au premier déploiement sur Arbitrum One. Il faut trois signataires
désignés, chacun muni d'un portefeuille matériel, et une procédure de signature écrite. Cette
procédure couvre l'outil de la Safe sur Arbitrum One et l'annonce publique d'une mise à
jour.

La Safe 2 sur 3 de l'éditeur détient :
- le rôle de **proposeur et d'annulateur du timelock**, donc les mises à jour sous 7 jours ;
- la **liste blanche des revendeurs**, avec autorisation et révocation directes ;
- la **propriété du paymaster**, avec retrait des fonds et mise en jeu directs ;
- la **gestion de ses propres signataires**.

Une erreur de signature, ou une interface trompeuse, touche donc tout le registre.

**Constats du 2026-11-24 et du 2026-11-25**
1. **Les scripts audités ne savent pas signer avec un portefeuille matériel.**
   `ScriptEditeur._signerPourLaSafe` utilise `vm.sign(adresse, condensat)`, qui signe un
   condensat brut. Ledger a supprimé cette signature « à l'aveugle ». La signature typée
   `vm.signTypedData` n'est pas disponible dans Foundry 1.5.1. Avec un portefeuille
   matériel, Foundry signe une donnée typée EIP-712 ou un message EIP-191 seulement par
   `cast wallet sign --ledger` ou `--trezor`.
2. **Le piratage de Bybit** (février 2025, environ 1,5 milliard de dollars) :
   - le poste d'un développeur de Safe{Wallet} a été compromis. L'interface affichait une
     transaction légitime, mais faisait signer un `DELEGATECALL` malveillant ;
   - les signataires n'ont pas comparé ce que leur portefeuille matériel affichait avec un
     calcul indépendant.

   La leçon retenue par la profession : recalculer le condensat de la transaction Safe hors
   de l'interface, et le comparer à l'écran du portefeuille.
3. **Sourcify ne connaît plus certains contrats** dont le dépôt dit le code vérifié : les
   implémentations `0xeF87…0D28` et `0x90Da…10Ec` et le paymaster `0xFFE0…6085` de
   Sepolia. Il connaît encore le timelock et le proxy. Il faut donc relever l'état de
   vérification du code au moment de signer, pas d'après le dépôt.
4. `forge verify-contract --verifier sourcify` interroge Etherscan dans Foundry 1.5.1, et
   échoue sans clé. La commande du [README des contrats](../../contracts/README.md) ne
   fonctionne plus telle quelle.

## Options

**Outil de signature**

| Option | Pour | Contre |
|---|---|---|
| Interface **Safe{Wallet}** seule | Simple pour un non-développeur ; décode la transaction ; collecte les signatures | Dépend des services de Safe (interface, service de transactions) ; scénario Bybit ; ne survit pas forcément à Safe ni à l'éditeur |
| **Outil autonome** seul (`cast` et portefeuille matériel) | Aucune dépendance aux services de Safe ; un fichier lisible par tous | Ligne de commande pour chaque opération, plus exigeant pour un signataire non développeur |
| **Deux voies** : Safe{Wallet} au quotidien, outil autonome pour le contrôle indépendant et en secours | Simplicité au quotidien ; contrôle hors interface ; continuité sans Safe ni éditeur | Deux procédures à maintenir et à répéter |
| Modifier les scripts audités pour accepter des signatures collectées | Une seule chaîne d'outils | Nouvelle version candidate (`rc2`) pour un gain nul : l'outil autonome couvre le besoin |
| CLI Python de Safe, ou Safe{Wallet} et son service hébergés par l'éditeur | Outils officiels | Dépendances lourdes ; l'hébergement ne survit pas à l'éditeur |

**Annonce d'une mise à jour** : avis dans le dépôt public et sur le site sous 24 h ; avis
48 h avant la programmation (9 jours de visibilité en tout) ; aucune annonce, l'événement
sur la chaîne suffisant.

**Répartition des signataires** :
- deux internes sur deux sites, plus un signataire extérieur à l'équipe opérationnelle ;
- trois internes ;
- les mêmes, mais nommés dans le dépôt.

**Urgence** :
- 24 h, deux signataires toujours joignables ;
- 72 h, sans astreinte ;
- 4 h, sous astreinte.

**Portefeuilles** :
- un seul modèle : procédure unique ;
- deux fabricants : une faille d'un fabricant ne touche pas les trois signataires ;
- trois fabricants : `cast` ne prend en charge que Ledger et Trezor, donc la voie autonome
  ne serait pas possible pour tous.

## Décision

Choix de l'utilisateur : toutes les recommandations.

### 1. Signataires

| Rôle | Profil | Implantation |
|---|---|---|
| **S1** | membre de l'équipe de l'éditeur | site A |
| **S2** | membre de l'équipe de l'éditeur | site B : ni le même bureau ni le même domicile que S1 |
| **S3** | personne de confiance **extérieure à l'équipe opérationnelle** : un dirigeant non technique, ou un tiers lié par contrat (confidentialité, disponibilité, restitution) | site C, ou B s'il le faut, jamais A |

- **Séparation** :
  - aucun signataire ne détient la clé de déploiement ni la clé de sponsoring (0005) ;
  - au plus un signataire administre les services hors chaîne : sponsoring, consultation,
    jetons d'API.
- **Pas de noms dans le dépôt**. Le dépôt et les documents publics ne citent que S1, S2 et
  S3. Les adresses des signataires, elles, sont publiques par nature (`getOwners`).
- **Registre nominatif hors dépôt**, tenu par la direction de l'éditeur, avec une copie
  scellée chez le juriste. Il contient pour chaque signataire :
  - le nom et l'adresse publique ;
  - le fabricant, le modèle et le numéro de série du portefeuille ;
  - la date de remise ;
  - le lieu de conservation de la phrase de récupération, décrit sans la phrase ;
  - les moyens de contact d'urgence.
- **Désignation par écrit** par la direction de l'éditeur. Le signataire signe la **charte**
  de la [procédure](../exploitation/procedure-signature-safe.md#charte-du-signataire).
- Aucune désignation ni aucun achat ne se fait sans l'accord de l'utilisateur.

### 2. Portefeuilles matériels

- **Deux fabricants**, tous deux pris en charge par Safe{Wallet} et par `cast` :
  - **Ledger** (gamme actuelle, application Ethereum à jour) ;
  - **Trezor** (Safe 3 ou Safe 5).

  Trois portefeuilles, répartis 2 et 1. Le modèle exact est consigné dans le registre hors
  dépôt.
- **Exigences** :
  - écran sécurisé ;
  - affichage des condensats d'une signature EIP-712 (*domain hash*, *message hash*) ou du
    message signé ;
  - achat **directement chez le fabricant**, emballage scellé ;
  - initialisation par le signataire lui-même ;
  - code PIN ;
  - phrase de récupération de 24 mots, **jamais numérisée** (ni photo, ni fichier, ni
    nuage), sur papier ou métal, rangée ailleurs que le portefeuille ;
  - le compte utilisé est la première adresse du chemin standard, et ne sert à rien
    d'autre.
- **Première cérémonie sur Arbitrum Sepolia**, avant toute opération sur Arbitrum One.
  Chaque portefeuille signe en mode EIP-712 et en mode message, par Safe{Wallet} et par
  l'outil autonome. Un modèle qui échoue en mode EIP-712 avec `cast` signe en mode message.

### 3. Outil de signature : deux voies

**Voie courante : Safe{Wallet}** (`app.safe.global`). Elle sert à proposer, à collecter les
signatures et à exécuter. Contraintes :
- une seule transaction par lot : jamais de `MultiSend` ni de `DELEGATECALL` ;
- champs de remboursement nuls ;
- nonce attendu.

**Contrôle indépendant obligatoire avant chaque signature**, sur l'une ou l'autre voie :
- le signataire passe le fichier de l'opération à
  [`operation_safe.py verifier`](../../contracts/script/operation_safe.py). L'outil :
  - recalcule les condensats sans Safe ;
  - les compare à `getTransactionHash` de la Safe sur la chaîne ;
  - décode l'appel et contrôle l'état de la chaîne ;
- **trois affichages doivent concorder** :
  - le résultat de l'outil ;
  - Safe{Wallet}, s'il est utilisé ;
  - l'**écran du portefeuille** ;
- toute différence arrête l'opération et vaut alerte ;
- l'outil tourne de préférence sur un autre poste que le navigateur de Safe{Wallet}.

**Voie autonome** : `operation_safe.py preparer`, `signer` (`cast wallet sign --ledger` ou
`--trezor`), puis `executer`.
- Aucun service de Safe n'intervient. Les signatures circulent dans le fichier de
  l'opération, des données publiques.
- Elle sert si Safe{Wallet} est indisponible ou suspect, au choix d'un signataire, et pour
  tout successeur de l'éditeur.
- Elle est **répétée** sur Arbitrum Sepolia (§ 10).

**Mode de signature** :
- **EIP-712** par défaut : même affichage que Safe{Wallet} ;
- **message** (EIP-191, signature `eth_sign` de la Safe) en repli. Le portefeuille
  affiche alors le `safeTxHash` lui-même.

**Relais** : n'importe quelle adresse munie d'un peu d'ETH. Par défaut, une adresse de
relais de l'éditeur, sans aucun rôle et distincte de la clé de sponsoring. Un signataire
peut aussi exécuter.

**Scripts audités inchangés.** `ScriptEditeur`, `MiseAJourGouvernee` et `DeployerGouverne`
gardent leur rôle :
- signature par keystores sur le testnet ;
- déploiement réel ;
- logique de référence.

L'outil reproduit `Gouvernance.donneesMiseAJour`, `Gouvernance.selMiseAJour` et le
condensat Safe ; `autotest` le vérifie contre les vecteurs de Sepolia. Pas de nouvelle
version candidate (0019). L'outil est **hors du périmètre audité** et le
[dossier pour l'auditeur](../audit/registre/dossier-auditeur.md) le signale.

**Publication du code d'une implémentation** :
[`publier_sourcify.py`](../../contracts/script/publier_sourcify.py) soumet l'entrée JSON
standard du compilateur à l'API v2 de Sourcify, qui transmet aussi à Arbiscan.

### 4. Procédure par type d'opération

| Opération | Appel | Délai sur la chaîne | Déclencheur | Contrôles propres | Publicité |
|---|---|---|---|---|---|
| Autoriser un revendeur | `autoriserRevendeur` (registre) | aucun | dossier du revendeur ([0010](0010-regles-du-pilote.md)) : contrat, adresse et clé publique remises par un canal authentifié | clé publique et adresse identiques au dossier ; clé P-256 non compressée ; adresse étrangère à l'éditeur | événement `RevendeurAutorise` ; liste publique des revendeurs pilotes |
| Révoquer un revendeur | `revoquerRevendeur` (registre) | aucun | fin de contrat, ou compromission : **urgence** | l'adresse est revendeur | événement ; jeton d'API coupé d'abord ([0014](0014-emission-authentifiee-et-scenario.md)) |
| Programmer une mise à jour | `schedule(upgradeToAndCall)` (timelock) | **7 jours** | correctif ou évolution | étapes 1 à 4 de [0005](0005-contrat-du-registre.md#procédure-dune-mise-à-jour) ; contrôles de l'implémentation (§ 5) | **annonce sous 24 h** (§ 6) |
| Exécuter une mise à jour échue | `execute` (timelock) | après le délai | n'importe qui | `operation_safe.py examiner` puis `executer-timelock` | événement `CallExecuted` |
| Annuler une opération | `cancel` (timelock) | aucun | alerte d'un signataire ou d'un tiers ; opération inconnue ou non annoncée : **urgence** | l'opération est en attente | avis public |
| Retirer des fonds du paymaster, mettre en jeu | `retirer`, `ajouterMise`, `debloquerMise`, `retirerMise` | aucun | trésorerie | destination = l'adresse de trésorerie du registre hors dépôt ; montant ≤ dépôt | aucune |
| Remplacer un signataire | `swapOwner` (Safe) | aucun | départ, perte, compromission (§ 8) | sortant signataire, entrant nouveau, ni déploiement ni sponsoring | avis public ; événements `RemovedOwner` et `AddedOwner` |
| Changer le délai, changer de gestionnaire des revendeurs, geler | opération du timelock | 7 jours | nouveau dossier, ou phase 4 pour le gel | décodés et signalés par l'outil ; préparation à ajouter avec leur dossier | annonce ; **30 jours avant** pour le gel (0005) |

Le seuil (2 sur 3) et le nombre de signataires ne changent que par un nouveau dossier.

### 5. Contrôles avant signature

L'outil les fait tous. Le signataire lit le résultat et refuse en cas de `REFUS`. Toute
`ALERTE` est levée par écrit.

1. **Demande écrite** reçue par le canal convenu, qui décrit l'opération en clair. Le
   décodage de l'outil dit la même chose.
2. **Réseau** attendu ; **Safe** du déploiement ; **nonce** attendu.
3. Appel simple (**jamais `DELEGATECALL`**), sans ETH envoyé, sans remboursement de gaz.
4. **Condensats** : le calcul indépendant est égal à celui de la Safe sur la chaîne, au
   fichier et à l'écran du portefeuille.
5. **Cible** : le contrat attendu pour la fonction appelée, et aucun appel inconnu.
6. Pour une mise à jour :
   - implémentation présente et UUPS (`proxiableUUID`) ;
   - `METTEUR_A_JOUR` toujours **auto-administré**, sinon refus : le gel deviendrait
     réversible ;
   - ni l'implémentation actuelle ni une **implémentation antérieure** ;
   - code vérifié sur **Sourcify** et sur Arbiscan ;
   - sel du projet, sans prédécesseur, délai égal au minimum ;
   - résultat de `CompatibiliteMiseAJour` et différence de code, joints par le proposeur.
7. Pour une annulation : l'opération visée est en attente, et son contenu est affiché.
8. Pour un remplacement de signataire : prédécesseur correct dans la liste de la Safe, et
   entrant hors des adresses interdites.

### 6. Annonce publique d'une mise à jour

- **Canal** :
  - un avis daté dans le dépôt public, sous [docs/annonces/](../annonces/README.md) ;
  - le même avis sur le site de l'éditeur ;
  - les revendeurs pilotes sont prévenus directement.
- **Délai** : dans les **24 h** suivant la programmation. L'avis peut précéder la
  programmation, sauf pour un correctif de sécurité. Celui-ci est annoncé au moment de la
  programmation, sans détail exploitable avant l'exécution.
- **Contenu** (modèle dans [docs/annonces/](../annonces/README.md)) :
  - réseau, registre, identifiant de l'opération, transaction de programmation ;
  - échéance en UTC ;
  - implémentation actuelle et implémentation visée, avec les liens vers le code vérifié ;
  - étiquette git et différence de code ;
  - raison de la mise à jour ;
  - rapport d'audit ou revue de la différence, quand il y en a ;
  - commande de vérification par tous :
    `python -I script/operation_safe.py examiner <id>` ;
  - contact d'alerte.
- Une opération programmée **sans annonce dans les 24 h** est réputée suspecte : tout
  signataire en demande l'annulation (§ 7).

### 7. Urgence

- **Engagement** : deux signatures en moins de **24 h** pour :
  - révoquer un revendeur compromis ;
  - annuler une opération suspecte ;
  - remplacer un signataire compromis.
- **Disponibilité** :
  - chaque signataire garde son portefeuille accessible et annonce ses absences ;
  - deux signataires ne s'absentent pas en même temps sans plan, par exemple un portefeuille
    emporté ou un remplaçant désigné à l'avance.
- **Avant la chaîne** : la coupure du jeton d'API d'un revendeur compromis se fait **dans
  l'heure**, hors chaîne (0014). Elle prive le revendeur du HMAC, donc de toute émission.
- **Règle d'annulation** : toute opération programmée qu'un signataire ne reconnaît pas,
  qui échoue à un contrôle du § 5 ou qui n'est pas annoncée est **annulée**. On la
  reprogramme ensuite, si elle était légitime.
- **Exercice chaque trimestre** sur Arbitrum Sepolia : programmer, examiner, puis annuler
  une mise à jour suspecte ; révoquer un revendeur fictif. Aussi à chaque changement de
  signataire.

### 8. Perte ou compromission d'un signataire

| Situation | Réponse | Délai |
|---|---|---|
| Portefeuille perdu ou cassé, phrase intacte, PIN non divulgué | restauration de la phrase sur un portefeuille neuf (même adresse). Remplacement par `swapOwner` en cas de doute | 7 jours |
| Phrase perdue (portefeuille encore utilisable) | nouvelle adresse sur un portefeuille neuf, puis `swapOwner`, signé par l'ancien et un autre signataire | 7 jours |
| Portefeuille **et** phrase perdus, départ, décès, empêchement durable | `swapOwner` signé par les deux autres | 7 jours |
| **Compromission** : phrase exposée, appareil saisi avec son PIN, signature non reconnue, pression sur le signataire | `swapOwner` par les deux autres ; examen de l'historique de la Safe ; annulation de toute opération en attente non reconnue | **24 h** |
| Deux signataires compromis | limite assumée de 0005 : alerte publique par le troisième ; coupure des jetons d'API ; le délai de 7 jours protège encore le registre, mais pas la liste blanche, les fonds du paymaster ni les signataires | aussitôt |

- Le remplacement se fait **par la Safe elle-même** (`swapOwner`, 2 signatures), sans
  timelock. Il fait l'objet d'un avis public.
- Le nouveau signataire suit la désignation du § 1 et la première cérémonie du § 2.
- `deployments/<chainId>.json` et le registre hors dépôt sont mis à jour.

### 9. Archivage

Les fichiers d'opération exécutés sont des données publiques : réseau, appel, condensats,
signatures, transaction. Ils sont **commités** dans `contracts/deployments/operations-<chainId>/`,
un fichier par nonce de la Safe.

### 10. Répétition sur Arbitrum Sepolia (2026-11-25)

Cette répétition utilise les keystores de test hors dépôt à la place des portefeuilles
matériels. Les signatures EIP-712 et message sont mélangées, le relais n'a aucun rôle, et
aucun service de Safe n'intervient. Fichiers :
[deployments/repetition-signature-421614/](../../contracts/deployments/repetition-signature-421614/README.md).

| Nonce | Opération | Signataires (mode) | Transaction |
|--:|---|---|---|
| — | implémentation candidate `0x49FD…15a9` (code de `registre-audit-rc1`) déployée, publiée sur Sourcify (`exact_match`), stockage contrôlé (`CompatibiliteMiseAJour`, 2 tests) | — | `0x8cd4…60e2` |
| 5 | programmation de la mise à jour (délai de 5 min) | S1 (EIP-712), S2 (message) | `0x4dab…b222` |
| 6 | **exercice** : mise à jour suspecte vers l'implémentation antérieure `0xeF87…0D28` | S1, S3 | `0x0586…48d9` |
| — | `examiner` : **refus** (`METTEUR_A_JOUR` non auto-administré, le gel serait réversible), alertes « implémentation antérieure » et « code non vérifié sur Sourcify » | — | lecture |
| 7 | **annulation** 3 minutes avant l'échéance | S2, S3 | `0x9baa…be18` |
| — | exécution de la mise à jour échue par le relais (`executer-timelock`) ; implémentation `0x49FD…15a9` | aucun | `0x6398…257f` |
| 8 | autorisation d'un revendeur fictif | S1, S3 | `0x824f…d360` |
| 9 | révocation du revendeur fictif | S2 (message), S1 | `0xcefa…0f81` |
| 10 | retrait de 0,0001 ETH du paymaster | S3, S2 | `0xc690…ff98` |
| 11 | remplacement de S3 par un keystore S4 | S1, S2 | `0xad8c…75bb` |
| — | signature de l'ancien S3 refusée par l'outil (« n'est pas signataire ») | — | — |
| 12 | rétablissement de S3, signé par **S4** et S1 (message) | S4, S1 | `0x9d42…6aa4` |

Contrôles complémentaires :
- `autotest` passe : données, sel et identifiant de la mise à jour du 2026-11-20 ; trois
  condensats Safe égaux à `getTransactionHash` ; événement retrouvé et décodé ;
- trois fichiers falsifiés après signature sont **refusés** à la vérification comme à
  l'exécution :
  - données changées ;
  - `DELEGATECALL` ;
  - données changées et condensats effacés : rejet par la vérification des signatures ;
- la suite Foundry passe, copie d'Arbitrum One comprise : **136 tests**.

La voie Safe{Wallet} et les portefeuilles matériels ne sont **pas** répétés : ni matériel
ni signataires désignés. Ce sera la première cérémonie (§ 2).

## Conséquences

- **Condition 3 de 0005 : procédure écrite et répétée.** Restent, sur accord de
  l'utilisateur :
  1. la désignation de S1, S2 et S3, et le registre hors dépôt ;
  2. l'achat des trois portefeuilles ;
  3. la première cérémonie sur Arbitrum Sepolia. Les adresses matérielles remplacent les
     keystores de test, par `swapOwner`, sur la Safe de Sepolia.

  La condition est remplie à l'issue de la cérémonie, ce qu'un nouveau commit constate.
- La [procédure du signataire](../exploitation/procedure-signature-safe.md) est le document
  de travail des signataires. Elle se met à jour sans nouveau dossier, tant qu'elle reste
  dans le cadre de celui-ci.
- Aucune centralisation nouvelle. L'outil autonome **réduit** une dépendance : sans Safe ni
  éditeur, un successeur prépare, vérifie, signe et exécute avec Foundry seul. Toute
  personne peut examiner une mise à jour programmée (art. 7 règle 4 : compensation par la
  visibilité).
- Les implémentations antérieures et le paymaster de Sepolia ne sont plus vérifiés sur
  Sourcify. Leur republication est un sujet à part.

**Prix accepté**
- Deux voies à tenir à jour, et un exercice chaque trimestre.
- La voie courante dépend encore de l'interface de Safe. Le contrôle indépendant compense
  ce risque, et la voie autonome le remplace.
- La signature EIP-712 d'un Trezor par `cast` n'est pas confirmée ; le mode message sert
  de repli.
- Un fabricant porte deux des trois portefeuilles. Sa faille seule donnerait le seuil :
  risque résiduel, couvert par le délai pour les mises à jour seulement.
- L'outil n'est pas audité. Il ne signe pas à la place du signataire, et ses contrôles se
  recoupent avec Safe{Wallet} et l'écran du portefeuille.

## Sources

- Foundry, signature par portefeuille matériel :
  <https://www.getfoundry.sh/reference/cast/wallet/sign> ;
  <https://getfoundry.sh/guides/best-practices/key-management> ; demande de
  `vm.signTypedData` liée au retrait de la signature à l'aveugle par Ledger (dépôt
  foundry-rs/foundry, PR 10330).
- Bybit : NCC Group, *In-depth technical analysis of the Bybit hack*,
  <https://www.nccgroup.com/research/in-depth-technical-analysis-of-the-bybit-hack/> ;
  a16z crypto, <https://www.a16zcrypto.com/posts/article/bybit-hack-lessons> ;
  Ledger, <https://www.ledger.com/blog-learning-from-the-bybit-safe-attack>.
- Trezor, EIP-712 : <https://docs.trezor.io/trezor-suite/packages/connect/methods/ethereumSignTypedData.html>.
- Sourcify, API v2 (l'API v1 est arrêtée depuis le 2026-07-07) :
  <https://docs.sourcify.dev/docs/api/>.
- Safe v1.4.1 : `getTransactionHash`, `execTransaction` (signatures `v` = 27/28 et
  `eth_sign` `v` > 30), `swapOwner`. Code vérifié aux adresses du
  [dossier pour l'auditeur](../audit/registre/dossier-auditeur.md#7-hypothèses-sur-les-contrats-tiers).
- Relevés sur la chaîne : `contracts/deployments/repetition-signature-421614/`.
