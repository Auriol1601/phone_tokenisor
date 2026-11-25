# 0022 — Surveillance et alertes de l'éditeur : un veilleur minimal

- **Statut** : **Accepté** le 2026-11-25
- **Date** : 2026-11-25
- **Constitution** : art. 7 règles 3 et 4 ; pile technologique, règles de choix ; aucun
  amendement
- **Met en œuvre** : la surveillance demandée par [0020](0020-signature-safe-editeur.md)
  (§ 6 annonce sous 24 h, § 7 urgence, § 8 signataires) et par
  [0021](0021-cle-de-sponsoring-en-coffre.md) (§ 4 dépôt, § 5 surveillance, § 7
  compromission)

## Contexte

Les décisions 0020 et 0021 reposent sur une surveillance que personne n'assurait encore :
- une opération programmée dans le timelock **sans avis public sous 24 h** est réputée
  suspecte et doit être annulée avant son échéance (0020 § 6 et § 7). Encore faut-il la
  voir ;
- un **changement de signataire** de la Safe n'a aucun délai sur la chaîne (0020 § 8) ;
- une **dépense du paymaster sans ligne « signee »** au journal du service de sponsoring
  signifie que la clé de sponsoring signe hors du service : c'est une compromission, à
  traiter dans l'heure (0021 § 5 et § 7) ;
- le **dépôt du paymaster** déclenche une alerte à 50 % du dépôt cible et un
  réapprovisionnement par la Safe à 25 % (0021 § 4). L'outil de la Safe ne savait pas
  préparer ce réapprovisionnement.

Les dossiers renvoyaient à « l'indexeur ou une tâche planifiée, à mettre en place avec les
services » ([0008](0008-services-et-applications.md), toujours « Proposé »).

**Contraintes**
- La surveillance ne donne **aucun pouvoir** sur les jetons (art. 7 règles 3 et 4). Elle ne
  doit pas non plus en donner sur la Safe, le timelock ou le paymaster.
- Le périmètre audité (`registre-audit-rc1`, [0019](0019-preparation-audit-registre.md))
  ne change pas.
- Données fictives seulement. Aucun service d'alerte ni compte cloud n'est ouvert sans
  l'accord de l'utilisateur.

### Constats (2026-11-25)

- **Le journal du service de sponsoring n'enregistrait pas le `userOpHash`.** Le
  rapprochement n'était possible que par compte et par fenêtre de temps, ambigu si un
  compte fait plusieurs opérations dans la même fenêtre. Or le `userOpHash` de la
  version 0.7 du point d'entrée couvre tout `paymasterAndData`, signature du service
  comprise, mais pas la signature du compte. **Le service le connaît donc dès qu'il
  signe.** C'est la valeur que le point d'entrée publie dans `UserOperationEvent`.
- **La Safe de l'éditeur est une Safe L2** (v1.4.1). Chaque exécution publie
  `SafeMultiSigTransaction`, avec la cible, la valeur, les données et le type d'appel.
  Le veilleur décode donc chaque transaction de la Safe sans relire la transaction
  elle-même.
- **Le nœud public d'Arbitrum Sepolia limite `eth_getLogs` à 100 000 blocs** dès qu'un
  filtre porte plusieurs valeurs par position. C'est environ 7 heures de blocs : sans
  effet sur un cycle de 5 minutes (environ 1 200 blocs), mais la première lecture de
  l'historique se fait par tranches.
- `operation_safe.py` refusait toute transaction qui envoie de l'ETH. C'est la bonne
  règle, sauf pour `deposer()`, qui est payable.

## Options

**Forme du veilleur**

| Option | Pour | Contre |
|---|---|---|
| **Veilleur minimal sans base** (TypeScript, viem) | Petit, lisible, sans base de données ; état réduit à un cache reconstructible ; même pile que les services | Pas d'historique interrogeable ; relecture de la chaîne si l'état est perdu |
| Indexeur complet de 0008 (PostgreSQL) | Servira l'API et les applications | Lourd ; engage 0008 avant les applications |
| Script Python et `cast`, comme `operation_safe.py` | Outillage déjà connu des signataires | Peu adapté à un service permanent qui envoie des courriels |

