# 0023 — Modèle C4 de la phase 1 et conteneurs du MVP

- **Statut** : **Accepté** le 2026-11-27
- **Date** : 2026-11-27
- **Constitution** : art. 3 (le modèle C4 reste conforme) ; aucun amendement
- **Révise** : [0008](0008-services-et-applications.md) (proposé), pour l'API, la base
  d'index et le bundler

## Contexte

Le modèle C4 ([architechtures/workspace.dsl](../../architechtures/workspace.dsl)) datait du
cadrage (2026-11-09). Il proposait :
- une « API backend » au périmètre indéfini ;
- une base d'index PostgreSQL ;
- un « HSM » unique ;
- des contrats tous « proposés ».

Depuis, la phase 1 a construit et démontré sur Arbitrum Sepolia :
- les contrats (registre, paymaster, timelock) ;
- la consultation et son coffre ;
- le sponsoring et son coffre ;
- le nœud IPFS ;
- le veilleur ;
- l'outil autonome de la Safe.

Le scénario de bout en bout (0014) **simule** ce qui manque encore : les deux applications,
le relais et bundler de l'éditeur, le gardien de récupération et le dépôt sur IPFS.

L'utilisateur veut **terminer le MVP**. Les démarches juridiques avancent en parallèle et
ne bloquent pas le travail technique. La règle 7 de l'art. 7 continue de s'appliquer :
données fictives seulement jusqu'à l'autorisation de l'ARTCI. Le modèle C4 sert donc de
**carte du MVP** : ce qui existe, ce qui reste à construire.

**Constats**
- **La base d'index n'est pas nécessaire.** Le registre fait lui-même la recherche
  (`jetonParHmac`), et la consultation lit la chaîne sans cache. 0013 l'avait déjà écartée
  au volume du pilote, à réintroduire seulement si la latence gêne.
- Les **rôles de l'éditeur** (signataires S1 à S3, exploitant) et le **proche gardien**
  n'apparaissaient pas. 0015 a établi que les gardiens ne sont pas un nouvel acteur de
  l'art. 3. Il en va de même des personnes de l'éditeur, qui opère le « système de
  tokénisation ».
- Les **contrats tiers audités** (Safe, module 4337, signataire WebAuthn, point d'entrée,
  module Candide) sont utilisés tels quels. Le modèle les confondait avec le code du projet.
- L'image `structurizr/cli` n'exécute plus rien : elle affiche un avis de migration et
  sort avec le code 0. Une validation par elle **ne valide rien**. C'est l'image
  `structurizr/structurizr` (v2026.10.26) qui valide et exporte.

## Options

**Applications du MVP**
1. Deux applications web TypeScript (PWA propriétaire, web revendeur).
2. **Flutter pour le propriétaire et l'acquéreur, Next.js pour le revendeur**, comme le
   propose 0008 (retenue).
3. Une seule application web, avec deux espaces.

**Côté serveur** (dépôt IPFS, relais et bundler, gardien de récupération)
1. **Une passerelle de l'éditeur, et un gardien de récupération à part** (retenue).
2. Une seule API qui fait tout.
3. Trois services séparés.

**Bundler**
1. **Le relais de l'éditeur appelle `handleOps`** (retenue).
2. Un bundler public.

## Décision

Choix de l'utilisateur : Flutter et Next.js (0008) ; pour le reste, les recommandations.

### 1. Le modèle

Le modèle comporte :
- **Personnes** :
  - les quatre acteurs de l'art. 3 ;
  - trois **rôles**, qui ne sont pas de nouveaux acteurs : le proche gardien (0015), les
    signataires de la Safe de l'éditeur (0020) et l'exploitant des services (0021, 0022).
- **Systèmes externes** :
  - IPFS ;
  - Arbitrum ;
  - les **contrats tiers audités** ;
  - Safe{Wallet} ;
  - le fournisseur de courriel (à choisir) ;
  - le dépôt public et le site de l'éditeur (avis).
- **Conteneurs**, chacun marqué **Construit** ou **À construire** :

  | Conteneur | État |
  |---|---|
  | Contrats du registre, avec trois composants : registre, paymaster, timelock | Construit |
  | Service de consultation et coffre du pepper | Construit |
  | Service de sponsoring et coffre de sa clé | Construit |
  | Nœud IPFS de l'éditeur | Construit |
  | Veilleur | Construit |
  | Outil autonome de la Safe | Construit |
  | **Passerelle de l'éditeur** | À construire |
  | **Service de récupération** et **coffre du gardien** | À construire |
  | **Application revendeur** | À construire |
  | **Application propriétaire et acquéreur** | À construire |

- **Retirés** : l'« API backend », remplacée par la passerelle ; la **base d'index**
  (0013) ; le « HSM » unique, remplacé par **trois coffres distincts** (pepper, clé de
  sponsoring, clé du gardien), comme l'exigent 0013, 0015 et 0021.
- **Vues** :
  - contexte ;
  - conteneurs ;
  - utilisateurs du MVP ;
  - gouvernance et exploitation ;
  - composants des contrats ;
  - sept vues dynamiques : émission, CU1, CU2, CU3 avec et sans propriétaire,
    récupération, mise à jour gouvernée.
- **Validé** par Structurizr. `workspace.json` et les vues Mermaid de
  [architechtures/vues/](../../architechtures/vues/) en sont **générés**.
  [architechtures/README.md](../../architechtures/README.md) les rassemble et donne les
  commandes.

