# Scénario de bout en bout (jalon 1 → 2)

Décision [0014](../docs/decisions/0014-emission-authentifiee-et-scenario.md). Un seul
processus Node/viem enchaîne, sur l'**état réel** d'Arbitrum Sepolia, toutes les briques de
la phase 1 :

1. l'éditeur autorise un revendeur jetable et lui délivre un jeton d'API ;
2. le revendeur obtient le HMAC de l'IMEI auprès du service de consultation ;
3. il émet le jeton vers le compte Safe du vendeur, pas encore déployé ;
4. CU2 — l'acquéreur consulte l'IMEI (statut, concordance du jeton présenté) ;
5. le compte du vendeur est déployé ;
6. CU1 — le vendeur prouve sa possession, l'acquéreur la vérifie (ERC-1271) ;
7. CU2 — cession sponsorisée vers le compte de l'acquéreur ;
8. CU3 — l'acquéreur déclare le vol (sa première opération déploie son compte) ;
9. le revendeur est révoqué : le service refuse son jeton d'API.

| Fichier | Rôle |
|---|---|
| [src/scenario.ts](src/scenario.ts) | Déroulé, contrôles, journal, nettoyage en cas d'échec |
| [src/safe-passkey.ts](src/safe-passkey.ts) | Compte Safe + passkey simulée (portage de `CompteSafePasskey.sol`) |
| [src/preuve.ts](src/preuve.ts) | Défi EIP-712 et vérification de la preuve de possession (décision 0012) |
| [src/administrateur.ts](src/administrateur.ts) | Opérations de l'éditeur par `cast` et son keystore |
| [src/service.ts](src/service.ts) | Client du service de consultation, jetons d'API |
| [test/vecteurs.test.ts](test/vecteurs.test.ts) | Le portage reproduit Solidity et la chaîne |

## Lancer

Prérequis : Node 22.18 ou plus, Foundry (`cast` dans le `PATH`, keystore
`phonetok-sepolia` et son mot de passe dans `~/.foundry/phonetok-sepolia.mdp`), Docker et
le service de consultation démarré (voir [services/consultation](../services/consultation/README.md)).

```sh
cd scenario
npm ci
node src/scenario.ts           # ≈ 0,0001 ETH de test, dépôt du paymaster compris
python -I ../contracts/script/mesurer_couts.py resultats/bout-en-bout-421614.json
npm test                       # vecteurs (lecture seule)
```

Variables : `ARBITRUM_SEPOLIA_RPC_URL`, `URL_SERVICE` (défaut `http://localhost:8080`),
`CAST`, `COMPTE_FOUNDRY`, `FICHIER_MDP`.

Données fictives uniquement (art. 7 règle 7). Les clés jetables (revendeur, passkeys) et
le jeton d'API ne vivent qu'en mémoire ; le journal
[resultats/bout-en-bout-421614.json](resultats/bout-en-bout-421614.json) ne contient que des
données publiques.
