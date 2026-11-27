# Service de sponsoring du paymaster

Preuve de concept de la phase 1 ([roadmap](../../constitutions/roadmap.md)). Conception :
décision [0021](../../docs/decisions/0021-cle-de-sponsoring-en-coffre.md), qui met en œuvre
[0004](../../docs/decisions/0004-frais-sponsorises.md) et
[0007](../../docs/decisions/0007-portefeuille-safe-pimlico.md).

Le paymaster ([PaymasterRegistre](../../contracts/src/PaymasterRegistre.sol)) ne paie une
opération ERC-4337 que si ce service l'a signée. Le service vérifie l'opération, applique
les plafonds et les quotas, simule l'appel au registre, puis fait signer le condensat
EIP-712 par une **clé secp256k1 qui ne sort jamais du coffre** :
- PKCS#11 : SoftHSM2 en phase 1, ou un HSM matériel ;
- KMS cloud : AWS KMS, prévu en production.

```text
POST /v1/sponsoriser  {"operation": {sender, nonce, initCode, callData, accountGasLimits,
                        preVerificationGas, gasFees, paymasterAndData, signature}}
   paymasterAndData : en-tête seul = paymaster ‖ gaz de validation (16 o) ‖ gaz de postOp (16 o, nul)
   200 {"paymasterAndData":"0x…","validAfter":0,"validUntil":…,"signataire":"0x…"}
   400 mal formée · 403 compte bloqué · 422 non sponsorisable · 429 quota ou débit · 503 budget
GET /sante  {"ok":true,"paymaster":"0x…","signataire":"0x…","chainId":421614}
```

Le client signe ensuite l'opération avec sa passkey. La signature du service couvre toute
l'opération, sauf la signature du compte : modifier quoi que ce soit l'invalide.

| Fichier | Rôle |
|---|---|
| [src/regles.ts](src/regles.ts) | Appel autorisé (P1 hors chaîne), en-tête du paymaster, fabrique Safe, plafonds ; condensat EIP-712 |
| [src/quotas.ts](src/quotas.ts) | Quotas par compte, par jeton, par revendeur ; budget global ; blocage ; état persisté |
| [src/sponsoring.ts](src/sponsoring.ts) | Décision : règles, quotas, simulation sur la chaîne, signature, journal |
| [src/signature.ts](src/signature.ts) | Signature brute ou DER du coffre → signature Ethereum (`s` bas, `v`) ; adresse depuis la clé publique |
| [src/coffre-pkcs11.ts](src/coffre-pkcs11.ts) | Coffre PKCS#11 : génération secp256k1, non-exportabilité, `CKM_ECDSA` |
| [src/coffre-kms.ts](src/coffre-kms.ts) | AWS KMS : `DescribeKey`, `GetPublicKey`, `Sign` (`DIGEST`), requêtes SigV4 sans SDK |
| [src/coffre.ts](src/coffre.ts) | Choix du coffre (`COFFRE=pkcs11` ou `kms`) et refus de démarrer |
| [src/chaine.ts](src/chaine.ts) | Lecture de la chaîne : paymaster, prix de base, code du compte, simulation |
| [src/serveur.ts](src/serveur.ts) | Serveur HTTP ; refuse de démarrer si la clé n'est pas le `SIGNATAIRE` du paymaster |
| [src/initialiser.ts](src/initialiser.ts) | Génération de la clé dans le coffre PKCS#11 |
| [src/administrer.ts](src/administrer.ts) | Blocage et déblocage de comptes |
| [src/vecteur.ts](src/vecteur.ts) | Vecteur pour la suite Foundry (`SponsoringCoffre.t.sol`) |
| [docker/initialiser-jeton.sh](docker/initialiser-jeton.sh) | Jeton SoftHSM2 `phonetok-sponsoring` (distinct du pepper) et ses PIN ; `JETON_PKCS11` choisit un autre jeton (`phonetok-relais` de la passerelle, 0024) |

