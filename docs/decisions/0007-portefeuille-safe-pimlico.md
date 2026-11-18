# 0007 — Portefeuille : compte Safe, Pimlico

- **Statut** : Proposé — à confirmer au jalon 1 avec les coûts mesurés
- **Date** : 2026-11-09
- **Constitution** : aucun article modifié (met en œuvre [0004](0004-frais-sponsorises.md))

## Contexte

La décision [0004](0004-frais-sponsorises.md) impose un compte intelligent ERC-4337 avec
passkey et un paymaster. Il faut choisir l'implémentation du compte et le fournisseur de
bundler et de paymaster.

## Décision proposée

- **Compte Safe** avec module passkey : standard ouvert et audité, déployé sur Arbitrum,
  qui gère nativement les gardiens de récupération (voir
  [0002](0002-detention-des-cles.md)).
- **Pimlico** comme bundler et paymaster, via **permissionless.js** : basé sur viem, comme
  le backend.

## Options

Alternatives pour le compte : ZeroDev, Coinbase Smart Wallet. Alternatives pour le
bundler / paymaster : Alchemy, Coinbase Developer Platform.

## Conséquences

- Le fournisseur de bundler / paymaster est remplaçable par tout autre fournisseur ERC-4337
  sans changer les comptes des utilisateurs.
