# Passerelle de l'éditeur (phase 1)

Décisions [0023](../../docs/decisions/0023-modele-c4-et-mvp.md) et
[0024](../../docs/decisions/0024-passerelle-de-l-editeur.md). Seule porte d'entrée publique
côté serveur. Elle n'a **aucun pouvoir sur les jetons** et ne décide pas du sponsoring :
sans elle, n'importe quel bundler, relais ou service d'épinglage fait le même travail
(art. 7 règle 3).

| Route | Rôle |
|---|---|
| `POST /v1/attestations` | Dépôt d'une attestation chiffrée, **signé ES256 par un revendeur inscrit** dans le registre ; épinglage sur le nœud de l'éditeur (et chez le second fournisseur s'il est configuré) |
| `GET /ipfs/<cid>` | Lecture d'un bloc **épinglé par l'éditeur** (jamais cherché sur le réseau) |
| `POST /rpc` | Bundler ERC-4337, **API JSON-RPC standard** (point d'entrée v0.7) : `eth_sendUserOperation`, `eth_getUserOperationReceipt`, `eth_supportedEntryPoints`, `eth_chainId` |
| `POST /v1/relais` | Transaction de récupération (liste fermée), payée **sans remboursement** |
| `GET /sante` | Adresse de relais et son solde, paymaster, registre, nœud IPFS |

L'API RPC du nœud IPFS n'est jamais exposée : la passerelle la joint par le réseau Docker
du nœud.

## Contrôles

**Dépôt** : 32 Kio au plus ; en-têtes `x-phonetok-revendeur`, `x-phonetok-horodatage`
(± 5 minutes) et `x-phonetok-signature` (ES256 brut, base64url) sur le message
`messageDepot` d'[attestation/src/ipfs.ts](../../attestation/src/ipfs.ts) ; forme d'une
enveloppe JWE (0006, 0017) sans rien déchiffrer ; clé lue dans le registre (gardée une
minute) ; rejeu refusé ; **200 dépôts par revendeur et par 24 h**.

**Bundler** : notre paymaster, ou aucun (le compte paie) ; une opération par lot ;
`maxFeePerGas` entre le prix de base et 10 fois celui-ci ; plafonds de gaz ;
`preVerificationGas` qui couvre le coût intrinsèque, les données et la **composante L1
d'Arbitrum** (`NodeInterface`), pour que le relais soit remboursé ; **simulation de
`handleOps`** depuis l'adresse de relais, dans la file de l'émetteur ; 30 opérations par
compte et par 24 h. Le client estime le `preVerificationGas` avec
`estimerPreVerification` ([src/gaz.ts](src/gaz.ts)).

**Relais de la récupération** : module Candide (`multiConfirmRecovery`,
`finalizeRecovery`), transaction Safe vers le module sans valeur ni remboursement
(annulation, gestion des gardiens), fabrique Safe (singleton SafeL2 v1.4.1, `setup`),
fabrique des signataires WebAuthn ; simulation ; 1 000 000 de gaz au plus ; 10 par compte
et par 24 h ; **budget journalier** de la dépense non remboursée.

**Débit par client** : 30 dépôts ou lectures, 120 appels JSON-RPC, 10 relais par minute ;
1 200 au total.

**Démarrage refusé** si le nœud n'est pas Arbitrum Sepolia, si le point d'entrée du
paymaster n'est pas le v0.7, ou si l'adresse de relais est la clé de sponsoring, le
propriétaire du paymaster, ou a un rôle dans le registre.

## Adresse de relais

Clé secp256k1 générée dans un coffre, comme la clé de sponsoring
([0021](../../docs/decisions/0021-cle-de-sponsoring-en-coffre.md)) : jeton SoftHSM2
**distinct** `phonetok-relais` en phase 1, AWS KMS en production (même code :
[services/sponsoring/src/coffre.ts](../sponsoring/src/coffre.ts)). Une seule transaction à
la fois ; nonce = max(nonce « pending » du nœud, nonce local).

Elle est **alimentée par la Safe** (`operation_safe.py preparer alimenter-relais
complement`, deux signatures), jusqu'au solde cible consigné dans
`contracts/deployments/<chainId>.json` (`relais`, `soldeCibleRelais`). Le veilleur alerte
sous 50 % et demande le réapprovisionnement sous 25 %.

## Lancer (phase 1, testnet)

```sh
cd services/ipfs && docker compose up -d          # nœud IPFS (réseau ipfs_default)
cd ../passerelle
export PAYMASTER=0x2de295354D80E7045b5BCbbc96D4622Aff8DDcC2
docker compose build
docker compose run --rm --no-deps passerelle sh docker/initialiser-jeton.sh             # jeton + PIN, une fois
docker compose run --rm --no-deps passerelle node ../sponsoring/src/initialiser.ts --generer   # clé, une fois
docker compose up -d
curl -s localhost:8070/sante
```

L'adresse affichée par `initialiser.ts` est consignée sous `relais` dans le fichier de
déploiement, puis alimentée par la Safe.

Variables : `PAYMASTER`, `URL_NOEUD`, `PORT` (8070), `URL_IPFS_API`, coffre (`COFFRE`,
`JETON_PKCS11`, `LIBELLE_CLE`, ou `KMS_*`), `FICHIER_ETAT`, `JOURNAL`, `URL_EPINGLAGE` et
`JETON_EPINGLAGE` (second fournisseur, facultatif), `MODULES_RECUPERATION`,
`QUOTA_DEPOTS_REVENDEUR_JOUR`, `QUOTA_OPERATIONS_COMPTE_JOUR`, `QUOTA_RELAIS_COMPTE_JOUR`,
`GAZ_RELAIS_MAX`, `BUDGET_RELAIS_JOUR_WEI`, `LIMITE_DEPOTS`, `LIMITE_RPC`, `LIMITE_RELAIS`,
`LIMITE_TOTALE`.

**Journal** : une ligne JSON par décision (dépôt, opération, relais) : horodatage, décision,
motif, revendeur ou compte, CID, `userOpHash`, transaction, dépense du relais et
remboursement. Ni IP ni contenu : des données déjà publiques.

## Tests

```sh
npm ci
npm test                 # 43 tests : formats, règles, gaz, dépôt signé, relais, bundler (chaîne simulée)
npm run verifier-types
```

| Fichier | Rôle |
|---|---|
| [src/serveur.ts](src/serveur.ts) | HTTP, démarrage et contrôles de l'adresse de relais |
| [src/depot.ts](src/depot.ts) | Dépôt signé par le revendeur |
| [src/operations.ts](src/operations.ts) | Format JSON-RPC v0.7, règles, motifs de refus |
| [src/gaz.ts](src/gaz.ts) | `preVerificationGas` (composante L1 comprise) |
| [src/bundler.ts](src/bundler.ts) | `eth_sendUserOperation`, `eth_getUserOperationReceipt` |
| [src/relais.ts](src/relais.ts), [src/relayeur.ts](src/relayeur.ts) | Liste fermée et relais de la récupération |
| [src/emetteur.ts](src/emetteur.ts) | File sérialisée, nonce, signature par le coffre |
| [src/compteurs.ts](src/compteurs.ts) | Quotas et budget, état persisté |
| [src/epinglage.ts](src/epinglage.ts) | Second fournisseur (IPFS Pinning Service API) |
