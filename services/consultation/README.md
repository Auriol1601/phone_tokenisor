# Service de consultation par IMEI

Preuve de concept de la phase 1 ([roadmap](../../constitutions/roadmap.md)). Conception :
décisions [0001](../../docs/decisions/0001-index-imei-hmac.md) et
[0013](../../docs/decisions/0013-service-de-consultation.md).

Un IMEI est normalisé, son `HMAC-SHA-256(pepper, IMEI)` est calculé **dans un coffre
PKCS#11** (SoftHSM2 en phase 1) qui ne laisse jamais lire le pepper, puis le statut du
jeton est lu sur le registre d'Arbitrum Sepolia. La réponse ne contient que le statut, et
la concordance avec un identifiant de jeton si le demandeur le fournit.

```text
GET /v1/statut?imei=002611200000018            → {"statut":"actif"}
GET /v1/statut?imei=002611200000018&jeton=5    → {"statut":"actif","concordant":true}
GET /sante                                     → {"ok":true}
POST /v1/hmac  (Authorization: Bearer ptk_…)    → {"hmac":"0x…"}   revendeurs seulement
```

`POST /v1/hmac` donne le HMAC d'un IMEI pour l'émission. Il exige un **jeton d'API** lié à
l'adresse du revendeur **et** le rôle `REVENDEUR` de cette adresse dans le registre, lu à
chaque demande (décision [0014](../../docs/decisions/0014-emission-authentifiee-et-scenario.md)) :

```sh
docker compose exec consultation node src/administrer-jetons.ts creer <adresse> [libellé]   # affiché une fois
docker compose exec consultation node src/administrer-jetons.ts revoquer <adresse>
docker compose exec consultation node src/administrer-jetons.ts lister
```

| Fichier | Rôle |
|---|---|
| [src/imei.ts](src/imei.ts) | Normalisation, chiffre de Luhn, IMEI de test (préfixe `00`) |
| [src/coffre.ts](src/coffre.ts) | Coffre PKCS#11 : HMAC, import ou génération du pepper, contrôle de non-exportabilité |
| [src/registre.ts](src/registre.ts) | Lecture seule du registre (viem) |
| [src/consultation.ts](src/consultation.ts) | Logique de consultation, réponse minimale, entrée d'audit |
| [src/limiteur.ts](src/limiteur.ts) | Limitation de débit par client et globale |
| [src/emission.ts](src/emission.ts) | HMAC pour l'émission : jeton d'API, rôle `REVENDEUR`, limitation par revendeur |
| [src/jetons.ts](src/jetons.ts), [src/administrer-jetons.ts](src/administrer-jetons.ts) | Jetons d'API des revendeurs (empreintes seulement) et leur administration |
| [src/serveur.ts](src/serveur.ts) | Serveur HTTP |
| [src/initialiser.ts](src/initialiser.ts) | Installation du pepper dans le coffre |
| [docker/initialiser-jeton.sh](docker/initialiser-jeton.sh) | Création du jeton SoftHSM2 et de ses PIN aléatoires |
| [test/](test/) | Tests (`node:test`) ; [vecteur.ts](test/vecteur.ts) : vecteur partagé avec OpenSSL et Solidity |

**Données fictives uniquement** (art. 7 règle 7) : le service refuse tout IMEI qui ne
commence pas par `00`.

## Lancer

Prérequis : Docker. Node 22.18 ou plus pour travailler hors conteneur (TypeScript exécuté
directement, sans compilation).

```sh
cd services/consultation
docker compose build
docker compose run --rm consultation sh docker/initialiser-jeton.sh             # jeton + PIN, une fois
docker compose run --rm consultation node src/initialiser.ts --pepper-de-test   # pepper de test, une fois
docker compose up -d
curl "localhost:8080/v1/statut?imei=002611200000018"
```

Le jeton SoftHSM2, ses PIN, les empreintes des jetons d'API et le journal d'audit vivent
dans des volumes Docker (`coffre`, `etat`, `audit`), jamais dans l'image ni dans le dépôt. `--generer` au lieu de
`--pepper-de-test` génère le pepper dans le coffre, comme en production : les HMAC ne
correspondent alors plus à ceux des scripts de test.

Jeu de données sur Arbitrum Sepolia :
[consultation-421614.json](../../contracts/deployments/consultation-421614.json) (jetons
n° 5 actif, 6 volé, 7 perdu ; un IMEI non tokénisé).

Variables : `REGISTRE`, `URL_NOEUD` (refusé s'il ne s'agit pas d'Arbitrum Sepolia),
`LIMITE_CLIENT` (défaut 10 par minute), `LIMITE_TOTALE` (600), `LIMITE_REVENDEUR` (30),
`PORT`, `PKCS11_LIB`, `JETON_PKCS11`, `FICHIER_PIN`, `FICHIER_JETONS`, `JOURNAL_AUDIT`.

## Tests

```sh
docker compose run --rm consultation npm test   # tous, dont le vrai SoftHSM2
npm ci --ignore-scripts && npm test             # hors conteneur : tests du coffre ignorés
npm run verifier-types
```