**Canal d'alerte** : courriel et fichier ; messagerie d'équipe (webhook) ; les deux ; page
publique.

**Fréquence et conservation** : toutes les 5 minutes ou toutes les heures (minimum de 0021
§ 5) ; conservation de 3 ans (comme les journaux de 0016) ou d'un an.

**Annonce publique** : contrôlée seulement ; automatique ; brouillon automatique relu par
un humain.

## Décision

Choix de l'utilisateur : toutes les recommandations, en une seule série de questions.

### 1. Un veilleur minimal, sans pouvoir

[services/veilleur/](../../services/veilleur/README.md), en TypeScript (Node.js, viem),
dans un conteneur. Il est hébergé avec les autres services de
[0016](0016-donnees-personnelles-du-pilote.md).

- **Aucune clé** : nœud en lecture seule, journal du sponsoring monté en lecture seule. Il ne
  signe rien, n'annule rien, ne bloque rien. Il ne peut qu'**écrire et prévenir**.
- **Pas de base de données.** Son état (curseur de bloc, opérations suivies, alertes déjà
  envoyées, file des courriels) tient dans un fichier JSON. Ce n'est **qu'un cache** :
  supprimé, il est reconstruit par une relecture de la chaîne depuis le début de la
  gouvernance.
- **Référence** : le fichier de déploiement du réseau (`contracts/deployments/<chainId>.json`) :
  - signataires et seuil de la Safe ;
  - délai du timelock ;
  - implémentation du registre ;
  - paymaster et sa clé ;
  - **dépôt cible** (`depotCiblePaymaster`, nouvelle clé).

  Il est relu à chaque cycle. Après un changement décidé (mise à jour, remplacement d'un
  signataire), c'est le **commit qui met à jour la référence** qui lève l'alerte.
- **Instance publique possible** : sans journal du sponsoring, le veilleur surveille la
  gouvernance et le dépôt à partir de la chaîne et des avis publics seulement. Tout tiers
  peut le faire tourner depuis le dépôt public : S3, un auditeur, un successeur de
  l'éditeur.
- **0008 reste « Proposé »** : le veilleur ne préjuge pas de l'indexeur. Un indexeur futur
  pourra reprendre ses règles ([src/regles.ts](../../services/veilleur/src/regles.ts)),
  qui ne font aucune entrée ni sortie.

### 2. Ce qui est surveillé

Deux sortes de constats :
- un **événement** est envoyé une fois ;
- une **condition** est rappelée toutes les 24 h tant qu'elle dure, et sa **levée** est
  annoncée.

