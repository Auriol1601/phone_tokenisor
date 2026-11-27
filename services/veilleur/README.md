# Veilleur de l'éditeur

Preuve de concept de la phase 1 ([roadmap](../../constitutions/roadmap.md)). Conception :
décision [0022](../../docs/decisions/0022-veilleur-et-alertes.md), qui met en œuvre la
surveillance demandée par [0020](../../docs/decisions/0020-signature-safe-editeur.md) et
[0021](../../docs/decisions/0021-cle-de-sponsoring-en-coffre.md).

Toutes les 5 minutes, le veilleur lit la chaîne, le journal du service de sponsoring et les
avis publics. Il compare l'état de la chaîne à la référence (`contracts/deployments/<chainId>.json`),
alerte par courriel et consigne chaque alerte. **Il n'a aucun pouvoir** :
- aucune clé, nœud en lecture seule ;
- journal du sponsoring monté en lecture seule ;
- il ne signe, n'annule et ne bloque rien.

Il surveille :
- les opérations du timelock, et leur **annonce sous 24 h** (0020 § 6) ;
- les signataires, le seuil, les modules et la garde de la Safe, ainsi que ses
  transactions hors procédure ;
- l'implémentation du registre, les rôles, le propriétaire et la clé du paymaster ;
- la **dépense du paymaster, rapprochée du journal** (0021 § 5) ;
- le **dépôt** : alerte à 50 %, réapprovisionnement à 25 % (0021 § 4) ;
- le **solde de l'adresse de relais** de la passerelle (`relais`, `soldeCibleRelais` dans le
  fichier de déploiement) : alerte à 50 %, réapprovisionnement à 25 % ; le virement de la
  Safe vers elle est une transaction prévue (0024 § 5) ;
- les alertes du journal, le budget journalier et la santé du service de sponsoring.

Le tableau complet, avec les niveaux, les destinataires et la conduite à tenir, est au § 2
de 0022.

| Fichier | Rôle |
|---|---|
| [src/regles.ts](src/regles.ts) | Règles : lecture → constats (événements et conditions), sans entrée ni sortie |
| [src/rapprochement.ts](src/rapprochement.ts) | Journal du sponsoring ; rapprochement d'une dépense par `userOpHash` ou par fenêtre |
| [src/evenements.ts](src/evenements.ts) | Événements surveillés, décodage des appels de la Safe et du timelock |
| [src/chaine.ts](src/chaine.ts) | Lecture de la chaîne (viem) : journaux par tranches, état au bloc lu |
| [src/annonces.ts](src/annonces.ts) | Avis publics : dossier `docs/annonces/` ou URL d'une page |
| [src/alertes.ts](src/alertes.ts) | Diffusion : une fois, rappel quotidien, levée ; journal JSONL ; courriels ; bilan quotidien |
| [src/smtp.ts](src/smtp.ts) | Client SMTP sans dépendance (TLS, STARTTLS exigé, ou local en clair) |
| [src/veilleur.ts](src/veilleur.ts) | Cycle, état (cache reconstructible), boucle |

**Données** : le journal des alertes et l'état ne contiennent que des données publiques
sur la chaîne. Les adresses de courriel des destinataires sont des données personnelles :
elles sont configurées dans l'environnement, **jamais dans le dépôt**.

## Lancer (phase 1, Arbitrum Sepolia)

Prérequis : Docker, et le service de sponsoring déjà lancé une fois (volume
`sponsoring_journal`).

```sh
cd services/veilleur
# Essai : courriels capturés par Mailpit (http://127.0.0.1:8025), adresses fictives.
docker compose --env-file essai.env --profile essai up -d
docker compose --env-file essai.env logs -f veilleur
```

En exploitation, on fournit son propre fichier d'environnement, hors dépôt : serveur SMTP
en TLS, mot de passe dans un fichier (`SMTP_MOT_DE_PASSE_FICHIER`), adresses de S1, S2, S3
et de l'exploitation.

Un cycle, sans conteneur ni courriel (Node 22.18 ou plus) :

```sh
REFERENCE=../../contracts/deployments/421614.json ANNONCES=../../docs/annonces \
ANNONCES_DEPUIS=2026-11-25T00:00:00Z FICHIER_ETAT=/tmp/veilleur/etat.json \
DOSSIER_ALERTES=/tmp/veilleur/alertes node src/veilleur.ts --une-fois --sans-envoi
```

Codes de sortie de `--une-fois` : 0 rien de critique, 2 au moins un critique, 3 lecture
impossible.

**Instance publique** : sans `JOURNAL_SPONSORING`, le veilleur surveille la gouvernance et
le dépôt à partir de la chaîne et des avis seulement. N'importe qui peut la faire tourner.

**Premier cycle** : l'état absent, le veilleur relit la chaîne depuis le début de la
gouvernance (`horodatageGouvernance` de la référence). Les événements antérieurs à sa mise
en service sont consignés comme historiques, sans courriel. Supprimer l'état ne perd rien :
c'est un cache.

## Variables

| Variable | Défaut | Rôle |
|---|---|---|
| `URL_NOEUD` | nœud public d'Arbitrum Sepolia | nœud en lecture |
| `REFERENCE` | `/reference/421614.json` | fichier de déploiement : signataires, seuil, délai, implémentation, paymaster, `depotCiblePaymaster` |
| `JOURNAL_SPONSORING` | `/journal/journal.jsonl` (image) | journal du service de sponsoring ; absent : pas de rapprochement |
| `ANNONCES` | `/annonces` (image) | dossier des avis ou URL d'une page qui cite les identifiants |
| `ANNONCES_DEPUIS` | — | les opérations programmées avant cette date ne sont pas tenues à l'annonce |
| `DELAI_ANNONCE` | 86400 | délai d'annonce, en secondes (60 pour l'exercice) |
| `INTERVALLE` | 300 | secondes entre deux cycles |
| `CONFIRMATIONS` | 20 | blocs de marge sous la tête de chaîne |
| `PAS_BLOCS` | 100000 | tranche de lecture des journaux (limite du nœud public) |
| `BLOC_DEPART`, `SURVEILLANCE_DEPUIS` | — | premier bloc lu ; date de mise en service (avant elle : historique) |
| `URL_SPONSORING` | — | service de sponsoring, pour `GET /sante` |
| `BUDGET_JOURNALIER_WEI` | 25 % du dépôt cible | budget du sponsoring |
| `SMTP_HOTE`, `SMTP_PORT`, `SMTP_SECURITE` (`tls`, `starttls`, `clair`), `SMTP_UTILISATEUR`, `SMTP_MOT_DE_PASSE_FICHIER`, `SMTP_EXPEDITEUR` | port 465, `tls` | serveur de courriel |
| `DESTINATAIRES_SIGNATAIRES`, `DESTINATAIRES_EXPLOITATION` | — | adresses, séparées par des virgules |
| `RAPPEL` | 86400 | rappel d'une condition qui dure |
| `HEURE_BILAN` | 6 | heure UTC du bilan quotidien |
| `FICHIER_ETAT`, `DOSSIER_ALERTES`, `CONSERVATION_MOIS` | volumes ; 36 | état ; journal des alertes et sa conservation |

## Tests

```sh
npm test                 # 27 tests, sans réseau
npm run verifier-types
```

`node_modules` est copié du scénario (mêmes versions exactes de viem et TypeScript), sans
npm. L'image Docker le copie aussi.
