# Cahier des charges : audit externe du registre des jetons

Document destiné aux cabinets d'audit consultés. Décisions de référence :
[0005](../../decisions/0005-contrat-du-registre.md#audit-externe-avant-arbitrum-one)
(exigence, périmètre, critère) et
[0019](../../decisions/0019-preparation-audit-registre.md) (préparation, calendrier,
traitement des constats). Le dossier technique est le
[dossier pour l'auditeur](dossier-auditeur.md).

## 1. Contexte

Le projet attribue à chaque téléphone reconditionné un jeton ERC-721 sur **Arbitrum One**.
Le jeton relie l'appareil, par un HMAC de son IMEI, à une attestation d'achat chiffrée.
Le registre est évolutif (proxy UUPS) sous un **timelock de 7 jours** piloté par une
**Safe 2 sur 3** de l'éditeur, jusqu'à un gel irréversible des mises à jour. Les frais des
utilisateurs sont payés par un **paymaster ERC-4337** propre à l'éditeur.

Le premier déploiement sur Arbitrum One est **irréversible** : l'adresse du proxy reste, et
les jetons auront de vrais détenteurs. Un audit externe sans point critique ouvert en est
une condition. Le code est publié sous licence **Apache-2.0** : aucun accord de
confidentialité n'est nécessaire.

## 2. Périmètre

Version candidate : étiquette git **`registre-audit-rc1`**. Les empreintes des fichiers
et du code octet sont dans le dossier, § 1. Langage : Solidity 0.8.28, Foundry, sur
OpenZeppelin 5.7.0.

| Fichier | Lignes de code | Objet |
|---|--:|---|
| `contracts/src/RegistreJetons.sol` | 168 | registre ERC-721, rôles, statut, destruction, UUPS, stockage ERC-7201 |
| `contracts/src/PaymasterRegistre.sol` | 82 | paymaster ERC-4337 vérifiant, limité au registre |
| `contracts/script/utils/Gouvernance.sol` | 208 | création de la Safe et du timelock, déploiement, vérification de la configuration, transactions Safe |
| `contracts/script/DeployerGouverne.s.sol` | 50 | déploiement réel |
| `contracts/script/MiseAJourGouvernee.s.sol` | 113 | proposition, exécution et annulation d'une mise à jour |
| `contracts/script/utils/ScriptEditeur.sol` | 71 | signatures Safe des scripts (appui des deux précédents) |
| **Total** | **692** | |

En plus du code, l'audit couvre :
- l'**intégration** avec les contrats tiers utilisés tels quels :
  - `ERC721`, `AccessControl`, `UUPSUpgradeable`, `TimelockController`, `Paymaster` et
    `PaymasterSigner` d'OpenZeppelin ;
  - Safe v1.4.1 ;
  - le point d'entrée ERC-4337 v0.7 ;
  - le format d'appel du module Safe 4337 v0.3.0 ;
- la **configuration de gouvernance**, avec trois vérifications :
  - aucun contournement du timelock ;
  - l'adresse de déploiement ne garde aucun rôle ;
  - les paramètres sont ceux de la décision 0005 : 7 jours, Safe 2 sur 3, rôles,
    auto-administration de `METTEUR_A_JOUR` ;
- la **compatibilité du stockage** entre versions et l'outil qui la contrôle
  (`test/CompatibiliteMiseAJour.t.sol`).

## 3. Hors périmètre

- Le code des contrats tiers, sauf son intégration : OpenZeppelin, Safe, module Safe 4337,
  signataire WebAuthn, point d'entrée, module de récupération Candide.
- Les scripts et utilitaires de testnet (liste dans le dossier, § 8).
- Les services hors chaîne, les bibliothèques d'attestation et les applications.

## 4. Prestations attendues

1. **Revue manuelle** de chaque ligne du périmètre, par **au moins deux auditeurs**.
2. **Vérification des invariants** du dossier (§ 5) et recherche d'invariants manquants.
3. **Modèle de menace** : examen des scénarios du dossier (§ 6) et réponse aux questions
   précises qui y sont posées.
4. Tests complémentaires si l'auditeur les juge utiles (fuzzing, invariants, vérification
   formelle), remis avec le rapport sous une licence compatible avec Apache-2.0.
5. Revue de la **procédure de mise à jour** et du **gel** (0005).
6. **Revue des correctifs** (§ 6 ci-dessous), comprise dans la prestation.
7. En option, chiffrée à part, une **vérification après déploiement** sur Arbitrum One,
   qui confirme trois points :
   - le code octet déployé correspond au commit audité ;
   - la configuration en place est conforme : rôles, délai, Safe, propriétaire du
     paymaster ;
   - l'adresse de déploiement ne détient aucun rôle.

## 5. Livrables

| Livrable | Contenu |
|---|---|
| Rapport préliminaire | constats classés (§ 7) : description, scénario d'exploitation, emplacement, recommandation ; commit audité |
| Restitution | une réunion de présentation des constats |
| Rapport final | constats, réponse de l'éditeur à chacun, état après revue des correctifs, **commit final audité** et empreintes du code octet |
| Tests | tests écrits pendant l'audit, s'il y en a |

Le rapport final est **publiable** : l'éditeur le publie avec le code (critère de 0005). Il
est rédigé en français ou en anglais ; s'il est en anglais, il comporte un résumé en
français.

## 6. Revue des correctifs

- Les correctifs sont livrés comme des commits successifs à partir de `registre-audit-rc1`.
  La nouvelle version est étiquetée `registre-audit-rc2`, `rc3`, etc. Chaque correctif
  renvoie au constat qu'il traite.
- L'auditeur revoit **chaque différence** depuis la version auditée, pas seulement les
  lignes annoncées.
- Toute modification du périmètre entre le rapport final et le déploiement est revue de
  même. C'est le cas du retrait du refus d'Arbitrum One dans `DeployerGouverne` et
  `MiseAJourGouvernee`, qui consiste à supprimer une condition par fonction.
- Le **rapport final porte sur le commit qui sera déployé**.

## 7. Gravité des constats et critère d'acceptation

| Gravité | Définition (guide) |
|---|---|
| **Critique** | perte ou blocage de jetons, prise de contrôle du registre ou de sa mise à jour, contournement du timelock, vol du dépôt du paymaster, violation de l'unicité par HMAC, levée du gel |
| **Élevé** | violation d'un invariant du dossier avec des conditions d'exploitation restrictives ; déni de service durable d'une fonction des détenteurs |
| **Moyen** | écart à une règle de 0005 ou 0007 sans perte directe ; défaut de la configuration de gouvernance détectable avant usage |
| **Faible** | écart aux bonnes pratiques avec un effet limité |
| **Informatif** | lisibilité, gaz, documentation |

La gravité retenue est celle du rapport final, après échange avec l'éditeur.

**Critère** : **aucun point critique ouvert** sur la version déployée (roadmap, jalon 2 → 3,
appliqué par 0005). En outre (0019) :
- un constat élevé est corrigé, ou son risque est accepté par un dossier de décision
  motivé, cité dans le rapport ;
- un constat moyen ou faible reçoit une réponse écrite : corrigé, ou accepté avec sa
  raison.

## 8. Calendrier

- La consultation des cabinets commence sur décision de l'éditeur.
- L'audit commence après l'avis du juriste sur les données personnelles du pilote. C'est la
  seule étape restante qui pourrait encore modifier le contrat.
- L'audit n'attend pas l'autorisation de l'autorité de protection des données, qui peut
  prendre plusieurs mois. Le déploiement sur Arbitrum One, lui, attend les deux.
- Le cabinet propose dans son offre :
  - la durée de la revue ;
  - le délai de démarrage ;
  - le délai de la revue des correctifs.

## 9. Critères de choix du cabinet

| Critère | Ce qui est attendu |
|---|---|
| Expérience pertinente | audits publics de contrats ERC-721 évolutifs (UUPS), de **paymasters ERC-4337**, et d'intégrations Safe et `TimelockController` |
| Méthode | revue manuelle par deux auditeurs au moins, outils (analyse statique, fuzzing), modèle de menace explicite |
| Indépendance | aucun lien avec l'éditeur ni avec les auteurs du code ; déclaration de conflits d'intérêts |
| Publication | accord écrit pour publier le rapport complet |
| Revue des correctifs | comprise dans le prix, avec un délai de réponse engagé |
| Langue | rapport en français, ou en anglais avec résumé en français ; échanges en français ou en anglais |
| Disponibilité | démarrage compatible avec le calendrier du § 8 |
| Prix | forfait pour le périmètre, revue des correctifs comprise ; option de vérification après déploiement chiffrée à part |
| Références | au moins deux clients joignables ; rapports publics consultables |

**Pistes de consultation** (aucune démarche n'a été faite) : les cabinets qui ont audité
les contrats tiers du projet connaissent déjà leur intégration. Ackee Blockchain, Nethermind
et Certora ont audité le module de récupération de Candide
([0015](../../decisions/0015-recuperation-par-gardiens.md)). L'équipe d'OpenZeppelin audite
sa propre bibliothèque, dont `Paymaster`. Une mise en concurrence d'au moins **trois offres**
est recommandée.

## 10. Documents fournis

- [Dossier pour l'auditeur](dossier-auditeur.md) : version, architecture, rôles,
  invariants, modèle de menace, hypothèses, hors périmètre, limites connues.
- [Analyse statique](analyse-statique.md) : Slither et Wake, résultats triés.
- Décisions [0004](../../decisions/0004-frais-sponsorises.md),
  [0005](../../decisions/0005-contrat-du-registre.md),
  [0007](../../decisions/0007-portefeuille-safe-pimlico.md),
  [0014](../../decisions/0014-emission-authentifiee-et-scenario.md),
  [0015](../../decisions/0015-recuperation-par-gardiens.md),
  [0018](../../decisions/0018-licence-du-code.md).
- Suite de tests Foundry : 136 tests, dont des copies d'Arbitrum Sepolia et d'Arbitrum
  One ; couverture de 100 % sur le registre, le paymaster et `Gouvernance.sol`.
