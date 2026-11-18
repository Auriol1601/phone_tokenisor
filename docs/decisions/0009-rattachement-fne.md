# 0009 — Le jeton se rattache à la FNE, il ne remplace pas la facture

- **Statut** : Accepté
- **Date** : 2026-11-09
- **Constitution** : art. 1, art. 7 (règle 5)

## Contexte

En Côte d'Ivoire, la facture normalisée électronique (FNE), émise via la plateforme de la
DGI, est désormais obligatoire. Le reçu normalisé électronique (RNE) couvre la vente au
détail. La mission initiale disait que le jeton « remplace la facture papier », ce qui
n'est plus tenable (voir [cadrelegal-ci.md](../recherche/cadrelegal-ci.md) §3).

## Décision

- La facture légale d'une vente reste la **FNE ou le RNE**.
- Le jeton remplace la **copie papier remise à l'acheteur**, et la rend portable,
  vérifiable et sélective.
- L'attestation contient la **référence de la FNE ou du RNE** (numéro et empreinte), comme
  champ divulgable sélectivement.

## Conséquences

- Renforce le CU3 sans propriétaire : la facture existe aussi chez la DGI.
- Piste pour la phase 4 : préremplir l'attestation à partir de la plateforme FNE, si la DGI
  propose une API.
