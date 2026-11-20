# 0002 — Détention des clés de chiffrement des attestations

- **Statut** : Proposé
- **Date** : 2026-11-06
- **Constitution** : art. 7 (règle 2) — déjà inscrite ; ce dossier en précise la mise en œuvre

## Contexte

L'attestation contient des données personnelles (prix, identité, IMEI). Elle est stockée
chiffrée sur IPFS. Il faut décider qui peut la déchiffrer, sans que le système puisse
jamais le faire seul.

## Décision (orientation)

- La clé des données appartient au **propriétaire**.
- Le **revendeur émetteur** garde un accès en lecture à l'attestation qu'il a émise
  (chiffrement multi-destinataires). Il est légalement tenu de conserver ses factures, et
  c'est par lui que passe une réquisition judiciaire sans le propriétaire (CU3).
- La **perte de clé** est couverte par une récupération qui ne dépend pas uniquement du
  système : gardiens 2 sur 3 au niveau du compte (par exemple un appareil de secours, un
  proche, un service de récupération).
- À la cession, l'ancien propriétaire **ré-enveloppe** la clé pour le nouveau.
- La clé de chiffrement du propriétaire est **distincte** de sa passkey : une passkey sert
  à signer, pas à déchiffrer. Elle est stockée dans le trousseau sécurisé du téléphone et
  couverte par le mécanisme de récupération.

Mise en œuvre cryptographique : voir [0006](0006-attestation.md). Récupération du compte et
de la clé de chiffrement par les gardiens : voir [0015](0015-recuperation-par-gardiens.md).

## Conséquences

- Le système n'a aucune capacité de déchiffrement, même sous contrainte.
- La récupération de compte devient un parcours critique pour l'expérience utilisateur.
