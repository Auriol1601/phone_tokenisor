# 2026-11-25 — Surveillance et alertes de l'éditeur : le veilleur

## Bilan

**Fait** (commits du 2026-11-25) :
- `décision 0022 : veilleur et alertes de l'éditeur, alimenter-paymaster, exercice sur Sepolia` ;
- `session : veilleur et alertes, bilan et passation`.

**Constats au départ**
- Le journal du service de sponsoring **n'avait pas le `userOpHash`**. En v0.7, ce hash
  couvre tout `paymasterAndData`, signature du service comprise, mais pas la signature du
  compte : le service le connaît dès qu'il signe.
- La Safe de l'éditeur est une **Safe L2**. `SafeMultiSigTransaction` donne chaque
  transaction en clair (cible, valeur, données, type d'appel).
- Le nœud public d'Arbitrum Sepolia limite `eth_getLogs` à **100 000 blocs** dès qu'un
  filtre a plusieurs valeurs par position.
- `operation_safe.py` refusait tout envoi d'ETH par la Safe, donc `deposer()`.

**Choix de l'utilisateur** (toutes les recommandations, une seule série de questions)

| Point | Choix |
|---|---|
| Forme | **Veilleur minimal sans base** (TypeScript, viem), sans clé, état réduit à un cache reconstructible ; 0008 reste « Proposé » |
| Canal | **Courriel SMTP et journal JSONL** ; critiques à S1, S2, S3 et à l'exploitation ; **bilan quotidien** à tous, dont l'absence signale un veilleur arrêté |
| Fréquence et conservation | **5 minutes** ; rappel des conditions toutes les 24 h ; alertes **conservées 36 mois** |
| Annonce | **Contrôlée seulement** : le veilleur cherche l'identifiant dans les avis, il ne publie rien |

**Veilleur** ([services/veilleur/](../../services/veilleur/README.md))
- **Ce qu'il surveille** :
  - le timelock, avec l'**annonce sous 24 h** ;
  - la Safe : signataires, seuil, modules, garde, transactions hors procédure ;
  - les rôles, l'implémentation du registre, le propriétaire et la clé du paymaster ;
  - la **dépense du paymaster, rapprochée du journal** par `userOpHash`, ou par fenêtre
    pour les lignes anciennes ;
  - le **dépôt** : 50 % et 25 % ;
  - les alertes du journal, le budget journalier, la santé du service.
- **Référence** : `deployments/<chainId>.json`, avec la nouvelle clé
  `depotCiblePaymaster`. Un écart reste en alerte jusqu'au commit qui met la référence à
  jour.
- **Événements et conditions** : un événement est envoyé une fois ; une condition est
  rappelée chaque jour, puis levée.
- **Courriels** : un seul courriel par destinataire et par cycle. Client SMTP sans
  dépendance, avec TLS exigé hors local.
- **Instance publique** possible : sans le journal, n'importe qui peut la faire tourner.
- **27 tests**. Conteneur avec Mailpit v1.34.0 pour l'essai (`essai.env`, adresses
  fictives).

**Service de sponsoring** : `userOpHash` dans chaque ligne « signee », égal au calcul de
viem. **35 tests** dans le conteneur.

**`operation_safe.py alimenter-paymaster <montant | complement>`**
- C'est la seule exception à « la Safe n'envoie pas d'ETH » : `deposer()` exact, vers le
  paymaster en service.
- Contrôles : solde de la Safe et dépôt cible.
- Trois fichiers falsifiés sont refusés.

