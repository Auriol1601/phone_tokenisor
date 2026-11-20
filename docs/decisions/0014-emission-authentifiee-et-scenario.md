# 0014 — Émission authentifiée par jeton d'API, scénario de bout en bout du jalon 1 → 2

- **Statut** : Accepté (2026-11-20), sur décision de l'utilisateur, après le scénario sur
  Arbitrum Sepolia
- **Date** : 2026-11-20
- **Constitution** : aucun article modifié (met en œuvre [0001](0001-index-imei-hmac.md),
  [0013](0013-service-de-consultation.md) et la [roadmap](../../constitutions/roadmap.md),
  jalon 1 → 2)

## Contexte

Pour émettre, le revendeur doit inscrire `HMAC(pepper, IMEI)` sur la chaîne ; seul le
service de consultation peut le calculer (0001). Ouvert à tous, ce calcul ferait du service
un oracle : HMAC → jeton → compte du propriétaire. Il fallait aussi faire passer sur le
testnet un **scénario unique de bout en bout** (émission, preuve de possession, transfert,
déclaration de vol, consultation), condition du jalon 1 → 2, et en mesurer le coût.

## Décision

**Accès au HMAC pour l'émission : jeton d'API par revendeur, lié à son adresse.**

```text
POST /v1/hmac   Authorization: Bearer ptk_…   {"imei":"<15 chiffres>"}   → {"hmac":"0x…"}
```

- L'éditeur délivre un jeton aléatoire (32 octets) **lié à l'adresse du revendeur** ; le
  jeton en clair n'est affiché qu'une fois, seule son **empreinte SHA-256** est conservée
  (volume du service, hors dépôt).
- À **chaque demande**, le service vérifie le jeton **et** le rôle `REVENDEUR` de l'adresse
  liée, lu sur le registre. Retirer le rôle dans le registre coupe l'accès sans autre
  synchronisation (403) ; révoquer le jeton aussi (401).
- Limitation par revendeur (30 par minute par défaut). Journal d'audit : horodatage,
  revendeur, HMAC — jamais l'IMEI.
- Mêmes contrôles d'IMEI que la consultation (Luhn ; IMEI de test seulement en phase 1).

**Scénario de bout en bout : script TypeScript** ([scenario/](../../scenario/README.md)),
un seul processus qui enchaîne les étapes sur l'**état réel** de la chaîne et interroge le
service entre chacune. Un script Foundry ne le permet pas : `forge script` simule tout
avant de diffuser, et le service lirait l'état d'avant.
- Portage TypeScript du compte Safe protégé par passkey (P-256 par `@noble/curves`,
  auditée), contrôlé contre Solidity et la chaîne par des vecteurs communs.
- L'adresse de l'éditeur (administrateur, bundler, sponsoring) signe par `cast` et son
  keystore : la clé ne transite pas par le script. Clés jetables en mémoire seulement.
- Le compte du vendeur est **déployé avant** sa preuve de possession (choix de
  l'utilisateur) ; celui de l'acquéreur est déployé par sa première opération.

## Preuve de concept (Arbitrum Sepolia, 2026-11-20)

**Service** : 22 tests (dont 8 sur les jetons d'API et le point d'accès revendeur, 4 sur
SoftHSM2). **Scénario** ([journal](../../scenario/resultats/bout-en-bout-421614.json)) :
10 étapes, **30 contrôles, tous passés**, jeton n° 9 :

1. l'éditeur autorise un revendeur jetable et lui délivre un jeton d'API ;
2. sans jeton : 401 ; avec jeton et rôle : HMAC obtenu, égal au HMAC du pepper de test ;
3. émission vers le compte Safe du vendeur, **pas encore déployé** ;
4. CU2 — consultation : « actif », jeton présenté **concordant**, un autre non ; sans
   identifiant, la réponse ne contient que le statut ;
5. déploiement du compte du vendeur, à l'adresse prévue ;
6. CU1 — preuve de possession du vendeur **valide** (ERC-1271 vérifié par viem) ; celle
   d'une autre passkey refusée ;
7. CU2 — **cession sponsorisée** ; le vendeur n'a jamais eu d'ETH ; son ancienne preuve ne
   vaut plus ; consultation toujours « actif » et concordante ;
8. CU3 — l'acquéreur **déclare le vol** par sa première opération (déploiement compris,
   sponsorisé) ; consultation : « **volé** » ; sa preuve de possession : signature valide
   mais alerte « jeton volé » ;
9. rôle retiré dans le registre : le jeton d'API encore valide est refusé (403) ; jeton
   révoqué : 401.

**Coût mesuré** ([mesurer_couts.py](../../contracts/script/mesurer_couts.py), 2026-11-20
13:01 UTC, projection Arbitrum One au prix de base de 0,020 gwei, ETH = 1 739 $) :

| Opération | Gaz | Coût Arbitrum One |
|---|--:|--:|
| Émission (revendeur) | 220 888 | 0,0078 $ |
| Déploiement d'un compte par la fabrique | 367 690 | 0,0129 $ |
| Cession, compte 4337 sponsorisé | 208 850 | 0,0074 $ |
| Déclaration de vol + déploiement du compte, sponsorisé | 516 499 | 0,0183 $ |
| Autorisation / révocation d'un revendeur (éditeur) | 79 348 / 34 622 | 0,0028 / 0,0013 $ |

Vie complète d'un téléphone dans ce scénario (émission, deux comptes créés, une cession,
une déclaration de vol) : **≈ 0,046 $** sur Arbitrum One, dont 0,038 $ à la charge de
l'éditeur (comptes et opérations sponsorisés). Cohérent avec 0007.

## Options écartées

- **Signature EIP-712 de chaque demande par l'adresse du revendeur** (recommandée,
  écartée par l'utilisateur) : sans secret à stocker, mais demande au poste du revendeur
  de signer à chaque émission ; reste possible plus tard sans changer le reste.
- **mTLS** : autorité de certification et distribution des certificats.
- **Jeton d'API seul, sans contrôle du rôle** : une révocation dans le registre n'aurait
  pas coupé l'accès.
- **Orchestration par plusieurs scripts Foundry** : clés jetables écrites sur disque entre
  les étapes.
- **Preuve ERC-6492 avant tout déploiement** : écartée pour ce scénario ; reste à
  démontrer par `eth_call` (viem `verifyHash`).

## Conséquences

- Le magasin des jetons d'API est un secret de plus côté éditeur, limité : il ne contient
  que des empreintes, et le rôle on-chain reste la source de l'autorisation.
- Le scénario se rejoue à volonté : `cd scenario && node src/scenario.ts` (service démarré).
- **Enseignements** :
  - les nœuds publics échouent parfois (estimation du gaz) : un envoi n'est réessayé que si
    la panne précède la diffusion, jamais après ;
  - un appel synchrone (`cast`, `docker`) bloque la boucle d'événements de Node, et les
    connexions HTTP fermées entre-temps par le service sont réutilisées mortes : appels
    asynchrones ;
  - en cas d'échec, le scénario révoque lui-même le revendeur jetable et son jeton d'API.
- Le **jeton n° 8** (première exécution interrompue par une panne du nœud) reste détenu
  par un compte non déployé dont la passkey simulée est perdue, comme le n° 2.
- **Jalon 1 → 2** : les deux conditions techniques (scénario de bout en bout, coût réel
  mesuré) sont remplies. Restent l'acceptation de [0005](0005-contrat-du-registre.md) avant
  tout déploiement sur Arbitrum One et les formalités légales (art. 7 règle 7).
