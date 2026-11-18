# 2026-11-18 — Contrat du registre des jetons (phase 1)

## Bilan

**Fait**
- Projet Foundry dans [contracts/](../../contracts/README.md) : Foundry 1.5.1, solc 0.8.28,
  OpenZeppelin upgradeable v5.7.0 et forge-std v1.17.0 en sous-modules git.
- Contrat [RegistreJetons.sol](../../contracts/src/RegistreJetons.sol) : ERC-721,
  AccessControl, proxy UUPS, stockage ERC-7201. Émission réservée au rôle `REVENDEUR`
  (avec clé publique), unicité par HMAC, CID et revendeur par jeton, statut modifiable par
  le seul détenteur, événements `Emis`, `Transfere`, `StatutModifie`, `Detruit`,
  `RevendeurAutorise`, `RevendeurRevoque`.
- Générateur d'IMEI fictifs (préfixe `00`, Luhn) et HMAC-SHA-256 de test, vérifiés contre
  des vecteurs calculés en Python et la RFC 4231.
- 56 tests : unitaires, fuzzing (1000 essais), 2 invariants, mise à jour UUPS. Tous passent.
- Script de déploiement (testnet uniquement, refuse Arbitrum One), simulé localement.
- Coût en gaz L2 : émission ≈ 210 000, transfert ≈ 43 000, statut ≈ 10 000.

**Décisions** (dossier [0005](../decisions/0005-contrat-du-registre.md), toujours
« Proposé », section « Précisions de la phase 1 »)
- Jeton volé ou perdu : ni transférable ni destructible.
- Toutes les transitions de statut permises, par le seul détenteur.
- Destruction par le détenteur d'un jeton actif ; le HMAC est libéré, réémission possible.
- Timelock et multisignature hors périmètre du code : configuration du déploiement réel.

**Non fait** : déploiement sur Arbitrum Sepolia (pas de compte de testnet approvisionné).

**Sujets apparus et reportés**
- L'indexeur doit relier les jetons successifs d'un même HMAC (destruction puis
  réémission).
- Format de la clé publique du revendeur : dépend de la décision 0006 (attestation).
- Confirmer auprès de la GSMA que le préfixe `00` est bien réservé aux IMEI de test.
- Licence du code (actuellement `UNLICENSED`) : à choisir, en lien avec la mission 6.
- Clé du détenteur compromise : un voleur pourrait repasser le jeton « actif ». Relève de
  la récupération de compte (décision 0007).

## Prompt de passation

```text
Sujet : déploiement du registre sur Arbitrum Sepolia et mesure du coût réel (phase 1).

Contexte : le contrat du registre existe et est testé (voir
docs/sessions/2026-11-18-contrat-registre.md). Il n'a été déployé qu'en simulation
locale. Le jalon 1 → 2 exige de mesurer le coût réel des opérations.

À lire d'abord :
- CLAUDE.md et constitutions/ (mission, pile technologique, roadmap) ;
- docs/decisions/0003 (Arbitrum One), 0004 (frais sponsorisés), 0005 (contrat du
  registre, section « Précisions de la phase 1 ») ;
- contracts/README.md, contracts/src/RegistreJetons.sol, contracts/script/Deployer.s.sol.

Contraintes :
- art. 7 règle 7 : uniquement des données fictives (générateur test/utils/ImeiFictif.sol) ;
- aucun déploiement sur Arbitrum One (0005 non accepté) ;
- aucune clé privée dans le dépôt : keystore Foundry (cast wallet import) ou variable
  d'environnement hors dépôt.

Prérequis côté porteur du projet : une adresse de testnet approvisionnée en ETH
d'Arbitrum Sepolia (robinet).

Objectif et livrables :
- registre déployé sur Arbitrum Sepolia, code vérifié sur l'explorateur ;
- un script qui joue le scénario émission → transfert → déclaration de vol → retour actif
  → destruction avec des IMEI fictifs ;
- coût réel de chaque opération (gaz L2, part L1, équivalent en dollars), consigné dans
  le dossier 0005 ou 0004 ;
- adresses déployées consignées dans le dépôt.

Points à trancher pendant la session :
- où consigner les adresses déployées (fichier par réseau ?) ;
- qui détient les rôles sur le testnet (une seule adresse, ou déjà séparées ?).

Hors sujet : paymaster et comptes ERC-4337, IPFS, attestation SD-JWT, service de
consultation, applications, timelock et multisignature.

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
