# Scénario de bout en bout (jalon 1 → 2)

Décision [0014](../docs/decisions/0014-emission-authentifiee-et-scenario.md). Un seul
processus Node/viem enchaîne, sur l'**état réel** d'Arbitrum Sepolia, toutes les briques de
la phase 1 :

1. l'éditeur autorise un revendeur jetable, avec sa clé publique ES256, par sa Safe 2 sur 3
   (décision [0005](../docs/decisions/0005-contrat-du-registre.md#gouvernance-2026-11-20)),
   et lui délivre un jeton d'API ;
2. le revendeur obtient le HMAC de l'IMEI auprès du service de consultation ;
3. il établit l'attestation d'achat (SD-JWT signé), la chiffre pour le vendeur et pour
   lui-même et la dépose sur IPFS ([0006](../docs/decisions/0006-attestation.md)) par la
   passerelle de l'éditeur, dépôt signé par sa clé ES256 inscrite ([0024](../docs/decisions/0024-passerelle-de-l-editeur.md)).
   Toutes les opérations ERC-4337 passent par le bundler de la passerelle, et les
   transactions de récupération par son relais ;
4. il émet le jeton, avec le CID de l'attestation, vers le compte Safe du vendeur, pas encore
   déployé ;
5. CU2 — l'acquéreur consulte l'IMEI (statut, concordance du jeton présenté) ;
6. le compte du vendeur est déployé avec ses trois gardiens : un proche, un appareil de
   secours, le service de récupération de l'éditeur ([0015](../docs/decisions/0015-recuperation-par-gardiens.md)) ;
7. le vendeur lit son attestation sur IPFS et la déchiffre ; un tiers ne le peut pas ;
8. il sauvegarde la clé de son attestation auprès de ses gardiens (partage 2 sur 3) ;
9. une récupération frauduleuse, confirmée par deux gardiens trompés, est annulée par le
   vendeur pendant le délai de garde ;
10. le vendeur perd son téléphone : un gardien seul est refusé ; le proche et le service lui
    rendent le contrôle du compte avec une nouvelle passkey, après le délai de garde
    (3 minutes sur le testnet) ;
11. il récupère la clé de son attestation auprès de deux gardiens ;
12. CU1 — avec sa nouvelle passkey, le vendeur prouve sa possession et ne révèle que les
    champs demandés ; l'acquéreur vérifie la preuve (ERC-1271) et la présentation ;
13. CU2 — cession sponsorisée vers le compte de l'acquéreur : le service de sponsoring la
    signe avec sa clé en coffre ([0021](../docs/decisions/0021-cle-de-sponsoring-en-coffre.md)) ;
    il refuse ensuite trois demandes non sponsorisables, sans rien signer ;
14. CU3 — l'acquéreur déclare le vol (sa première opération déploie son compte et inscrit ses
    gardiens) ; sans le propriétaire, le revendeur transmet IMEI et numéro de série par
    divulgation sélective ;
15. le revendeur est révoqué : le service refuse son jeton d'API ; l'attestation reste
    vérifiable avec la clé en vigueur à l'émission.

| Fichier | Rôle |
|---|---|
| [src/scenario.ts](src/scenario.ts) | Déroulé, contrôles, journal, nettoyage en cas d'échec |
| [src/safe-passkey.ts](src/safe-passkey.ts) | Compte Safe + passkey simulée (portage de `CompteSafePasskey.sol`) |
| [src/preuve.ts](src/preuve.ts) | Défi EIP-712 et vérification de la preuve de possession (décision 0012) |
| [src/recuperation.ts](src/recuperation.ts) | Récupération par gardiens : module Candide, signataire de la nouvelle passkey, transactions Safe relayées, remise des parts de la clé (décision 0015) |
| [src/administrateur.ts](src/administrateur.ts) | Opérations de l'éditeur par `cast` et son keystore |
| [src/multisig.ts](src/multisig.ts) | Safe de l'éditeur : transactions signées par ses signataires (keystores de test), relayées par l'éditeur |
| [src/service.ts](src/service.ts) | Client du service de consultation, jetons d'API |
| [src/sponsoring.ts](src/sponsoring.ts) | Client du service de sponsoring (décision 0021) |
| [src/passerelle.ts](src/passerelle.ts) | Client de la passerelle : bundler JSON-RPC standard et relais de la récupération (décision 0024) |
| [../attestation/](../attestation/README.md) | Attestation : SD-JWT, chiffrement, IPFS, vérification (décision 0006) |
| [test/vecteurs.test.ts](test/vecteurs.test.ts) | Le portage reproduit Solidity et la chaîne |

## Lancer

Prérequis : Node 22.18 ou plus, Foundry (`cast` dans le `PATH`, keystore
`phonetok-sepolia` et son mot de passe dans `~/.foundry/phonetok-sepolia.mdp`), Docker, le
service de consultation, le service de sponsoring, le nœud IPFS et la passerelle de
l'éditeur démarrés (voir [services/consultation](../services/consultation/README.md),
[services/sponsoring](../services/sponsoring/README.md),
[services/ipfs](../services/ipfs/README.md) et
[services/passerelle](../services/passerelle/README.md)), dépendances de
[attestation/](../attestation/README.md) installées (`npm ci`).

```sh
cd scenario
npm ci
node src/scenario.ts           # ≈ 0,0001 ETH de test, dépôt du paymaster compris
python -I ../contracts/script/mesurer_couts.py resultats/bout-en-bout-421614.json
npm test                       # vecteurs (lecture seule)
```

Variables : `ARBITRUM_SEPOLIA_RPC_URL`, `URL_SERVICE` (défaut `http://localhost:8080`),
`URL_SPONSORING` (défaut `http://localhost:8090`), `URL_PASSERELLE` (défaut `http://localhost:8070`), `CAST`, `COMPTE_FOUNDRY`, `FICHIER_MDP`, `COMPTES_SIGNATAIRES` (signataires de la Safe, défaut
`phonetok-signataire-1,phonetok-signataire-2`, mots de passe dans `~/.foundry/<nom>.mdp`), `URL_IPFS_API` (défaut `http://127.0.0.1:5001`),
`URL_IPFS_PASSERELLE` (défaut `http://127.0.0.1:8081`).

Données fictives uniquement (art. 7 règle 7). Les clés jetables (revendeur, passkeys) et
le jeton d'API ne vivent qu'en mémoire ; le journal
[resultats/bout-en-bout-421614.json](resultats/bout-en-bout-421614.json) ne contient que des
données publiques. Le vecteur [resultats/attestation-421614.json](resultats/attestation-421614.json)
contient une présentation sélective et l'enveloppe chiffrée d'une attestation fictive, sans
aucune clé : `attestation/test/registre.test.ts` la revérifie sur la chaîne.
