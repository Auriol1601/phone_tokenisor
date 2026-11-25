# 0007 — Portefeuille : compte Safe protégé par passkey, paymaster propre

- **Statut** : Accepté (2026-11-19), après la preuve de concept sur Arbitrum Sepolia
- **Date** : 2026-11-09, révisé le 2026-11-18
- **Constitution** : [pile technologique](../../constitutions/piletechnologique.md) (met en
  œuvre [0004](0004-frais-sponsorises.md))

## Contexte

La décision [0004](0004-frais-sponsorises.md) impose un compte intelligent ERC-4337 protégé
par passkey et un paymaster alimenté par l'éditeur. Il fallait choisir l'implémentation du
compte, le paymaster et le bundler, puis les valider sur le testnet avec les coûts
mesurés (jalon 1). Version initiale proposée : compte Safe, Pimlico comme bundler et
paymaster.

## Décision

**Compte de l'utilisateur** : contrats Safe audités, déjà déployés aux mêmes adresses sur
toutes les chaînes (dont Arbitrum Sepolia et Arbitrum One), **aucun contrat de compte
propre** :
- Safe v1.4.1 (`SafeL2`), créé par la fabrique Safe ; l'adresse est connue avant le
  déploiement (CREATE2), et le revendeur peut émettre le jeton vers elle ;
- module Safe 4337 v0.3.0, point d'entrée ERC-4337 **v0.7** ;
- signataire partagé WebAuthn des contrats passkey Safe v0.2.1, seul propriétaire (seuil 1),
  avec la clé publique P-256 de la passkey ; vérification par le **précompilé P-256
  (RIP-7212)** d'Arbitrum, avec le vérificateur Solidity FCL en secours ;
- **le compte est déployé par sa première opération**, sponsorisée (`initCode`).

**Paymaster** : contrat propre, [PaymasterRegistre](../../contracts/src/PaymasterRegistre.sol),
fondé sur `Paymaster` et `PaymasterSigner` d'OpenZeppelin 5.7 (bibliothèque auditée). Il
ne sponsorise une opération qu'à deux conditions :
1. elle appelle, sans valeur ni appel délégué, une fonction du registre : émission,
   transfert, changement de statut, destruction ;
2. le **service de sponsoring** de l'éditeur l'a signée. Les règles contre l'abus de
   0004 (revendeur autorisé, quotas par jeton et par période) s'appliquent hors chaîne,
   avant la signature.

Sa validation ne lit que des immuables : aucune mise en jeu (stake) n'est exigée par les
bundlers.

**Bundler** : **n'importe quel bundler ERC-4337** compatible avec le point d'entrée v0.7,
y compris l'éditeur lui-même : toute adresse peut appeler `EntryPoint.handleOps` et se faire
rembourser. Le choix d'un fournisseur (Pimlico, Alchemy, Coinbase…) ou d'un bundler
auto-hébergé relève de la mise en œuvre des services ([0008](0008-services-et-applications.md)) ;
il ne change rien aux comptes ni au paymaster.

**Mode de repli** (0004) : sans paymaster, le compte paie lui-même son gas, avec le même
point d'entrée et la même passkey.

## Preuve de concept (Arbitrum Sepolia, 2026-11-18)

