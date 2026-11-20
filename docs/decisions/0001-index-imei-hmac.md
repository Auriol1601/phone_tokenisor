# 0001 — Recherche de statut par IMEI : index HMAC à clé secrète

- **Statut** : Accepté
- **Date** : 2026-11-06
- **Constitution** : art. 4 (mission 4), art. 7 (règles 1 et 4)

## Contexte

Vérifier qu'un téléphone n'est pas volé (CU2, CU3) exige de pouvoir le retrouver par son
IMEI. Or l'IMEI ne peut pas être publié, même haché :
- il compte 15 chiffres, dont les 8 premiers (TAC) identifient le modèle et sont publics,
  et le dernier est un chiffre de contrôle ;
- il ne reste donc qu'environ 10⁶ combinaisons par modèle, et un `hash(IMEI)` publié se
  retrouve par force brute en quelques secondes.

## Options

1. **Index HMAC à clé secrète** (retenue).
2. **Pas d'index** : la vérification ne se fait qu'à partir du jeton présenté par le vendeur.
   Meilleure pour la vie privée, mais elle rend impossible la détection d'un téléphone volé
   dont le vendeur ne présente aucun jeton, ce qui contredit la mission 4. Écartée.

## Décision

Le registre est indexé par `HMAC(pepper, IMEI)`, calculé avec une clé secrète (le
*pepper*) détenue par le **service de consultation** du système.

| Ce qui est publié (blockchain / IPFS) | Ce qui reste secret |
|---|---|
| `HMAC(pepper, IMEI)` → identifiant du jeton | Le pepper |
| Statut du jeton : actif, volé, perdu | L'IMEI en clair |
| CID IPFS de l'attestation chiffrée | Le contenu de l'attestation |

**Fonctionnement**
- L'acquéreur saisit l'IMEI. Le service le normalise (15 chiffres, chiffre de contrôle
  vérifié), calcule le HMAC, interroge le registre et ne renvoie que le **statut** :
  non tokénisé, actif, ou déclaré volé.
- Le service ne renvoie jamais l'identité du propriétaire ni le contenu de l'attestation.
- À l'émission, l'application revendeur fait calculer le HMAC par ce même service.

**Mise en œuvre**
- `HMAC-SHA-256`.
- Le pepper est une clé **non exportable**, dans un KMS qui supporte les opérations HMAC
  ou dans un HSM : le service demande le calcul et ne voit jamais le pepper.
- Interface du coffre, contenu de la réponse et protections du service : voir
  [0013](0013-service-de-consultation.md).

## Conséquences

**Prix accepté** : le service de consultation est un **point de centralisation assumé**,
limité à la seule fonction de recherche.

**Compensations**
- limitation de débit et authentification légère, contre l'énumération des IMEI ;
- le pepper ne permet **aucun** déchiffrement : il sert seulement à l'index ;
- journal d'audit des consultations ;
- plan de rotation du pepper et de reconstruction de l'index (procédure à concevoir : les
  anciens HMAC sont inscrits dans le contrat) ;
- si le service tombe, les jetons, les transferts et les preuves de possession (CU1)
  restent fonctionnels. Seule la recherche par IMEI devient indisponible.
