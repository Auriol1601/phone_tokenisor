# Contrat du registre des jetons

Preuve de concept de la phase 1 ([roadmap](../constitutions/roadmap.md)). Conception et
règles : décision [0005](../docs/decisions/0005-contrat-du-registre.md).

| Fichier | Rôle |
|---|---|
| [src/RegistreJetons.sol](src/RegistreJetons.sol) | Registre ERC-721 + AccessControl, proxy UUPS |
| [src/PaymasterRegistre.sol](src/PaymasterRegistre.sol) | Paymaster ERC-4337 de l'éditeur, limité au registre, sponsoring signé (décision 0007) |
| [script/DeployerGouverne.s.sol](script/DeployerGouverne.s.sol) | **Déploiement réel** : Safe de l'éditeur, timelock, registre et paymaster ; aucun rôle à l'adresse de déploiement ; refuse Arbitrum One tant que les conditions du premier déploiement de la décision 0005 ne sont pas remplies |
| [script/TransfererGouvernance.s.sol](script/TransfererGouvernance.s.sol) | Confie la gouvernance d'un déploiement existant à une Safe et à un timelock, puis l'adresse qui détenait les rôles y renonce |
| [script/MiseAJourGouvernee.s.sol](script/MiseAJourGouvernee.s.sol) | Mise à jour sous timelock : `proposer()` (la Safe programme), `executer()` (n'importe qui, après le délai), `annuler()` |
| [script/utils/Gouvernance.sol](script/utils/Gouvernance.sol) | Configuration de gouvernance (création, transfert, vérification, transactions Safe), commune aux scripts et aux tests |
| [script/utils/ScriptEditeur.sol](script/utils/ScriptEditeur.sol) | Opérations de l'éditeur dans les scripts : directes, ou par la Safe signée par les keystores des signataires |
| [script/Deployer.s.sol](script/Deployer.s.sol) | Déploiement de la phase 1 (testnet uniquement, une seule adresse détient les rôles) |
| [script/DeployerPaymaster.s.sol](script/DeployerPaymaster.s.sol) | Déploiement et alimentation du paymaster (testnet uniquement) |
| [script/Scenario.s.sol](script/Scenario.s.sol) | Scénario de bout en bout sur un registre déployé (IMEI fictif) |
| [script/ScenarioCompte.s.sol](script/ScenarioCompte.s.sol) | Même scénario avec des comptes Safe protégés par passkey : sponsorisé, puis mode de repli |
| [script/PreuvePossession.s.sol](script/PreuvePossession.s.sol) | Preuve de possession (CU1) sur le testnet : jeton émis vers un compte Safe, défi signé par la passkey, vecteur public |
| [script/verifier_preuve.sh](script/verifier_preuve.sh) | Vérification d'une preuve par un tiers, avec `cast` et un nœud public seulement (décision 0012) |
| [script/JeuConsultation.s.sol](script/JeuConsultation.s.sol) | Jetons d'IMEI fictifs connus (actif, volé, perdu) pour le service de consultation (décision 0013) |
| [script/mesurer_couts.py](script/mesurer_couts.py) | Coût réel par transaction (gaz L2, part L1, projection Arbitrum One, dollars) |
| [test/utils/ImeiFictif.sol](test/utils/ImeiFictif.sol) | Générateur d'IMEI fictifs (préfixe `00`, Luhn) et HMAC de test |
| [test/utils/CompteSafePasskey.sol](test/utils/CompteSafePasskey.sol) | Compte Safe + passkey simulée : adresse, `initCode`, opérations ERC-4337, signature WebAuthn |
| [test/utils/PreuvePossession.sol](test/utils/PreuvePossession.sol) | Défi EIP-712 et vérification de référence (ownerOf, ERC-1271, ERC-6492, statut) |
| [test/Gouvernance.t.sol](test/Gouvernance.t.sol) | Gouvernance : mise à jour par le timelock, exécution anticipée refusée, annulation, revendeurs, gel irréversible, transfert sans rôle résiduel |
| [test/GouvernanceSafe.t.sol](test/GouvernanceSafe.t.sol) | Même gouvernance avec une vraie Safe 2 sur 3, sur une copie d'Arbitrum Sepolia ; déploiement réel répété sur une copie d'Arbitrum One |
| [test/CompatibiliteMiseAJour.t.sol](test/CompatibiliteMiseAJour.t.sol) | Contrôle du stockage avant une mise à jour : emplacements ERC-7201 figés ; mise à jour du registre déployé par son timelock, sur une copie de la chaîne, état comparé avant et après |
| [test/](test/) | Tests unitaires, fuzzing, invariants, mise à jour UUPS |

**Données fictives uniquement** (constitution, art. 7 règle 7) : le pepper de
`ImeiFictif.sol` est public et ne sert qu'aux tests.

**Licence** : Apache-2.0 ([LICENSE](../LICENSE), décision
[0018](../docs/decisions/0018-licence-du-code.md)). Les sous-modules de `lib/` gardent la
leur.

**Audit externe** (avant le premier déploiement sur Arbitrum One) : version candidate
`registre-audit-rc1`, [dossier pour l'auditeur](../docs/audit/registre/dossier-auditeur.md),
[cahier des charges](../docs/audit/registre/cahier-des-charges.md). Voir
[Avant une version candidate](#avant-une-version-candidate-décision-0019).

## Installation

Prérequis : [Foundry](https://getfoundry.sh) (testé avec 1.5.1).

```sh
git submodule update --init --recursive
cd contracts
forge build
forge test                # tests unitaires, fuzzing (1000 essais), invariants
forge test --gas-report   # coût en gaz par fonction
```

Les tests de [CompteSafePasskey.t.sol](test/CompteSafePasskey.t.sol),
[RecuperationGardiens.t.sol](test/RecuperationGardiens.t.sol) et
[GouvernanceSafe.t.sol](test/GouvernanceSafe.t.sol) s'exécutent sur une copie d'Arbitrum
Sepolia (vrais contrats Safe et point d'entrée) ; ils sont ignorés si
`ARBITRUM_SEPOLIA_RPC_URL` n'est pas défini. Le déploiement réel est aussi répété sur une
copie locale d'Arbitrum One si `ARBITRUM_ONE_RPC_URL` est défini (rien n'est diffusé).

Le paquet npm `forge` peut masquer Foundry dans le `PATH` : utiliser `~/.foundry/bin/forge`.

### Avant une version candidate (décision 0019)

Couverture : 100 % exigé, sans régression, pour le registre, le paymaster et
`Gouvernance.sol`. Les copies de chaîne doivent être actives :

```sh
export ARBITRUM_SEPOLIA_RPC_URL=https://sepolia-rollup.arbitrum.io/rpc
export ARBITRUM_ONE_RPC_URL=https://arb1.arbitrum.io/rpc
export DEPLOIEMENT_RPC_URL=$ARBITRUM_SEPOLIA_RPC_URL
forge coverage --report summary --no-match-coverage "(test|lib)/"
```

Analyse statique : Slither et Wake (`uv tool install slither-analyzer eth-wake`), avec
`~/.foundry/bin` en tête du `PATH`. Chaque résultat du périmètre est trié dans
[analyse-statique.md](../docs/audit/registre/analyse-statique.md).

```sh
slither . --foundry-compile-all --filter-paths "lib/|test/" --exclude-dependencies
slither-check-upgradeability . RegistreJetons
wake up config   # dans une copie ; retirer "script" des exclude_paths de wake.toml
wake detect all --min-impact info
```

Empreintes à consigner dans le dossier pour l'auditeur :

```sh
forge inspect RegistreJetons deployedBytecode | cast keccak
forge inspect PaymasterRegistre deployedBytecode | cast keccak
```

## Déploiement sur Arbitrum Sepolia

Les scripts refusent Arbitrum One. Ceux de test (scénarios, jeux de données) le refusent
toujours. Le déploiement gouverné le refuse tant que les conditions du premier déploiement
de la décision 0005 ne sont pas remplies : formalités légales, audit externe, signataires,
clé de sponsoring, licence. Aucune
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
toute commande `forge verify-contract`. Vérification complémentaire sur Sourcify :
`forge verify-contract --verifier sourcify` interroge Etherscan avec Foundry 1.5.1, et
échoue sans clé valide (constat du 2026-11-25). Le script suivant soumet directement
l'entrée JSON standard du compilateur à l'API v2 de Sourcify, qui transmet aussi à
Arbiscan :

```sh
python -I script/publier_sourcify.py <adresse> src/RegistreJetons.sol:RegistreJetons <hash de la tx de création> --chaine 421614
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

### 4. Comptes intelligents et paymaster (décision 0007)

```sh
forge script script/DeployerPaymaster.s.sol --rpc-url arbitrum_sepolia --account phonetok-sepolia --sender <adresse du compte> --broadcast --slow --verify
forge script script/ScenarioCompte.s.sol --rpc-url arbitrum_sepolia --account phonetok-sepolia --sender <adresse du compte> --broadcast --slow
python -I script/mesurer_couts.py broadcast/ScenarioCompte.s.sol/421614/run-latest.json
```

`DeployerPaymaster` déploie le paymaster pour le registre de `deployments/<chainId>.json`,
l'alimente (`DEPOT`, défaut 0,003 ETH) et y consigne son adresse, l'ancien passant sous
`paymasterPrecedent`. Il sert aussi à la **rotation** de la clé de sponsoring (décision
[0021](../docs/decisions/0021-cle-de-sponsoring-en-coffre.md)) :
- `SIGNATAIRE_SPONSOR` : adresse de la clé générée dans le coffre du
  [service de sponsoring](../services/sponsoring/README.md). Le script la refuse si elle est
  l'adresse de déploiement ou un signataire de la Safe ;
- `PROPRIETAIRE_PAYMASTER` : par défaut la Safe consignée ;
- ensuite, la Safe retire le dépôt de l'ancien :
  `operation_safe.py preparer retirer-fonds <vers> tout <ancien paymaster>`.

Sans `SIGNATAIRE_SPONSOR`, la clé est l'adresse qui déploie : c'était le cas du premier
paymaster, le 2026-11-18.

`ScenarioCompte` émet un jeton vers un compte Safe A pas encore déployé. A, sans ETH,
déclare le vol, revient à « actif » et cède le jeton à B, tout cela payé par le paymaster ;
B, sans paymaster, paie lui-même (mode de repli) ; A détruit enfin le jeton. L'adresse qui
diffuse sert de **bundler** (elle appelle `EntryPoint.handleOps`) et de **service de
sponsoring** : elle doit être le signataire du paymaster. Depuis la rotation du 2026-11-25,
la clé du paymaster en service est dans un coffre. Rejouer `ScenarioCompte` demande donc
un paymaster de test déployé sans `SIGNATAIRE_SPONSOR`. Le scénario de bout en bout
([scenario/](../scenario/README.md)) passe, lui, par le service de sponsoring. Les passkeys
sont simulées par des clés P-256 jetables.

`mesurer_couts.py` décode chaque `handleOps`, vérifie le succès de l'opération
(`UserOperationEvent` : un échec n'annule pas la transaction) et donne le gaz facturé au
payeur.

**Limites de gaz** : la simulation de `forge script` sous-estime le gaz d'exécution (tout
s'y enchaîne dans un seul contexte). Les limites de `ScenarioCompte` viennent de
`cast estimate` sur la chaîne ; à revoir si le registre change.

### 5. Preuve de possession (décision 0012)

```sh
forge script script/PreuvePossession.s.sol --rpc-url arbitrum_sepolia --account phonetok-sepolia --sender <adresse du compte> --broadcast --slow
sh script/verifier_preuve.sh deployments/preuve-possession-421614.json
```

Le script émet un jeton vers un compte Safe protégé par une passkey simulée, déploie le
compte par la fabrique Safe, puis écrit un défi signé dans
`deployments/preuve-possession-<chainId>.json` (données publiques, aucune clé).
`verifier_preuve.sh` fait ce que ferait n'importe quel tiers : il recalcule le condensat
EIP-712 avec `cast`, puis lit `ownerOf`, le statut et `isValidSignature` (ERC-1271) par
`eth_call`. Passé l'échéance du défi, il le signale ; la signature reste vérifiable tant
que le compte détient le jeton.

## Déploiements

Voir [deployments/](deployments/README.md). Arbitrum Sepolia : registre
`0x43bb930C544036027269B5Fb706b0088389D3524`, paymaster
`0xFFE024B2823915B163f141e2EE8114E61C426085`.

### 6. Gouvernance : timelock et Safe de l'éditeur (décision 0005)

Configuration : `TimelockController` d'OpenZeppelin (7 jours hors testnet ; la Safe propose
et annule ; tout le monde exécute après le délai ; aucun administrateur extérieur), Safe
v1.4.1 2 sur 3. Le registre donne `DEFAULT_ADMIN_ROLE` et `METTEUR_A_JOUR` au timelock,
`GESTIONNAIRE_REVENDEURS` à la Safe ; le paymaster appartient à la Safe.
`METTEUR_A_JOUR` s'administre lui-même : le gel (renonciation du timelock) est irréversible.

Signataires de test (testnet seulement ; en production, portefeuilles matériels) : trois
keystores hors dépôt, `phonetok-signataire-1` à `-3`, mots de passe dans
`~/.foundry/phonetok-signataire-N.mdp`.

```sh
# Déploiement réel (refusé sur Arbitrum One) : l'adresse de déploiement ne reçoit aucun rôle.
SIGNATAIRES=<a1>,<a2>,<a3> SEUIL=2 DELAI=604800 SIGNATAIRE_SPONSOR=<clé du sponsoring> \
  forge script script/DeployerGouverne.s.sol --rpc-url <réseau> \
  --account <compte> --sender <adresse> --broadcast --slow --verify

# Déploiement existant (Arbitrum Sepolia) : transfert, puis renonciation de l'adresse de testnet.
SIGNATAIRES=<a1>,<a2>,<a3> SEUIL=2 DELAI=300 \
  forge script script/TransfererGouvernance.s.sol --rpc-url arbitrum_sepolia \
  --account phonetok-sepolia --sender <adresse> --broadcast --slow --verify

# Mise à jour : la Safe programme (2 signataires), puis n'importe qui exécute après le délai.
K="$HOME/.foundry"
forge script script/MiseAJourGouvernee.s.sol --sig "proposer()" --rpc-url arbitrum_sepolia \
  --account phonetok-sepolia --password-file "$K/phonetok-sepolia.mdp" \
  --account phonetok-signataire-1 --password-file "$K/phonetok-signataire-1.mdp" \
  --account phonetok-signataire-2 --password-file "$K/phonetok-signataire-2.mdp" \
  --sender <adresse du relais> --broadcast --slow --verify
forge script script/MiseAJourGouvernee.s.sol --sig "executer()" --rpc-url arbitrum_sepolia \
  --account phonetok-sepolia --password-file "$K/phonetok-sepolia.mdp" \
  --sender <adresse du relais> --broadcast --slow
```

**Avant de proposer une mise à jour** (décision 0005, procédure, étape 1) : la nouvelle
implémentation est déployée et vérifiée, puis on contrôle la disposition du stockage.
`forge inspect storageLayout` ne sert à rien ici : tout le stockage est en espaces de noms
ERC-7201, et sa sortie est vide. Le contrôle se fait par :

```sh
DEPLOIEMENT_RPC_URL=<réseau> IMPLEMENTATION_CANDIDATE=<adresse vérifiée> \
  forge test --match-contract CompatibiliteMiseAJour
```

`test_DispositionDuStockageFigee` fige l'emplacement de chaque champ, le nôtre et ceux
d'OpenZeppelin. `test_MiseAJourDuRegistreDeploye` fait passer la mise à jour par le vrai
timelock, sur une copie de la chaîne : la Safe programme, puis un tiers exécute. Il compare
ensuite chaque jeton (détenteur, HMAC, revendeur, statut, CID, `tokenURI`, clé du
revendeur), les rôles et l'auto-administration de `METTEUR_A_JOUR`. Sans
`IMPLEMENTATION_CANDIDATE`, il prend le code courant. Si un test échoue, on ne propose
pas.

Les options `--account` et `--password-file` se répètent, une par compte ; un chemin
contenant une espace doit être entre guillemets. L'opération en cours est consignée dans
`deployments/mise-a-jour-<chainId>.json`. Avant l'échéance, l'exécution est refusée par le
timelock (`TimelockUnexpectedOperationState`) ; un tiers peut le constater par `cast call`.

**Signature par portefeuille matériel** (décision 0020) : `vm.sign`, utilisé par
`ScriptEditeur`, ne fonctionne pas avec un Ledger ou un Trezor. Les scripts ci-dessus ne
signent donc pour la Safe qu'avec des keystores de test. En production, les transactions de
la Safe passent :
- par Safe{Wallet} ;
- ou par l'outil autonome [script/operation_safe.py](script/operation_safe.py), qui ne
  dépend d'aucun service de Safe (Python 3 et `cast`).

Dans les deux cas, l'outil vérifie avant toute signature. Procédure des signataires :
[docs/exploitation/procedure-signature-safe.md](../docs/exploitation/procedure-signature-safe.md).

```sh
python -I script/operation_safe.py autotest                       # vecteurs de Sepolia
python -I script/operation_safe.py preparer programmer-mise-a-jour <implémentation> --sortie op.json
python -I script/operation_safe.py verifier op.json               # décodage, condensats, état de la chaîne
python -I script/operation_safe.py signer op.json -- --ledger     # ou --trezor ; --account <keystore> sur le testnet
python -I script/operation_safe.py executer op.json -- --account <relais>
python -I script/operation_safe.py examiner <id de l'opération>   # par n'importe qui, pendant le délai
python -I script/operation_safe.py preparer alimenter-paymaster complement   # réapprovisionner le dépôt (0022)
python -I script/operation_safe.py executer-timelock <id> -- --account <relais>
```

Types d'opérations préparées :
- `autoriser-revendeur` et `revoquer-revendeur` ;
- `programmer-mise-a-jour` et `annuler` ;
- `retirer-fonds` ;
- `remplacer-signataire`.

Les scripts de la phase 1 qui autorisent un revendeur (`Scenario`, `ScenarioCompte`,
`PreuvePossession`, `JeuConsultation`) passent désormais par la Safe quand l'adresse qui
diffuse n'a pas le rôle : leur fournir les keystores des signataires de la même façon.