**Adresses** : paymaster `0xFFE024B2823915B163f141e2EE8114E61C426085` (vérifié sur
Arbiscan et Sourcify ; signataire et propriétaire : l'adresse de testnet ; propriété
transférée à la Safe de l'éditeur le 2026-11-20, voir la gouvernance de
[0005](0005-contrat-du-registre.md#gouvernance-2026-11-20)), point d'entrée
v0.7 `0x0000000071727De22E5E9d8BAf0edAc6f37da032`. Voir
[contracts/deployments/](../../contracts/deployments/README.md).

**Scénario** ([ScenarioCompte.s.sol](../../contracts/script/ScenarioCompte.s.sol)) : un
revendeur jetable émet un jeton vers l'adresse d'un compte Safe A pas encore déployé. A,
sans aucun ETH, est déployé par sa première opération sponsorisée (déclaration de vol), puis
revient à « actif » et cède le jeton au compte B. **Mode de repli** : B, sans paymaster,
paie lui-même son déploiement avec la déclaration de vol, le retour actif et la cession
à A. A détruit enfin le jeton (sponsorisé), ce qui libère le HMAC. Les passkeys sont
simulées : des clés P-256 signent exactement ce que signerait un authentificateur WebAuthn.
L'adresse de testnet a joué le bundler : aucun fournisseur n'a été nécessaire.

**Surcoût mesuré** ([mesurer_couts.py](../../contracts/script/mesurer_couts.py), mesure
du 2026-11-18 17:02 UTC, projection sur Arbitrum One au prix de base de 0,020 gwei,
ETH = 1 744 $). Comparaison avec les opérations directes d'un compte classique (mesure
de [0005](0005-contrat-du-registre.md#déploiement-sur-arbitrum-sepolia-2026-11-18)) :

| Opération | Compte classique | Compte 4337 sponsorisé | Compte 4337 payant lui-même |
|---|--:|--:|--:|
| Changement de statut | 36 238 gaz — 0,0013 $ | 162 792 gaz — 0,0062 $ | 143 356 gaz — 0,0055 $ |
| Transfert | 64 748 gaz — 0,0024 $ | 191 774 gaz — 0,0073 $ | 172 369 gaz — 0,0067 $ |
| Destruction | 59 897 gaz — 0,0022 $ | 163 022 gaz — 0,0063 $ | — |
| Déploiement du compte + changement de statut | — | 516 511 gaz — 0,019 $ | 528 443 gaz — 0,019 $ |

Gaz : gaz de la transaction `handleOps` sur Arbitrum Sepolia, hors part L1. Coût en
dollars : part L1 comprise.

Lecture :
- **Surcoût par opération ≈ 107 000 gaz** pour le compte ERC-4337 et la passkey (point
  d'entrée, module Safe, vérification WebAuthn), plus **≈ 19 000 gaz** pour le paymaster :
  environ **0,004 à 0,005 $ de plus** par opération sur Arbitrum One. Un changement de statut
  coûte 4,5 fois plus, un transfert 3 fois plus.
- **Déploiement du compte ≈ 354 000 gaz, ≈ 0,013 $**, une fois par propriétaire, payé avec
  sa première opération.
- La **part L1** monte à 13 000 à 21 000 gaz par opération (contre 2 000 à 3 000) : la
  signature WebAuthn alourdit les données publiées sur Ethereum. Elle reste inférieure à
  10 % du coût.
- Le **précompilé P-256** est actif sur Arbitrum Sepolia : la validation y coûte environ
  200 000 gaz de moins qu'avec le vérificateur Solidity de secours.
- Gaz facturé au payeur par le point d'entrée : 5 000 à 52 000 gaz de plus que la
  transaction (préVérification de 60 000, pénalité de 10 % sur le gaz d'exécution réservé
  et non consommé, remboursements de stockage non répercutés). C'est la marge d'un bundler
  tiers ; quand l'éditeur est lui-même bundler, elle lui revient.
- Ordre de grandeur pour 10 000 téléphones (émission, création du compte, une cession, une
  déclaration de vol) : environ 80 + 130 + 73 + 62 ≈ **350 $**. Le coût reste inférieur au
  centime par opération : 0004 n'est pas remis en cause.

**Pistes d'économie** (non mesurées) : regrouper plusieurs opérations dans un même
`handleOps`, utiliser `Safe` au lieu de `SafeL2` (moins d'événements), alléger
l'initialisation du compte.

**Enseignement** : la simulation de `forge script` sous-estime le gaz d'exécution, car elle
enchaîne tout dans un seul contexte (stockage « chaud », remise à zéro d'emplacements écrits
dans la même simulation, EIP-2200). Une destruction validée en simulation avec 70 000 gaz
réservés en a demandé ~79 000 sur la chaîne et a échoué. L'opération échouée a été payée
par le paymaster. Le jeton n° 2 reste ainsi sur le testnet, détenu par un compte dont la
passkey simulée n'a pas été conservée. Les limites d'exécution sont désormais fixées d'après
`cast estimate` sur la chaîne, comme le fera un bundler (`eth_estimateUserOperationGas`).

## Options écartées

- **Compte propre fondé sur OpenZeppelin 5.7** (`Account`, `SignerWebAuthn`, `ERC7821`) :
  plus léger (déploiement par clone), mais assemblage propre à auditer, et récupération par
  gardiens à construire. Le surcoût mesuré de Safe est acceptable.
- **ZeroDev, Coinbase Smart Wallet** : pas d'avantage décisif sur Safe, écosystème de
  modules et de récupération moins standard.
- **Paymaster de Pimlico** (ou d'un autre fournisseur) : exige un compte chez le
  fournisseur et des règles de sponsoring hébergées chez lui. Un contrat propre garde les
  règles et les fonds chez l'éditeur, et coûte autant. Le paymaster propre doit être
  audité (jalon 2 → 3).
- **Paymaster sans signature, limité au registre** : n'importe qui pourrait vider le dépôt
  avec des opérations vouées à l'échec, que le paymaster paie quand même.

## Conséquences

**Prix accepté**
- Surcoût d'environ 3 à 4,5 fois par opération et ≈ 0,013 $ par compte créé, à la charge de
  l'éditeur.
- Le **service de sponsoring** (clé de signature du paymaster) est un point de
  centralisation de plus, couvert par le mode de repli : sans lui, les comptes paient
  eux-mêmes. Sa clé doit être non exportable (KMS ou HSM), comme celle de l'index HMAC.
- Dépendance au point d'entrée v0.7, imposée par le module Safe 4337 v0.3.0. Une migration
  vers un point d'entrée plus récent passera par un nouveau module Safe.

**Restent à démontrer** (prochaines sessions, sans remettre en cause ce choix)
- La **récupération par gardiens** (décision [0002](0002-detention-des-cles.md)) : le
  signataire partagé WebAuthn n'accepte qu'une passkey par compte ; une seconde passkey ou
  des gardiens passent par d'autres propriétaires (signataire WebAuthn par passkey) ou par
  un module de récupération. Démontrée le 2026-11-20 : module de récupération de Candide et
  signataire WebAuthn propre à la nouvelle passkey, voir [0015](0015-recuperation-par-gardiens.md).
- La soumission par un **bundler public**, qui vérifie les règles ERC-7562 que le
  bundler de l'éditeur n'applique pas.
- Le **service de sponsoring** et ses quotas (0008). Fait le 2026-11-25 : clé en coffre,
  plafonds, quotas et rotation, voir [0021](0021-cle-de-sponsoring-en-coffre.md).

**Compensations**
- Aucun contrat de compte propre : seuls des contrats Safe audités et largement déployés.
- Les comptes, les jetons et les preuves ne dépendent d'aucun fournisseur (art. 7 règle 3) :
  le bundler et le paymaster sont remplaçables sans toucher aux comptes.
