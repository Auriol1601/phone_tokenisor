# Contrat du registre des jetons

Preuve de concept de la phase 1 ([roadmap](../constitutions/roadmap.md)). Conception et
règles : décision [0005](../docs/decisions/0005-contrat-du-registre.md).

| Fichier | Rôle |
|---|---|
| [src/RegistreJetons.sol](src/RegistreJetons.sol) | Registre ERC-721 + AccessControl, proxy UUPS |
| [script/Deployer.s.sol](script/Deployer.s.sol) | Déploiement (testnet uniquement), consigne les adresses dans `deployments/` |
| [script/Scenario.s.sol](script/Scenario.s.sol) | Scénario de bout en bout sur un registre déployé (IMEI fictif) |
| [script/mesurer_couts.py](script/mesurer_couts.py) | Coût réel par transaction (gaz L2, part L1, projection Arbitrum One, dollars) |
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

Les scripts refusent Arbitrum One tant que la décision 0005 n'est pas acceptée. Aucune
clé privée dans le dépôt : le compte de déploiement vit dans le keystore chiffré de
Foundry (`~/.foundry/keystores`).

### 1. Compte de testnet (une fois)

```sh
cast wallet new ~/.foundry/keystores phonetok-sepolia   # demande un mot de passe
cast wallet address --account phonetok-sepolia          # adresse à approvisionner
```

Approvisionner cette adresse en ETH d'Arbitrum Sepolia, environ 0,01 ETH. Les robinets
Arbitrum Sepolia (Alchemy, QuickNode…) exigent souvent un solde sur Ethereum mainnet ;
sinon, obtenir de l'ETH sur Ethereum Sepolia (robinet Google Cloud Web3) puis le déposer
via le contrat Inbox d'Arbitrum Sepolia :

```sh
cast send 0xaAe29B0366299461418F5324a79Afc425BE5ae21 "depositEth()" --value 0.04ether --account phonetok-sepolia --rpc-url https://ethereum-sepolia-rpc.publicnode.com
```

Les fonds arrivent en 10 à 20 minutes.

### 2. Déploiement et vérification

```sh
export ARBITRUM_SEPOLIA_RPC_URL=https://sepolia-rollup.arbitrum.io/rpc
export ETHERSCAN_API_KEY=...   # clé Etherscan v2, hors dépôt (vérification Arbiscan)
forge script script/Deployer.s.sol --rpc-url arbitrum_sepolia --account phonetok-sepolia --sender <adresse du compte> --broadcast --verify
```

`--sender` est obligatoire : sans lui, `msg.sender` vaudrait l'expéditeur fictif de
Foundry et les rôles iraient à une adresse que personne ne contrôle ; le script refuse ce
cas. `--password-file <fichier hors dépôt>` évite la saisie du mot de passe.

Le script écrit les adresses dans `deployments/<chainId>.json` (421614 pour Arbitrum
Sepolia), **avant** l'envoi des transactions : ne le commiter qu'après
`ONCHAIN EXECUTION COMPLETE & SUCCESSFUL`. `ETHERSCAN_API_KEY` doit être définie pour
toute commande `forge verify-contract`, même vers Sourcify (qui, lui, ne s'en sert pas).
Vérification complémentaire sur Sourcify :

```sh
forge verify-contract <implementation> src/RegistreJetons.sol:RegistreJetons --chain 421614 --verifier sourcify
```

Variables facultatives : `ADMINISTRATEUR`, `GESTIONNAIRE_REVENDEURS`, `METTEUR_A_JOUR`
(par défaut, l'adresse qui déploie).

### 3. Scénario de bout en bout et mesure du coût

```sh
forge script script/Scenario.s.sol --rpc-url arbitrum_sepolia --account phonetok-sepolia --sender <adresse du compte> --broadcast --slow
python -I script/mesurer_couts.py broadcast/Scenario.s.sol/421614/run-latest.json
```

Le scénario approvisionne trois comptes jetables (revendeur, propriétaire 1,
propriétaire 2 ; `FINANCEMENT`, défaut 0,001 ETH chacun), puis joue autorisation →
émission → transfert → vol → retour actif → destruction → révocation, avec un IMEI
fictif. `--slow` est obligatoire : chaque transaction doit être minée avant la suivante.

`mesurer_couts.py` lit les reçus (gaz d'exécution L2 et part L1) et projette le coût sur
Arbitrum One (part L1 estimée en lecture seule par le NodeInterface d'Arbitrum One, au
prix courant). Cours de l'ETH : CoinGecko, ou variable `PRIX_ETH_USD`.

## Déploiements

Voir [deployments/](deployments/README.md). Arbitrum Sepolia : registre
`0x43bb930C544036027269B5Fb706b0088389D3524`.
