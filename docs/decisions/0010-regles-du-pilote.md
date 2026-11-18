# 0010 — Règles du pilote : revendeurs et déclaration de vol

- **Statut** : Proposé — valable pour le pilote, à réexaminer en phase 4
- **Date** : 2026-11-09
- **Constitution** : aucun article modifié

## Contexte

Deux questions ouvertes bloquent le pilote : qui autorise un revendeur à émettre, et faut-il
valider une déclaration de vol avant de l'afficher ?

## Décision proposée

**Revendeurs**
- **Liste blanche gérée par l'éditeur** : l'éditeur attribue le rôle `REVENDEUR` aux
  revendeurs pilotes (voir [0005](0005-contrat-du-registre.md)).

**Déclaration de vol**
- **Immédiate**, faite par le **détenteur du jeton**, seul habilité à la faire.
- Affichée comme « déclaré volé par le propriétaire ».
- Le **numéro de plainte** est un champ facultatif qui renforce le statut affiché
  (« déclaré volé, plainte enregistrée »).
- L'application renvoie la victime vers le dépôt de plainte et le blocage IMEI par son
  opérateur, que le système complète sans les remplacer.

## Options écartées pour le pilote

- **Validation par la PLCC ou par dépôt de plainte obligatoire** avant affichage : plus
  robuste contre les abus, mais suppose une coopération formalisée qui n'existe pas encore.

## Conséquences

- Le risque d'abus est faible : seul le détenteur peut déclarer son propre téléphone volé.
- Un dispositif d'agrément et une validation des déclarations sont à instruire en phase 4.
