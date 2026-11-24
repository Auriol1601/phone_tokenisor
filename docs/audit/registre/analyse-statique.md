# Analyse statique de la version candidate `registre-audit-rc1`

Règle : décision [0019](../../decisions/0019-preparation-audit-registre.md). Deux outils sont
passés sur chaque version candidate. Chaque résultat qui touche le périmètre est trié :
**corrigé**, **faux positif** justifié, ou **accepté** avec sa raison. Aucun résultat haut
ou moyen n'est laissé sans justification. Les résultats des scripts de testnet, hors
périmètre, sont décomptés sans tri détaillé.

Passage du **2026-11-24**, sur le code de l'étiquette (sources identiques à celles du
[dossier pour l'auditeur](dossier-auditeur.md#1-version-à-auditer)).

## Outils

| Outil | Version | Commande (depuis `contracts/`) |
|---|---|---|
| **Slither** (Trail of Bits) | 0.11.6 | `slither . --foundry-compile-all --filter-paths "lib/\|test/" --exclude-dependencies` |
| Slither, contrôle d'évolutivité | 0.11.6 | `slither-check-upgradeability . RegistreJetons` |
| **Wake** (Ackee Blockchain) | 5.0.0 | `wake up config`, puis retirer `script` des `exclude_paths` de `wake.toml`, puis `wake detect all --min-impact info` |

Installation : `uv tool install slither-analyzer` et `uv tool install eth-wake`. Foundry
doit être dans le `PATH` : `~/.foundry/bin` avant le paquet npm `forge`.

**Aderyn** (Cyfrin), prévu au départ, **a été retiré par son éditeur**. Son installateur
officiel affiche « Aderyn has been retired and is no longer maintained » ; les archives
des versions 0.6.4 à 0.6.8 ne sont plus téléchargeables (vérifié le 2026-11-24). Wake le
remplace.

## Synthèse

| Outil | Résultats | dans `src/` | dans les scripts du périmètre | Réels |
|---|--:|--:|--:|--:|
| Slither | 101 | 6 | 51 | **0** |
| Slither, évolutivité | 1 | 1 | — | **0** |
| Wake | 100 | 7 | 48 | **0** |

Les scripts du périmètre sont `Gouvernance.sol`, `ScriptEditeur.sol`, `DeployerGouverne`
et `MiseAJourGouvernee`.

## Tri des résultats du périmètre

| Outil | Détecteur (impact / confiance) | Emplacement | Tri | Justification |
|---|---|---|---|---|
| Slither | `unused-return` (moyen / moyen) | `PaymasterRegistre._rawSignatureValidation` : 3ᵉ valeur de `ECDSA.tryRecoverCalldata` ignorée | faux positif | la 3ᵉ valeur (argument de l'erreur) n'est utile que pour un message ; l'erreur elle-même est testée |
| Slither | `dead-code` (info) | `PaymasterRegistre._rawSignatureValidation` « jamais utilisée » | faux positif | surcharge d'une fonction interne virtuelle appelée par `PaymasterSigner` d'OpenZeppelin ; testée (P2) |
| Slither | `naming-convention` (info) ×3 | immuables `ENTRY_POINT`, `REGISTRE`, `SIGNATAIRE` | accepté | style des constantes, choisi pour la lisibilité ; renommer changerait l'ABI lue par les scripts |
| Slither | `assembly` (info) | `RegistreJetons._stockage` | accepté | accès à l'emplacement ERC-7201, motif d'OpenZeppelin ; emplacement figé par `test_DispositionDuStockageFigee` |
| Slither | `initialize-target` (évolutivité) | `RegistreJetons.initialize` | accepté | l'initialisation se fait dans le constructeur du proxy (`Gouvernance.deployerTout`) ; l'implémentation est verrouillée par `_disableInitializers` |
| Wake | `unchecked-return-value` (avertissement / haute) ×5 | `_grantRole`, `_revokeRole` dans `initialize`, `autoriserRevendeur`, `revoquerRevendeur` | accepté | le booléen indique seulement si l'état a changé. Renouveler la clé d'un revendeur déjà autorisé et révoquer une adresse non revendeuse sont des cas voulus (dossier, § 9) |
| Wake | `unchecked-return-value` ×2 | `_requireOwned` dans `jeton`, `tokenURI` | faux positif | appelée pour son refus d'un jeton inexistant, la valeur n'est pas nécessaire |
| Wake | `missing-return` (avertissement / moyen) | `Gouvernance.assemblerSignatures` | faux positif | valeur de retour nommée, construite par concaténation ; vide si aucune signature |
| Wake | `reentrancy` (haut / faible et moyen) ×12 | `Gouvernance.executerParLaSafe`, `TimelockController._execute` atteint par `MiseAJourGouvernee.executer`, `DeployerGouverne.run` | faux positif | code de script, exécuté hors chaîne puis diffusé ; les cibles sont la Safe, le timelock et le paymaster de l'éditeur ; aucun état du script n'est exposé à une réentrance |
| Slither | `shadowing-local` (faible) | `ISafeMultisig.getTransactionHash(…, nonce)` masque `nonce()` | accepté | signature copiée de l'interface Safe, sans effet |
| Slither | `uninitialized-local` (moyen) | `ScriptEditeur._signerPourLaSafe` : compteur `n` | faux positif | initialisé à zéro par le langage, intentionnel |
| Slither | `calls-loop` (faible) ×12 | `ScriptEditeur._signerPourLaSafe` | accepté | boucle sur les portefeuilles du script, bornée ; appels en lecture ou au `vm` |
| Slither, Wake | `unused-return` / `unchecked-return-value` ×35 chacun | `vm.serialize*` dans `DeployerGouverne`, `MiseAJourGouvernee`, `ScriptEditeur` | faux positif | seule la dernière sérialisation produit le JSON écrit ; les retours intermédiaires sont inutiles par conception de forge-std |
| Slither | `low-level-calls`, `assembly` | `ScriptEditeur._commeGestionnaire` | accepté | appel direct quand l'expéditeur a le rôle, avec remontée de l'erreur d'origine |

## Hors périmètre (scripts et utilitaires de testnet)

Décompte seulement :
- `Scenario`, `ScenarioCompte`, `PreuvePossession`, `JeuConsultation`, `Deployer`,
  `DeployerPaymaster`, `TransfererGouvernance` :
  - Slither : `arbitrary-send-erc20` (transfert de jeton du scénario), `arbitrary-send-eth`
    (dépôt au paymaster), `incorrect-equality`, `timestamp`, `too-many-digits`,
    `reentrancy-benign` et `unused-return` ;
  - Wake : `unsafe-erc20-call`, `reentrancy`, `balance-relied-on` et
    `unchecked-return-value`.
- Tous relèvent du même schéma, ou d'appels voulus entre comptes jetables du scénario.

## À refaire

À chaque nouvelle version candidate, et avant toute proposition de mise à jour sur Arbitrum
One : mêmes commandes, même tri, nouveau passage daté dans ce fichier.
