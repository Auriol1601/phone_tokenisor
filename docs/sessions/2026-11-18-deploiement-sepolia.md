# 2026-11-18 — Déploiement du registre sur Arbitrum Sepolia et coût réel (phase 1)

## Bilan

**Fait**
- Scripts ([contracts/](../../contracts/README.md)) :
  - `Deployer.s.sol` consigne les adresses dans `deployments/<chainId>.json` et refuse de
    s'exécuter sans `--sender` ;
  - `Scenario.s.sol` joue autorisation → émission → transfert → vol → retour actif →
    destruction → révocation, avec trois comptes jetables et un IMEI fictif ;
  - `mesurer_couts.py` lit les reçus et projette le coût sur Arbitrum One (part L1 estimée
    en lecture seule par le NodeInterface), en dollars.
- Compte de testnet `0x267341DB1EE209465dC285e894a13BF847274391` : keystore Foundry
  `phonetok-sepolia`, mot de passe et clé Etherscan dans `~/.foundry/` (hors dépôt).
  Approvisionné par le robinet Google Cloud (Ethereum Sepolia), puis par un dépôt via
  l'Inbox d'Arbitrum Sepolia. Le robinet Alchemy exige un solde sur Ethereum mainnet. Il
  reste environ 0,037 ETH de test.
- **Registre déployé** sur Arbitrum Sepolia : proxy
  `0x43bb930C544036027269B5Fb706b0088389D3524`, implémentation
  `0xeF8735f2121d9C8f84F09Ee60161Fa87f4c90D28`, code vérifié sur Arbiscan et Sourcify.
- **Scénario passé** sur Arbitrum Sepolia (10 transactions, HMAC libéré à la fin).
- **Coût réel mesuré** sur Arbitrum One : émission ≈ 0,0085 $, transfert ≈ 0,0024 $,
  changement de statut ≈ 0,0013 $, destruction ≈ 0,0022 $ (ETH à 1 762 $, prix de base
  0,020 gwei). La part L1 représente 1 à 5 % du coût. Sur Arbitrum Sepolia, le prix L1
  est nul : la part L1 ne s'y mesure pas.
- Incident : un premier déploiement sans `--sender` a attribué les rôles à l'expéditeur
  fictif de Foundry. Ce proxy (`0x8C6A…13FA`) est abandonné, et le script refuse
  désormais ce cas.
- 56 tests passent toujours.

**Décisions** (dossier [0005](../decisions/0005-contrat-du-registre.md), section
« Déploiement sur Arbitrum Sepolia » ; estimation de [0004](../decisions/0004-frais-sponsorises.md)
remplacée)
- Adresses : un fichier JSON par réseau, `contracts/deployments/<chainId>.json`.
- Rôles sur le testnet : une seule adresse d'administration ; acteurs du scénario
  jetables.
- `--sender` obligatoire au déploiement.

**Jalon 1 → 2** : le coût réel est mesuré. Le scénario couvre émission, transfert et
déclaration de vol, mais pas encore la preuve de possession ni la consultation par IMEI
(qui dépendent de 0006 et 0008).

**Sujets apparus et reportés**
- Surcoût d'une opération passant par un compte ERC-4337 et un paymaster (0004, 0007) :
  à mesurer.
- Le fichier `deployments/<chainId>.json` est écrit avant l'envoi des transactions. On
  pourrait l'écrire à partir de `broadcast/…/run-latest.json` une fois l'exécution
  confirmée.
- Réseau privé de l'environnement de travail : coupures ponctuelles vers certains RPC
  publics. Le RPC `arbitrum-one-rpc.publicnode.com` a servi pour les gros appels.
- Restent de la session précédente : indexeur et réémission d'un même HMAC, format de la
  clé publique du revendeur (0006), préfixe `00` à confirmer auprès de la GSMA, licence du
  code, clé du détenteur compromise (0007).

## Prompt de passation

```text
Sujet : preuve de concept du compte intelligent ERC-4337 protégé par passkey et du
paymaster, sur Arbitrum Sepolia, et mesure de leur surcoût (phase 1).

Contexte : le registre des jetons est déployé et vérifié sur Arbitrum Sepolia (proxy
0x43bb930C544036027269B5Fb706b0088389D3524). Le scénario de bout en bout y passe avec des
comptes classiques, et le coût réel est mesuré (émission ≈ 0,0085 $ sur Arbitrum One).
Voir docs/sessions/2026-11-18-deploiement-sepolia.md. Il manque la brique « l'utilisateur
ne paie jamais et ne manipule aucun crypto-actif » (art. 7 règle 6, décision 0004).

À lire d'abord :
- CLAUDE.md et constitutions/ (mission, pile technologique, roadmap) ;
- docs/decisions/0004 (frais sponsorisés), 0007 (portefeuille Safe / Pimlico, proposé),
  0005 (section « Déploiement sur Arbitrum Sepolia ») ;
- contracts/README.md, contracts/deployments/README.md, contracts/script/Scenario.s.sol,
  contracts/script/mesurer_couts.py.

Contraintes :
- art. 7 règle 7 : uniquement des données fictives (test/utils/ImeiFictif.sol) ;
- art. 7 règle 3 et pile technologique : aucun fournisseur dont la disparition
  invaliderait les preuves ; mode de repli sans paymaster (0004) ;
- aucun déploiement sur Arbitrum One ; aucune clé ni secret dans le dépôt. Le compte de
  testnet est le keystore Foundry « phonetok-sepolia » (0x267341DB…4391), mot de passe
  dans ~/.foundry/phonetok-sepolia.mdp, clé Etherscan dans ~/.foundry/etherscan.cle ;
- Foundry est dans ~/.foundry/bin (un paquet npm « forge » le masque dans le PATH) ;
  toujours passer --sender au déploiement.

Objectif et livrables :
- un compte intelligent ERC-4337 signé par une clé P-256 (passkey simulée en test)
  détient un jeton du registre de Sepolia ;
- transfert et déclaration de vol par ce compte, frais payés par un paymaster ;
- démonstration du mode de repli : sans paymaster, le compte paie lui-même ;
- surcoût mesuré par rapport aux opérations directes, consigné dans 0004 ou 0007.

Points à trancher pendant la session :
- Safe + module passkey ou autre implémentation de compte (0007 est « Proposé ») ;
- paymaster de Pimlico ou paymaster vérifiant (contrat propre) pour la preuve de concept ;
- la décision 0007 peut-elle passer « Accepté » à l'issue de la session ?

Hors sujet : attestation SD-JWT et IPFS (0006), service de consultation, applications,
indexeur, timelock et multisignature.

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
