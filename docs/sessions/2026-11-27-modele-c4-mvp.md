# 2026-11-27 — Modèle C4 de la phase 1 et carte du MVP

## Bilan

**Fait** (commits du 2026-11-27) :
- `décision 0023 : modèle C4 de la phase 1 et conteneurs du MVP` ;
- `session : modèle C4 et MVP, bilan et passation`.

**Consignes de l'utilisateur**
- Les **démarches juridiques** (juriste, ARTCI) avancent en parallèle : elles ne bloquent
  pas le travail technique. Les données restent fictives jusqu'à l'autorisation de l'ARTCI
  (art. 7 règle 7).
- Objectif : **terminer le MVP**.

**Choix de l'utilisateur**

| Point | Choix |
|---|---|
| Applications | **Flutter** pour le propriétaire et l'acquéreur, **Next.js** pour le revendeur, comme le propose 0008 |
| Côté serveur | **Passerelle de l'éditeur** (dépôt IPFS, relais et bundler) et **gardien de récupération** à part, avec sa propre clé |
| Bundler | **Relais de l'éditeur** (`handleOps`), comme dans le scénario |

**Modèle C4** ([architechtures/](../../architechtures/README.md))
- **Personnes** :
  - les quatre acteurs de l'art. 3 ;
  - trois **rôles**, qui ne sont pas de nouveaux acteurs : le proche gardien, les
    signataires de la Safe et l'exploitant.
- **Systèmes externes** :
  - IPFS ;
  - Arbitrum ;
  - les **contrats tiers audités** (Safe, module 4337, WebAuthn, point d'entrée, Candide) ;
  - Safe{Wallet} ;
  - le courriel ;
  - le dépôt public.
- **Conteneurs** marqués **Construit** ou **À construire** :
  - construits : contrats (trois composants : registre, paymaster, timelock), consultation
    et coffre du pepper, sponsoring et coffre de sa clé, nœud IPFS, veilleur, outil de la
    Safe ;
  - à construire : passerelle, service de récupération et coffre du gardien, application
    revendeur, application propriétaire et acquéreur.
- **Retirés** :
  - l'« API backend », remplacée par la passerelle ;
  - la **base d'index**, inutile : `jetonParHmac` est sur la chaîne (0013) ;
  - le « HSM » unique, remplacé par trois coffres distincts.
- **Douze vues** :
  - contexte ;
  - conteneurs ;
  - utilisateurs du MVP ;
  - gouvernance et exploitation ;
  - composants des contrats ;
  - émission ;
  - CU1, CU2 ;
  - CU3, avec et sans propriétaire ;
  - récupération ;
  - mise à jour gouvernée.
- **Validé** par Structurizr v2026.10.26 (`structurizr/structurizr`). Un modèle fautif est
  bien rejeté.
- **Générés** à partir du modèle :
  - `workspace.json` ;
  - les douze vues Mermaid (`vues/`), dont le rendu a été contrôlé par Mermaid CLI ;
  - `README.md`, avec un tableau construit / à construire et les commandes.

**Constat** : l'image `structurizr/cli` ne fait plus qu'afficher un avis de migration et
sort avec le code 0. Elle ne valide rien.

**Documents**
- Décision [0023](../decisions/0023-modele-c4-et-mvp.md) : **Accepté**.
- 0008 révisé (toujours « Proposé ») :
  - l'API devient la passerelle ;
  - la base d'index est retirée ;
  - Flutter et Next.js sont confirmés ;
  - l'acceptation attend l'inventaire des bibliothèques cryptographiques auditées en Dart.
- Index des décisions : 0023, et un tableau d'**avancement du MVP**.
- Mémoire : les démarches juridiques ne bloquent pas.

**Choix faits sans question, à corriger si besoin**
- Les personnes de l'éditeur et le proche gardien figurent comme **rôles**, sans
  amendement de l'art. 3 (précédent de 0015).
- 0016, chez le juriste, n'est pas modifié. Il cite encore « API, base d'index » parmi les
  services hébergés.
- **Ordre de construction du MVP** :
  1. passerelle ;
  2. application revendeur ;
  3. application propriétaire ;
  4. service de récupération ;
  5. démonstration.
- Pas de visionneuse Structurizr dans le dépôt : elle pèse 2,5 Mo de JavaScript tiers. La
  commande pour la générer est dans le README.

**Aucune démarche externe**, rien poussé.

**Sujets apparus et reportés**
- **Risque principal du MVP** : des bibliothèques cryptographiques auditées en Dart pour
  HPKE, SD-JWT et Shamir. Le repli : embarquer `attestation/` (TypeScript) dans un moteur
  JavaScript, ou recourir aux primitives natives. À instruire au début de la session
  Flutter.
- Restent des sessions précédentes :
  - fournisseur SMTP et adresses des alertes ;
  - instance du veilleur sur Arbitrum One ;
  - condition 3 (signataires) et condition 4 (AWS KMS) de 0005 ;
  - coffre du pepper en production ;
  - consultation des cabinets d'audit ;
  - pousser les commits ;
  - bundler public et ERC-7562 ;
  - `ScenarioCompte.s.sol` ;
  - intégration continue ;
  - republication Sourcify ;
  - `forge fmt`.

## Prompt de passation

```text
Sujet : passerelle de l'éditeur (MVP, brique 1 de la décision 0023) — service TypeScript
qui dépose les attestations chiffrées sur le nœud IPFS (API RPC jamais exposée), relaie les
opérations ERC-4337 au point d'entrée (handleOps, bundler de l'éditeur) et les transactions
de récupération ; adresse de relais sans rôle ; le scénario de bout en bout passe par elle.

Contexte : objectif de l'utilisateur, terminer le MVP ; les démarches juridiques avancent en
parallèle et ne bloquent pas (données fictives seulement, art. 7 règle 7). Modèle C4 à jour
(0023, architechtures/README.md) : construits — contrats (registre, paymaster, timelock) sur
Arbitrum Sepolia, consultation, sponsoring, nœud IPFS, veilleur, outil de la Safe ; à
construire — passerelle, application revendeur (Next.js), application propriétaire
(Flutter), service de récupération. Scénario de bout en bout : 86 contrôles (jeton n° 15),
il relaie aujourd'hui par l'adresse de testnet phonetok-sepolia. Safe au nonce 24.
Voir docs/sessions/2026-11-27-modele-c4-mvp.md.

À lire d'abord : CLAUDE.md et constitutions/ ; docs/decisions/0023-modele-c4-et-mvp.md ;
0008, 0007 (paymaster, tout bundler), 0015 (relais de la récupération, STO-022), 0021
(service de sponsoring) ; services/ipfs, services/sponsoring ; scenario/src/scenario.ts
(handleOps, dépôt IPFS) et attestation/src/ipfs.ts.

Contraintes : art. 7 règles 3 et 4 (la passerelle ne décide pas du sponsoring et n'a aucun
pouvoir sur les jetons ; sans elle, tout bundler ou relais fait le travail) ; pile
technologique, règles de choix ; ne pas modifier le périmètre audité (0019) ; aucune
démarche externe ni poussée sans accord. Mettre à jour le modèle C4 (passerelle
« Construit ») et le valider par structurizr/structurizr.

Points à trancher : contrôles anti-abus de la passerelle (taille et débit des dépôts,
opérations relayées seulement si sponsorisées par notre paymaster ou payées par le compte) ;
simulation avant soumission ; gestion du nonce et du gaz de l'adresse de relais ;
alimentation de l'adresse de relais et surveillance par le veilleur.

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
