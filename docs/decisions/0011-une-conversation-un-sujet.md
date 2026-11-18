# 0011 — Méthode de travail : une conversation, un sujet, une passation

- **Statut** : Accepté
- **Date** : 2026-11-18
- **Constitution** : ajout de l'article 11

## Contexte

Le projet avance par conversations successives avec un assistant. Une conversation qui
traite plusieurs sujets se disperse, et ce qui n'est dit que dans la conversation se perd
d'une conversation à l'autre.

## Décision

- Chaque conversation porte sur **un seul sujet**, annoncé dès le début.
- Elle se termine par un **prompt de passation** qui ouvre la conversation suivante.
- Ce prompt est **enregistré** dans [docs/sessions/](../sessions/README.md) et commité, avec un
  bilan de la conversation.
- Toute décision prise en conversation est consignée dans un dossier de décision. Rien
  d'important ne reste uniquement dans la conversation.
- Un sujet qui émerge en cours de route n'est pas traité : il est noté dans les questions
  ouvertes ou dans le prompt de passation.

## Conséquences

- Le fichier [CLAUDE.md](../../CLAUDE.md) à la racine rappelle cette règle à chaque nouvelle
  conversation.
- Le journal `docs/sessions/` retrace l'enchaînement des sujets.
