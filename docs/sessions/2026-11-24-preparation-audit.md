# 2026-11-24 — Préparation de l'audit externe du registre : licence, version candidate, dossier pour l'auditeur, cahier des charges

## Bilan

**Fait** (commits du 2026-11-24) :
- `décision 0018 : licence Apache-2.0` ;
- `phase 1 : tests des lacunes de couverture` ;
- `décision 0019 : préparation de l'audit externe du registre` ;
- `audit : Foundry normalise les fins de ligne` ;
- `session : préparation de l'audit`.

**Licence** ([0018](../decisions/0018-licence-du-code.md), choix de l'utilisateur)
- Tout le code sous **Apache-2.0** (`LICENSE`, texte officiel d'apache.org). La
  documentation sous **CC BY 4.0** (`LICENSE-docs.md`).
- Compatibilité vérifiée :
  - OpenZeppelin (MIT) est incorporé ;
  - Safe (LGPL-3.0) et Candide (GPL-3.0) sont seulement appelés, par interfaces ;
  - dépendances npm installées : 56 MIT, 6 Apache-2.0.
- En-têtes SPDX des 29 fichiers Solidity : `UNLICENSED` → `Apache-2.0`. Champ `license`
  ajouté aux trois `package.json`.
- La **condition 5** du premier déploiement sur Arbitrum One (0005) est remplie. La
  question ouverte « Licence du code » est close dans l'index.

**Tests et couverture**
- État de départ : 129 tests verts. Couverture : registre 98,8 %, paymaster 82,5 %,
  branches de `Gouvernance.sol` 58,7 %.
- **7 tests ajoutés** :
  - initialisation refusée avec une adresse nulle ;
  - mise en jeu du paymaster réservée à l'éditeur ;
  - 17 écarts de configuration refusés par `Gouvernance.verifierRoles` ;
  - `verifierSafe` testé avec une Safe simulée ;
  - délai nul refusé ;
  - transaction Safe échouée signalée.
- Résultat : **136 tests verts**, y compris sur les copies d'Arbitrum Sepolia et d'Arbitrum
  One. Le registre, le paymaster et `Gouvernance.sol` sont couverts à **100 %** (lignes,
  instructions, branches, fonctions).
- `DeployerGouverne` et `MiseAJourGouvernee` restent à 0 % : leur logique est dans
  `Gouvernance.sol`, et ils sont démontrés sur Sepolia.

**Analyse statique** (choix de l'utilisateur : deux outils, tout trié)
- Slither 0.11.6 : 101 résultats, plus 1 au contrôle d'évolutivité.
- **Aderyn retiré par Cyfrin** : l'installateur refuse d'installer, les archives sont
  supprimées. Il est **remplacé par Wake 5.0.0** (Ackee Blockchain) : 100 résultats.
- **Aucun résultat réel.** Ce sont des faux positifs (`vm.serialize*`, retours de
  `_grantRole`, surcharge appelée par OpenZeppelin, réentrance dans des scripts), ou des
  scripts de testnet hors périmètre. Le tri est dans
  [analyse-statique.md](../audit/registre/analyse-statique.md).

**Version candidate** : étiquette annotée **`registre-audit-rc1`**, sur le commit `8ed47e3`.
- Périmètre : 6 fichiers, 692 lignes de code. Les SHA-256 des fichiers et le keccak du
  code octet sont consignés.
- Reconstruction vérifiée dans un répertoire neuf : mêmes empreintes, même code octet.
- `.gitattributes` : `*.sol` en LF.
- Constat en cours de session : **Foundry normalise les fins de ligne**. Le code octet ne
  dépend donc pas du CRLF sous Foundry. LF reste utile pour les empreintes des fichiers et
  une compilation hors Foundry. L'affirmation initiale, inexacte, a été corrigée, et
  l'étiquette, locale et non poussée, a été déplacée sur le commit corrigé. Le périmètre
  n'a pas changé.

**Documents pour l'audit** ([docs/audit/](../audit/README.md))
- [Dossier pour l'auditeur](../audit/registre/dossier-auditeur.md) :
  - version et empreintes ; architecture ; rôles et pouvoirs ;
  - **invariants** R1 à R11, P1 à P5, G1 à G6, reliés aux tests ;
  - **modèle de menace** et questions précises ;
  - hypothèses sur les contrats tiers ; hors périmètre ; limites acceptées.
- [Cahier des charges](../audit/registre/cahier-des-charges.md) :
  - périmètre ; prestations, dont deux auditeurs et la revue des correctifs comprise ;
  - livrables : rapport final publiable sur le commit déployé ;
  - gravité et critère ; calendrier ; critères de choix du cabinet ; au moins trois
    offres recommandées.

**Décisions**
- [0018](../decisions/0018-licence-du-code.md) : **Accepté**.
- [0019](../decisions/0019-preparation-audit-registre.md) : **Accepté**. Il porte sur la
  version candidate, Slither et Wake avec tri, la couverture sans régression et le
  calendrier. Celui-ci est le choix de l'utilisateur : consultation sur son accord,
  audit **après l'avis du juriste sur 0016**, sans attendre l'ARTCI. 0019 fixe aussi le
  traitement des constats.
- Index des décisions mis à jour : 0018 et 0019, état du jalon. README des contrats :
  licence, commandes d'avant-audit.

**Choix faits sans question, à corriger si besoin**
- Wake à la place d'Aderyn, retiré.
- Traitement des constats au-delà du critère de 0005 :
  - un constat **élevé** est corrigé, ou accepté par un dossier de décision motivé ;
  - un constat moyen ou faible reçoit une réponse écrite.
- `ScriptEditeur.sol` est inclus au périmètre de l'audit, car il signe les transactions
  Safe des deux scripts. `TransfererGouvernance` en est exclu, car il ne sert qu'à Sepolia.
- Vérification après déploiement proposée **en option** dans le cahier des charges.
- Pistes de cabinets citées sans démarche : ceux qui ont audité Candide, et
  OpenZeppelin. Au moins trois offres.
- Les 29 en-têtes SPDX sont mis à jour, mais pas les fichiers TypeScript : pour eux, le
  manifeste et `LICENSE` font foi.
- `forge fmt` a replié une dizaine de lignes longues existantes dans les trois fichiers de
  tests modifiés.

**Aucune démarche externe** : aucun cabinet contacté, rien poussé sur GitHub, ni les
commits ni l'étiquette.

**Sujets apparus et reportés**
- **Confirmation par le juriste** que l'éditeur détient les droits sur le code (salariés,
  prestataires), à joindre à sa consultation sur 0016.
- **Consultation des cabinets** : sur accord de l'utilisateur.
- **Pousser l'étiquette** `registre-audit-rc1` et les commits sur GitHub : sur accord de
  l'utilisateur. La visibilité du dépôt est à vérifier ; `gh` n'est pas installé.
- **Intégration continue** (Slither, Wake, tests, couverture) : sujet à part.
- **Tests de `DeployerGouverne` et `MiseAJourGouvernee`** exécutés comme scripts dans
  Foundry : facultatif, leur logique est déjà couverte.
- La prochaine mise à jour sur Sepolia apportera l'en-tête Apache-2.0 à l'implémentation
  déployée.
- Restent des sessions précédentes :
  - procédure de signature de la Safe ;
  - alertes de l'indexeur ;
  - clé de sponsoring en coffre ;
  - audit des bibliothèques d'attestation (0017) ;
  - `forge fmt` des scripts ;
  - et les autres sujets listés dans
    [2026-11-24-acceptation-registre.md](2026-11-24-acceptation-registre.md).

## Prompt de passation

```text
Sujet : signataires et procédure de signature de la Safe de l'éditeur (condition 3 du
premier déploiement sur Arbitrum One, décision 0005) — désignation des trois signataires,
portefeuilles matériels, outil de signature sur Arbitrum One, procédure écrite pour chaque
opération (mise à jour, annulation, revendeurs, fonds du paymaster) et annonce publique
d'une mise à jour.

Contexte : 0005 accepté (2026-11-24). Conditions du premier déploiement sur Arbitrum One :
1. formalités : 0016 chez le juriste, puis ARTCI ;
2. audit externe : préparé (0019, docs/audit/). Version candidate registre-audit-rc1.
   Consultation sur accord de l'utilisateur, audit après l'avis du juriste ;
3. signataires et procédure : à faire ;
4. clé de sponsoring en coffre : à faire ;
5. licence : remplie (0018, Apache-2.0).
Suite Foundry : 136 tests, couverture 100 % du périmètre. Gouvernance : TimelockController
de 7 jours, Safe v1.4.1 2 sur 3, rôles décrits dans 0005 (« Gouvernance ») et dans
docs/audit/registre/dossier-auditeur.md (§ 4). Les scripts signent aujourd'hui avec des
keystores de test (ScriptEditeur.sol). Voir docs/sessions/2026-11-24-preparation-audit.md.

À lire d'abord :
- CLAUDE.md et constitutions/ ;
- docs/decisions/0005-contrat-du-registre.md, sections « Gouvernance » (configuration,
  procédure d'une mise à jour, limite assumée) et « Acceptation » (conditions) ;
- docs/decisions/0019-preparation-audit-registre.md (toute modification du périmètre
  après l'étiquette est revue par l'auditeur) ;
- contracts/README.md (§ 6), contracts/script/utils/ScriptEditeur.sol,
  contracts/script/MiseAJourGouvernee.s.sol, contracts/script/utils/Gouvernance.sol.

Contraintes :
- art. 7 règle 4 (centralisation limitée et compensée), mission 6 ;
- signataires distincts, portefeuilles matériels, aucun n'est l'adresse de déploiement ni
  la clé de sponsoring (0005) ;
- ne pas modifier le périmètre audité sans nouvelle version candidate (0019) ;
- données fictives seulement (art. 7 règle 7) ;
- aucune démarche externe (achat de matériel, désignation de personnes, contact de
  fournisseurs) sans accord de l'utilisateur ; ne rien pousser sans accord.

Objectif et livrables :
- dossier de décision : profil et désignation des signataires (rôles, pas de noms dans le
  dépôt si l'utilisateur le préfère), modèle de portefeuille matériel, outil de signature
  (interface Safe{Wallet}, ou outil autonome qui survit à l'éditeur : CLI Safe, cast,
  forge), procédure par type d'opération, contrôles avant signature (décoder la
  transaction, vérifier l'implémentation et son code vérifié), annonce publique d'une
  mise à jour (canal, contenu, délai), perte ou compromission d'un signataire
  (remplacement par la Safe elle-même) ;
- procédure écrite, exploitable par un signataire non développeur ;
- si utile, outil de vérification hors périmètre audité (décodage d'une transaction Safe
  ou d'une opération du timelock) ;
- répétition sur Arbitrum Sepolia avec les keystores de test ;
- index des décisions et état des conditions à jour.

Points à trancher pendant la session :
- outil de signature et indépendance vis-à-vis des services de Safe ;
- canal et contenu de l'annonce publique d'une mise à jour ;
- répartition géographique et organisationnelle des signataires ;
- procédure d'urgence (révocation d'un revendeur, annulation d'une mise à jour).

Hors sujet : clé de sponsoring en coffre (condition 4), audit et cabinets, chiffrement des
attestations (0017), formalités ARTCI, applications, indexeur.

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