**Données fictives uniquement** (art. 7 règle 7). Le journal ne contient que des données
publiques sur la chaîne : compte, fonction, jeton, coût maximal, décision et motif, et,
pour une opération signée, son **`userOpHash`** (ERC-4337 v0.7). Il ne contient ni adresse
IP ni IMEI. Le [veilleur](../veilleur/README.md) rapproche chaque dépense du paymaster
d'une ligne « signee » par ce `userOpHash` (décision
[0022](../../docs/decisions/0022-veilleur-et-alertes.md)).

## Lancer (phase 1, Arbitrum Sepolia)

Prérequis : Docker. Node 22.18 ou plus pour travailler hors conteneur (TypeScript exécuté
directement, sans compilation).

```sh
cd services/sponsoring
export PAYMASTER=0x…                                                    # contracts/deployments/421614.json
docker compose build
docker compose run --rm --no-deps sponsoring sh docker/initialiser-jeton.sh   # jeton + PIN, une fois
docker compose run --rm --no-deps sponsoring node src/initialiser.ts --generer  # clé, une fois : affiche l'adresse
docker compose up -d
curl localhost:8090/sante
```

L'adresse affichée par `initialiser.ts` est la clé de sponsoring : on la donne au
déploiement du paymaster (`SIGNATAIRE_SPONSOR=<adresse> forge script
script/DeployerPaymaster.s.sol …`), qui la fige. Le jeton SoftHSM2, ses PIN, l'état des
quotas et le journal vivent dans des volumes Docker (`coffre`, `etat`, `journal`), jamais
dans l'image ni dans le dépôt.

Administration des blocages :

```sh
docker compose exec sponsoring node src/administrer.ts lister
docker compose exec sponsoring node src/administrer.ts bloquer <adresse> <jours> <motif>
docker compose exec sponsoring node src/administrer.ts debloquer <adresse>
```

Variables :
- `PAYMASTER` ;
- `URL_NOEUD` : refusé s'il ne s'agit pas d'Arbitrum Sepolia ;
- `PORT` (8090) et `VALIDITE` (600 s) ;
- coffre : `COFFRE` (`pkcs11` ou `kms`), `PKCS11_LIB`, `JETON_PKCS11`, `FICHIER_PIN`,
  `LIBELLE_CLE`, `KMS_REGION`, `KMS_CLE`, `KMS_URL`, `AWS_ACCESS_KEY_ID`,
  `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN` ;
- quotas : `QUOTA_COMPTE_JOUR` (5), `QUOTA_COMPTE_MOIS` (20), `QUOTA_TRANSFERTS_JETON_MOIS`
  (3), `QUOTA_REVENDEUR_JOUR` (100), `BUDGET_JOURNALIER_WEI`, `COUT_MAX_OPERATION_WEI` ;
- débit : `LIMITE_CLIENT`, `LIMITE_TOTALE` ;
- fichiers : `FICHIER_ETAT`, `JOURNAL`.

## Rotation de la clé

Voir 0021 § 6 : nouvelle clé (`LIBELLE_CLE=sponsoring-v2 node src/initialiser.ts
--generer`), nouveau paymaster, service redémarré sur le nouveau paymaster, puis retrait du
dépôt de l'ancien par la Safe (`operation_safe.py preparer retirer-fonds <vers> tout
<ancien paymaster>`).

## Tests

```sh
docker compose run --rm --no-deps sponsoring npm test   # tous, dont le vrai SoftHSM2
npm ci --ignore-scripts && npm test                     # hors conteneur : tests du coffre ignorés (35 dans le conteneur)
npm run verifier-types
```

Pilote KMS contre l'émulateur moto (aucun compte AWS) :

```sh
docker run -d --rm --name moto-kms -p 127.0.0.1:5055:5000 motoserver/moto:latest
URL_KMS_ESSAI=http://127.0.0.1:5055 node --test test/kms.test.ts
docker stop moto-kms
```

moto n'implémente pas `MessageType: DIGEST` : il hache de nouveau le condensat. Le test en
tient compte, et vérifie le protocole, la lecture DER, le `s` bas, le `v` et l'adresse. La
signature `DIGEST` elle-même se vérifie sur le vrai KMS.