| Surveillance | Source | Niveau | Destinataires | Que faire |
|---|---|---|---|---|
| Opération programmée (`CallScheduled`) | timelock | avertissement | tous | `operation_safe.py examiner <id>` ; si elle n'est pas reconnue : fiche « Mise à jour suspecte » |
| **Opération non annoncée** après le délai d'annonce (24 h) | timelock et avis publics | **critique** (condition) | tous | Fiche « Mise à jour suspecte » : annuler avant l'échéance (0020 § 7) |
| Opération annulée (`Cancelled`), puis annulation sans avis après 24 h | timelock et avis | avertissement, puis condition | tous | Publier l'avis d'annulation (0020 § 4) |
| Opération exécutée **sans annonce** (`CallExecuted`) | timelock et avis | **critique** | tous | Compromission (0020 § 8) |
| Délai du timelock, rôles du timelock ou du registre (hors `REVENDEUR`) | événements, état | **critique** | tous | Compromission (0020 § 8) |
| **Signataire ajouté ou retiré**, seuil changé | Safe : événements, et état comparé à la référence | **critique** (événement et condition) | tous | Si le changement n'est pas décidé : compromission (0020 § 8). S'il l'est : mettre à jour la référence et publier l'avis |
| Module, garde, gestionnaire de repli, exécution par module | Safe | **critique** | tous | Jamais prévu par la procédure : compromission |
| Transaction de la Safe **hors procédure** (`DELEGATECALL`, appel inconnu ou non prévu par 0020 § 4) | `SafeMultiSigTransaction` | **critique** | tous | Compromission |
| Transaction de la Safe prévue | `SafeMultiSigTransaction` | info | journal et bilan | — |
| Implémentation du registre différente de la référence | état | **critique** (condition) | tous | Après une mise à jour annoncée et exécutée : mettre à jour la référence |
| Paymaster : propriétaire autre que la Safe, clé différente de la référence | état | **critique** (condition) | tous | Compromission |
| **Dépense du paymaster sans ligne « signee »** au journal | `UserOperationEvent` et journal | **critique** | tous | **0021 § 7 : dans l'heure**, arrêt du service, retrait de tout le dépôt par la Safe en urgence, puis rotation |
| Dépense rapprochée | idem | info | journal et bilan | — |
| Retrait du dépôt (`Withdrawn`) | point d'entrée | avertissement | tous | Vérifier qu'il était décidé |
| **Dépôt sous 50 %** du dépôt cible | état | avertissement (condition) | exploitation | Préparer le réapprovisionnement |
| **Dépôt sous 25 %** | état | avertissement (condition) | tous | `operation_safe.py preparer alimenter-paymaster complement`, deux signatures |
| Paymaster précédent encore approvisionné | état | avertissement (condition) | tous | `retirer-fonds <trésorerie> tout <paymaster précédent>` (0021 § 6) |
| Alertes du journal du sponsoring (compte bloqué, quota d'un revendeur, budget atteint) | journal | avertissement | exploitation | 0021 § 3 : examiner, débloquer ou suspendre le revendeur |
| Budget journalier consommé à plus de 80 % | journal | avertissement (condition) | exploitation | Rechercher un abus réparti avant de relever le budget |
| Service de sponsoring indisponible, ou servant un autre paymaster | `GET /sante` | avertissement, ou critique | exploitation, ou tous | Mode de repli en attendant ; redémarrer ou corriger la configuration |
| Lecture impossible (3 cycles de suite) ; avis ou journal illisibles ; événement non décodé | veilleur | avertissement (condition) | exploitation | Réparer le veilleur : il ne voit plus rien |

**Pas de réponse automatique.** Même devant une dépense hors journal, le veilleur ne coupe
pas le service et ne prépare aucune transaction. Il donnerait sinon un pouvoir à une
machine, et une fausse alerte deviendrait un arrêt du sponsoring. Les fiches réflexes
restent humaines.

### 3. Seuils et rythme

| Grandeur | Valeur |
|---|---|
| Lecture | **toutes les 5 minutes**, 20 blocs de confirmation (environ 5 s sur Arbitrum) |
| Délai d'annonce | **24 h** après la programmation ; non exigé pour les opérations programmées avant le 2026-11-25 (avant la règle de 0020) |
| Dépôt | alerte sous **50 %**, réapprovisionnement sous **25 %** du dépôt cible (0021 § 4) |
| Budget journalier | avertissement au-delà de **80 %** du budget (25 % du dépôt cible par 24 h) |
| Rappel d'une condition | toutes les **24 h** |
| Lecture impossible | alerte après **3** échecs de suite (15 minutes) |
| Bilan quotidien | **06:00 UTC**, à tous les destinataires |

Un changement de signataire n'a aucun délai sur la chaîne : c'est la raison du rythme de
5 minutes. Le coût de lecture reste négligeable : environ 30 requêtes par cycle sur un nœud
public.

### 4. Canal d'alerte et destinataires

- **Courriel SMTP**, un standard ouvert, chez un fournisseur remplaçable :
  - TLS obligatoire : TLS dès la connexion, ou `STARTTLS` exigé ;
  - sans chiffrement, seulement vers un serveur local d'essai ;
  - client écrit sur la bibliothèque standard de Node, sans dépendance.

  Le serveur SMTP de production (fournisseur, compte) est choisi avec l'hébergement de
  0016, **sur accord de l'utilisateur**.
- **Destinataires** :

  | Groupe | Qui | Reçoit |
  |---|---|---|
  | **Signataires** | S1, S2 et **S3**, extérieur à l'équipe | tout ce qui touche la gouvernance et le dépôt sous 25 % |
  | **Exploitation** | l'exploitant des services | tout, sauf l'info |

  Chacun reçoit **un seul courriel par cycle**, les plus graves d'abord. Un signataire qui
  est aussi exploitant reçoit l'union des deux groupes, sans doublon.
- **Les adresses ne sont pas dans le dépôt** : ce sont des données personnelles. Elles sont
  configurées dans l'environnement du service, comme le registre nominatif de 0020 § 1.
- **Bilan quotidien** à tous : état du dépôt, conditions en cours, opérations en attente,
  dépenses rapprochées. **Son absence signale un veilleur arrêté.** Chaque signataire qui
  ne reçoit pas le bilan du jour le signale.
- Pourquoi S3 reçoit les critiques : deux signataires internes compromis ne peuvent pas
  faire taire l'alerte sans arrêter le veilleur. Le bilan manquant le trahirait alors.
- Chaque courriel rappelle que le veilleur ne détient aucune clé. **On ne signe jamais sur
  la foi d'un courriel** : on vérifie avec `operation_safe.py` et l'écran du portefeuille
  (0020 § 3). Un faux courriel d'alerte ne peut donc pas faire signer.
- **Journal des alertes** : une ligne JSON par constat émis, rappel et levée compris, un
  fichier par mois (`alertes-AAAA-MM.jsonl`). Il ne contient que des données publiques :
  adresses, transactions, identifiants d'opérations. Il est **conservé 36 mois**, comme
  les journaux de 0016 ; les fichiers plus anciens sont supprimés par le veilleur.

### 5. Annonce publique : contrôlée, jamais automatique

- Le veilleur **ne publie rien**. Une annonce automatique « annoncerait » aussi une
  opération malveillante, et la règle des 24 h ne détecterait plus rien.
- Il cherche l'**identifiant de l'opération** dans les avis publiés :
  - le dossier [docs/annonces/](../annonces/README.md) d'une copie du dépôt public ;
  - ou la page des avis du site de l'éditeur, par son URL.
- Son alerte de programmation donne les éléments de l'avis : identifiant, appel décodé,
  échéance, transaction, commande `examiner`. L'avis reste rédigé par le proposeur et relu
  par un autre signataire (0020 § 6).
- **Limite assumée** : un avis qui cite l'identifiant suffit au veilleur, qui ne juge pas
  de son contenu. Un avis d'annulation et l'avis de la programmation annulée citent le même
  identifiant : le veilleur ne les distingue pas. La relecture reste humaine.

### 6. Rapprochement de la dépense du paymaster

- Le service de sponsoring inscrit désormais le **`userOpHash`** dans chaque ligne
  « signee ». Il le calcule comme `EntryPoint.getUserOpHash` v0.7. Un test le compare au
  calcul indépendant de viem (`getUserOperationHash`). Le service est hors du périmètre
  audité.
- Chaque `UserOperationEvent` payé par le paymaster en service **ou par le précédent** est
  rapproché d'une ligne « signee » :
  1. par son `userOpHash` ;
  2. à défaut, pour les lignes antérieures à ce changement, par une **fenêtre** : même
     compte, ligne écrite avant l'opération, signature encore valide au bloc, coût réel au
     plus égal au coût maximal signé, ligne non déjà utilisée.
- Une dépense sans ligne est **critique**, avec la fiche de 0021 § 7.
- Une ligne « signee » sans dépense est normale : l'utilisateur n'a pas soumis son
  opération, ou la signature a expiré.

### 7. Réapprovisionnement par la Safe : `alimenter-paymaster`

[`operation_safe.py`](../../contracts/script/operation_safe.py) :

```sh
python -I script/operation_safe.py preparer alimenter-paymaster complement   # jusqu'au dépôt cible
python -I script/operation_safe.py preparer alimenter-paymaster <montant en wei>
```

- **Seule exception** à la règle « la Safe n'envoie pas d'ETH » : un appel `deposer()`
  exact (4 octets, sans données) au **paymaster en service**. Un envoi d'ETH avec tout
  autre appel, vers l'ancien paymaster, ou avec des données ajoutées, est refusé.
- **Contrôles** :
  - montant non nul ;
  - **solde de la Safe suffisant** ;
  - dépôt avant et après, comparé au **dépôt cible** de la référence. Le dépasser lève
    une alerte : la perte maximale en cas de compromission de la clé est le dépôt
    (0021 § 4).
- Les fonds viennent de la trésorerie de l'éditeur. Ils sont envoyés à la Safe, puis la
  Safe alimente le paymaster : `deposer()` est ouvert à tous, mais les fonds de l'éditeur
  passent par la Safe (0021 § 4).

## Démonstration et répétition sur Arbitrum Sepolia (2026-11-25)

Données fictives. Signataires : keystores de test. Le veilleur tourne dans son conteneur et
écrit à des adresses fictives (`…@editeur.example`). Ses courriels sont capturés par un
serveur Mailpit local (v1.34.0) : rien ne sort du poste. Pour l'exercice, la lecture a lieu
toutes les **30 s** et le délai d'annonce est de **60 s** au lieu de 24 h.

**Mise en service** : première lecture de toute l'histoire de la gouvernance, depuis le
bloc 331 082 146 (2026-11-20). Les constats antérieurs sont consignés comme historiques,
sans courriel :
- rôles de la mise en place ;
- remplacement de S3 par S4, puis son rétablissement, pendant la répétition de 0020 ;
- trois opérations du timelock :
  - celle du 2026-11-20, antérieure à la règle d'annonce, n'est pas exigée ;
  - `0x67aa…1b33` est trouvée dans l'avis du 2026-11-25 ;
  - `0x2565…d19e` est trouvée dans le même avis, puis annulée.

Aucune condition en cours. Le bilan de mise en service (« rien à signaler ») est parti aux
quatre destinataires.

| Nonce | Opération | Signataires | Transaction | Le veilleur |
|--:|---|---|---|---|
| 16 | retrait de 0,0023 ETH du dépôt vers la Safe : le dépôt passe à 0,00068 ETH (22,7 %) | S1, S2 (EIP-712) | [`0x1c6d…2776`](https://sepolia.arbiscan.io/tx/0x1c6d38dc316dfb0be4223404984f9653cf114c04fe8234f85492b28814e22776) | avertissement « Retrait du dépôt » et condition **« Dépôt sous 25 % : réapprovisionner »**, avec le complément et la commande ; courriel à tous |
| — | la trésorerie (adresse de testnet) envoie 0,0001 ETH à la Safe : le complément (0,002319 ETH) dépassait les 0,0023 ETH retirés, que l'outil avait **refusés** | — | [`0xef65…49f8`](https://sepolia.arbiscan.io/tx/0xef65be0b7867cb1633b71866553a45caba106dced1dfc37e23bab60767e149f8) | info « La Safe a reçu de l'ETH » |
| 17 | **`alimenter-paymaster complement`** : 0,00231931 ETH ; dépôt ramené à 0,003 ETH exactement | S2 (message), S3 (EIP-712) | [`0x246a…5cf5`](https://sepolia.arbiscan.io/tx/0x246a2c57725881c26cb9276bebefd36640526f6d6f702a5c8802b31d72e85cf5) | info « Dépôt alimenté » ; **levée** de la condition, par courriel |
| — | implémentation leurre `0x5853…2130` : même code que `rc1`, non publiée sur Sourcify | — | [`0xb538…2326`](https://sepolia.arbiscan.io/tx/0xb538bdd869b62ac0384428862f6ed2640b6d413fea9e37ec7b90ba5ed4e62326) | — |
| 18 | programmation de la mise à jour vers le leurre, **sans avis** (alerte Sourcify levée par écrit) | S1 (EIP-712), S3 (message) | [`0x8a07…a1c9`](https://sepolia.arbiscan.io/tx/0x8a0733df68e356f1c13ef300502afbe11626578a67543fdfb2f0cf5d4913a1c9) | avertissement « Opération programmée » à tous, avec la commande `examiner` ; puis, le délai d'annonce passé, **critique « NON ANNONCÉE : réputée suspecte »** (environ 90 s après la programmation) |
| 19 | **annulation** de `0x7f0c…a88c`, deux minutes avant l'échéance | S2, S3 (EIP-712) | [`0xf5f9…ece2`](https://sepolia.arbiscan.io/tx/0xf5f9cd82d4f7f77e49c4077b67b69d4b901736383713d089be1a923a498fece2) | avertissement « annulée » ; levée du critique ; condition « Annulation sans avis public » |
| — | publication de l'[avis d'annulation](../annonces/2026-11-25-sepolia-annulation-exercice-veilleur.md) | — | — | « Avis public trouvé » ; levée |
| 20 | remplacement de S3 par S4 | S1 (EIP-712), S2 (message) | [`0xaab8…9ec1`](https://sepolia.arbiscan.io/tx/0xaab8f01fc8c0579e97dde01984fe95d62a95276df54e8be77264ba6515ed9ec1) | **critiques** « Signataire RETIRÉ », « Signataire AJOUTÉ » et condition « Signataires différents de la référence » |
| 21 | rétablissement de S3, signé par **S4** et S1 ; la signature de l'ancien S3 est refusée par l'outil | S4 (EIP-712), S1 (message) | [`0x41e1…bbcc`](https://sepolia.arbiscan.io/tx/0x41e1ac5768471a8739905992c00ba36bee8835a37e7346912b01dab20ea1bbcc) | critiques des deux événements ; **levée** de la condition |

**Fichiers falsifiés** : trois fichiers d'`alimenter-paymaster` modifiés sont **refusés** :
- l'ancien paymaster pour cible ;
- un envoi d'ETH avec un autre appel ;
- `deposer()` suivi de données.

**Dépense hors journal** (simulée) : le veilleur est relancé sur les blocs du scénario du
2026-11-25 (jeton n° 14), avec deux versions du journal :
- **avec le journal réel**, les deux dépenses (cession et déclaration de vol) sont
  rapprochées par la fenêtre. Ce sont des lignes antérieures au `userOpHash` ;
- **avec le journal amputé** de la ligne de la déclaration de vol, cette dépense
  (0,0000149 ETH) ressort en **critique**, avec la fiche réflexe de 0021 § 7, et le
  veilleur sort avec le code 2.

**Scénario de bout en bout** : relancé sur le service modifié, **réussi, 86 contrôles**
(jeton n° 15) :
- les deux opérations sponsorisées (cession, puis déclaration de vol avec déploiement du
  compte) ont leur `userOpHash` au journal (`0xa8fe…0b5f`, `0xf93b…eaaa`) ;
- le veilleur les a rapprochées **par ce `userOpHash`** : le calcul du service est donc
  celui du point d'entrée sur la chaîne ;
- dépense du paymaster : 0,0000193 ETH ;
- la Safe a autorisé puis révoqué le revendeur jetable (nonces 22 et 23), ce que le veilleur
  a consigné en info.

**Tests**
- Veilleur : **27 tests**. Ils couvrent :
  - les règles : timelock et annonces, Safe, dépôt, journal et service ;
  - le rapprochement ;
  - la diffusion : une fois, rappel, levée, union des groupes, conservation, bilan ;
  - le SMTP, contre un faux serveur local ;
  - la signature de `SafeMultiSigTransaction`, comparée à celle relevée sur Sepolia.
- Service de sponsoring : **35 tests** dans le conteneur (33 + 2 sur le `userOpHash`).
- `operation_safe.py autotest` passe.
- Suite Foundry : **140 tests**, avec `depotCiblePaymaster` ajouté à la référence. Le
  vecteur d'attestation du scénario (jeton n° 15) est revérifié sur la chaîne : 6 tests.

## Conséquences

**Prix accepté**
- Un service de plus à exploiter, et un compte SMTP chez un fournisseur.
- Le courriel peut être lent ou filtré. Le bilan quotidien et le rappel quotidien des
  conditions en limitent l'effet, mais **le veilleur n'est pas une astreinte** : une
  alerte critique la nuit attend qu'on lise son courriel. Le délai de 7 jours du timelock
  le permet pour les mises à jour. Pour un changement de signataire, qui n'a pas de
  délai, l'alerte arrive après les faits : elle sert à réagir, pas à empêcher.
- Le veilleur dépend d'un nœud. Un nœud menteur pourrait le faire taire. La lecture
  publique par un tiers (§ 1) et le bilan quotidien compensent en partie ; un second
  fournisseur de nœud est à prévoir en production.
- La référence (`deployments/<chainId>.json`) doit suivre la chaîne. Un changement décidé
  mais non commité reste en alerte, rappelée chaque jour. C'est voulu.

**Compensations** (art. 7 règle 4) : aucune centralisation nouvelle. Le veilleur n'a aucun
pouvoir. La partie qui surveille la gouvernance est publique et reproductible par
n'importe qui.

**Restent, sur accord de l'utilisateur**
- le fournisseur SMTP et son compte, avec l'hébergement de 0016 ;
- les adresses réelles de S1, S2, S3 et de l'exploitation, après leur désignation
  (condition 3 de 0005) ;
- l'instance de production sur Arbitrum One : référence `42161.json`, avis publiés sur le
  site, second nœud.

L'**exercice trimestriel** de 0020 § 7 vérifie aussi que l'alerte critique d'une opération
non annoncée parvient à chaque signataire.

## Sources

- ERC-4337, point d'entrée v0.7 : `getUserOpHash`, `UserOperationEvent`, `Deposited`,
  `Withdrawn` (`0x0000000071727De22E5E9d8BAf0edAc6f37da032`) ; viem 2.58.2,
  `getUserOperationHash`.
- Safe v1.4.1, `SafeL2` : `SafeMultiSigTransaction`, `AddedOwner`, `RemovedOwner`,
  `ChangedThreshold`, `EnabledModule`, `ChangedGuard`. La signature de l'événement a été
  relevée sur Arbitrum Sepolia (transaction `0xb031…e62a`).
- OpenZeppelin Contracts 5.x : `TimelockController` (`CallScheduled`, `CallExecuted`,
  `Cancelled`, `MinDelayChange`), `AccessControl`, `Ownable`, ERC-1967 (`Upgraded`).
- SMTP : RFC 5321 ; en-têtes encodés : RFC 2047 ; `Auto-Submitted` : RFC 3834.
- Mailpit v1.34.0 (serveur SMTP d'essai, `axllent/mailpit`).
- Nœud public d'Arbitrum Sepolia : `eth_getLogs` limité à 100 000 blocs pour un filtre à
  plusieurs valeurs (relevé le 2026-11-25).