**Exercice sur Arbitrum Sepolia**, avec une lecture toutes les 30 s et un délai d'annonce
de 60 s (détail dans [0022](../decisions/0022-veilleur-et-alertes.md#démonstration-et-répétition-sur-arbitrum-sepolia-2026-11-25)) :
- **mise en service** : relecture de l'historique sans courriel. Les opérations
  `0x67aa…` et `0x2565…` sont trouvées dans l'avis ; celle du 2026-11-20 n'est pas exigée ;
- **dépôt** :
  - nonce 16 : retrait sous 25 %, alerte « réapprovisionner » ;
  - la trésorerie envoie 0,0001 ETH à la Safe ;
  - nonce 17 : `alimenter-paymaster complement`, levée ;
- **timelock** :
  - nonce 18 : mise à jour vers un leurre (`0x5853…2130`), sans avis ;
  - environ 90 s plus tard, **critique « non annoncée »** ;
  - nonce 19 : annulation avant l'échéance ;
  - « annulation sans avis », puis [avis publié](../annonces/2026-11-25-sepolia-annulation-exercice-veilleur.md)
    et levée ;
- **signataires** :
  - nonce 20 : S3 remplacé par S4, trois critiques ;
  - nonce 21 : rétablissement signé par S4 et S1, levée. La signature de l'ancien S3 est
    refusée ;
- **dépense hors journal**, simulée : avec le journal amputé d'une ligne, **critique**
  avec la fiche de 0021 § 7, et code de sortie 2 ;
- **scénario de bout en bout** réussi : **86 contrôles** (jeton n° 15). Ses deux dépenses
  sont rapprochées **par `userOpHash`**.
- Fichiers d'opération 16 à 21 archivés dans `deployments/operations-421614/`.
- Safe au nonce 24 ; dépôt à 0,00298 ETH.

**Documents**
- Décision [0022](../decisions/0022-veilleur-et-alertes.md) : **Accepté**.
- Mis à jour :
  - index des décisions et tableau du jalon ;
  - renvois dans 0020 et 0021 ;
  - procédure du signataire :
    - réapprovisionnement ;
    - fiches réflexes « signataire changé sans décision », « dépense hors journal » et
      « bilan non reçu » ;
    - table des alertes du veilleur ;
    - exercice trimestriel ;
  - annonces : index, et l'identifiant complet exigé dans chaque avis ;
  - README des déploiements, des opérations, des contrats, du sponsoring ;
  - dossier pour l'auditeur.

**Choix faits sans question, à corriger si besoin**
- **Pas de réponse automatique** : le veilleur ne coupe pas le sponsoring, même devant une
  dépense hors journal.
- **Niveaux de gravité** :
  - toute opération programmée est un avertissement pour **tous**, pas seulement pour
    l'exploitation ;
  - un retrait du dépôt est un avertissement ;
  - les rôles `REVENDEUR` sont de l'info ;
  - les autres rôles sont critiques.
- La Safe hors procédure : les appels prévus sont ceux de 0020 § 4, plus `deposer()` et la
  mise en jeu.
- **Annonces** : exigées pour les opérations programmées depuis le 2026-11-25.
- **Lecture** : 20 blocs de confirmation.
- **Bilan quotidien** à 06:00 UTC.
- `node_modules` copié du scénario, sans npm ; l'image Docker le copie aussi.
- Le leurre `0x5853…2130` n'est pas publié sur Sourcify.

**Aucune démarche externe** : aucun compte SMTP ni cloud, rien poussé. Les courriels sont
restés dans Mailpit, en local.

**Sujets apparus et reportés**
- **Fin de la surveillance**, sur accord de l'utilisateur :
  - fournisseur SMTP et compte, avec l'hébergement de 0016 ;
  - adresses réelles, après la désignation des signataires ;
  - instance d'Arbitrum One : `42161.json`, avis sur le site, second nœud.
- **Modèle C4** (`architechtures/workspace.dsl`) : le service de sponsoring et le veilleur
  n'y figurent pas.
- **Alerte en temps réel** (astreinte, messagerie) pour les changements de signataire, qui
  n'ont aucun délai sur la chaîne : le courriel reste lent.
- Restent des sessions précédentes :
  - fin de la condition 4 (AWS KMS) et coffre du pepper en production ;
  - fin de la condition 3 (désignation, portefeuilles, première cérémonie) ;
  - pousser `registre-audit-rc1` et les commits, sur accord ;
  - consultation des cabinets ;
  - avis du juriste sur 0016 ;
  - `ScenarioCompte.s.sol` ;
  - bundler public et règles ERC-7562 ;
  - republier sur Sourcify les anciennes implémentations ;
  - intégration continue ;
  - `forge fmt` des scripts.

## Prompt de passation

```text
Sujet : à choisir par l'utilisateur. Proposition : représenter dans le modèle C4
(architechtures/workspace.dsl) les services réellement construits en phase 1 (consultation,
sponsoring, veilleur, IPFS) et vérifier la conformité du modèle à l'article 3, avant
d'aborder les applications ; ou, sur accord de l'utilisateur, les démarches externes en
attente (conditions 3 et 4 de 0005, fournisseur SMTP).

Contexte : 0005 accepté. Conditions du premier déploiement sur Arbitrum One :
1. formalités : 0016 chez le juriste, puis ARTCI ;
2. audit externe : préparé (0019), registre-audit-rc1 ; consultation sur accord ;
3. signataires : procédure écrite et répétée (0020) ; restent désignation, portefeuilles,
   première cérémonie, sur accord ;
4. clé de sponsoring : choix fait, démontré et répété (0021) ; reste la clé AWS KMS, sur
   accord ;
5. licence : remplie (0018).
Surveillance : décision 0022 acceptée. Veilleur services/veilleur (sans base ni clé), qui
alerte par courriel (Mailpit en essai), avec un bilan quotidien. Démontré sur Arbitrum
Sepolia : opération non annoncée puis annulée, changement de signataire, dépôt sous 25 % et
alimenter-paymaster, dépense hors journal (simulée). Le journal du sponsoring porte le
userOpHash. Scénario de bout en bout : 86 contrôles (jeton n° 15). Safe au nonce 24.
Voir docs/sessions/2026-11-25-veilleur-alertes.md.

À lire d'abord : CLAUDE.md et constitutions/ ; docs/decisions/README.md ;
docs/decisions/0008-services-et-applications.md ; architechtures/workspace.dsl ;
services/*/README.md.

Contraintes : art. 3 (le modèle C4 doit rester conforme), art. 7 ; 0008 reste « Proposé »
tant que les applications ne sont pas commencées ; ne pas modifier le périmètre audité sans
nouvelle version candidate (0019) ; données fictives seulement ; aucune démarche externe ni
poussée sans accord de l'utilisateur.

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