### 2. Passerelle de l'éditeur

Seule porte d'entrée publique côté serveur, sans clé de valeur :
- **dépôt des attestations chiffrées** : la passerelle dépose et épingle sur le nœud IPFS
  de l'éditeur, puis chez le second fournisseur. L'API RPC du nœud n'est jamais exposée ;
- **relais et bundler** :
  - elle soumet les opérations ERC-4337 au point d'entrée (`handleOps`) ;
  - elle relaie les transactions de récupération (0015), sans remboursement ;
  - elle paie le gaz de soumission depuis une **adresse de relais sans aucun rôle**,
    distincte de la clé de sponsoring et des signataires.
- Elle ne voit que des **données chiffrées ou publiques**.
- Elle ne décide pas du sponsoring : c'est le service de sponsoring (0021) qui décide.
- **Sans elle**, n'importe quel bundler ou relais fait le même travail. Les jetons restent
  utilisables (art. 7 règle 3). Le compte peut aussi payer lui-même (mode de repli, 0004).

### 3. Service de récupération (gardien de l'éditeur)

Service à part. Il a **sa propre clé ECDSA en coffre**, distincte des clés de sponsoring
et du pepper (0015). Il assure deux fonctions :
- confirmer une récupération **après une vérification hors chaîne** du demandeur ;
- remettre sa part scellée de la graine de chiffrement au seul compte récupéré.

Il ne soumet rien lui-même : la passerelle relaie ses confirmations. La centralisation et
ses compensations sont celles de 0015.

### 4. Bundler : le relais de l'éditeur

- Pour le MVP, le relais de l'éditeur appelle `handleOps`, comme dans le scénario.
- Il accepte les créations de compte qui inscrivent les gardiens par l'`initCode`. La règle
  STO-022 d'ERC-7562 peut les faire refuser par un bundler public (0015).
- L'application garde la possibilité d'utiliser **n'importe quel bundler** (0007). Le
  bundler public reste à éprouver.

### 5. Applications (0008 reste « Proposé »)

- **Application propriétaire et acquéreur : Flutter** (Android, iOS).
- **Application revendeur : Next.js**, au comptoir.
- **L'acceptation de 0008 reste à venir**, après vérification des bibliothèques
  cryptographiques en Dart. La règle 2 de la pile technologique exige des bibliothèques
  **auditées**. L'application propriétaire doit faire, côté client :
  - la passkey WebAuthn du compte Safe ;
  - la signature EIP-712 et l'ERC-1271 ;
  - la présentation SD-JWT ;
  - le déchiffrement AES-256-GCM et HPKE (X25519, puis MLKEM768-X25519 avec 0017) ;
  - le partage de Shamir.

  La session de l'application propriétaire commence par cet inventaire. À défaut de
  bibliothèque auditée en Dart, l'application exécute le code TypeScript existant
  (`attestation/`) dans un moteur embarqué, ou s'appuie sur les primitives natives de la
  plateforme.

### 6. Ordre de construction du MVP

Une session par brique (art. 11) :
1. **Passerelle de l'éditeur** : dépôt IPFS, relais et bundler. Le scénario de bout en
   bout passe par elle au lieu de l'adresse de testnet.
2. **Application revendeur** (Next.js) : émission complète, avec le HMAC par jeton d'API,
   l'attestation chiffrée et l'émission sponsorisée.
3. **Application propriétaire et acquéreur** (Flutter) : inventaire cryptographique,
   compte et passkey, réception du jeton, CU1, CU2 et CU3.
4. **Service de récupération** et parcours de récupération dans l'application.
5. **Démonstration du MVP** sur Arbitrum Sepolia, avec les applications réelles et des
   données fictives. Le scénario automatisé reste le test de non-régression.

## Conséquences

- Le modèle C4 est conforme à l'art. 3 : les quatre acteurs y sont, avec leurs relations.
  Les rôles de l'éditeur et le proche gardien sont décrits comme tels.
- 0008 est révisé :
  - l'« API backend et indexeur » devient la **passerelle** ;
  - la **base d'index** est retirée du MVP ;
  - les applications restent celles de 0008.
- 0016, chez le juriste, cite encore « API, base d'index » dans les services hébergés. Il
  n'est pas modifié : la liste reste valable, et la passerelle prend la place de l'API.
- Le modèle se met à jour à chaque brique construite : l'étiquette « À construire »
  devient « Construit ». Toute modification se valide par
  `structurizr/structurizr validate`.

**Prix accepté**
- Flutter impose de porter ou d'embarquer une cryptographie aujourd'hui écrite en
  TypeScript. C'est la brique la plus longue du MVP. Le risque principal : l'absence de
  bibliothèques auditées en Dart pour HPKE et SD-JWT.
- Un service de plus à exploiter (la passerelle), et une adresse de relais à alimenter.

## Sources

- Structurizr DSL et commandes : <https://docs.structurizr.com/dsl>,
  <https://docs.structurizr.com/commands>. Image `structurizr/structurizr`
  v2026.10.26 ; `structurizr/cli` abandonnée.
- Mermaid CLI (`minlag/mermaid-cli`) : contrôle du rendu des 12 vues exportées.
- Décisions 0001, 0005 à 0008, 0013 à 0016, 0020 à 0022.
