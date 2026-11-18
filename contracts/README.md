# Contrat du registre des jetons

Preuve de concept de la phase 1 ([roadmap](../constitutions/roadmap.md)). Conception et
règles : décision [0005](../docs/decisions/0005-contrat-du-registre.md).

| Fichier | Rôle |
|---|---|
| [src/RegistreJetons.sol](src/RegistreJetons.sol) | Registre ERC-721 + AccessControl, proxy UUPS |
| [script/Deployer.s.sol](script/Deployer.s.sol) | Déploiement (testnet uniquement) |
| [test/utils/ImeiFictif.sol](test/utils/ImeiFictif.sol) | Générateur d'IMEI fictifs (préfixe `00`, Luhn) et HMAC de test |
| [test/](test/) | Tests unitaires, fuzzing, invariants, mise à jour UUPS |

**Données fictives uniquement** (constitution, art. 7 règle 7) : le pepper de
`ImeiFictif.sol` est public et ne sert qu'aux tests.

## Installation

Prérequis : [Foundry](https://getfoundry.sh) (testé avec 1.5.1).

```sh
git submodule update --init --recursive
cd contracts
forge build
forge test                # tests unitaires, fuzzing (1000 essais), invariants
forge test --gas-report   # coût en gaz par fonction
```

## Déploiement sur Arbitrum Sepolia

Le script refuse Arbitrum One tant que la décision 0005 n'est pas acceptée.

```sh
export ARBITRUM_SEPOLIA_RPC_URL=https://sepolia-rollup.arbitrum.io/rpc
forge script script/Deployer.s.sol --rpc-url arbitrum_sepolia --account <compte-keystore> --broadcast
```

Variables facultatives : `ADMINISTRATEUR`, `GESTIONNAIRE_REVENDEURS`, `METTEUR_A_JOUR`
(par défaut, l'adresse qui déploie).
