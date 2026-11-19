# 0004 — Frais de transaction sponsorisés par l'éditeur

- **Statut** : Accepté
- **Date** : 2026-11-09
- **Constitution** : art. 6 (simplicité), art. 7 (règle 6), art. 9

## Contexte

Toute écriture sur la blockchain (émission, transfert, déclaration de vol) coûte des frais
(*gas*) payés au réseau. L'application doit être **gratuite pour les utilisateurs** dans un
premier temps, et le propriétaire ne doit jamais avoir à acheter ni à manipuler de
crypto-actifs.

## Options

1. **Frais sponsorisés** par un paymaster alimenté par l'éditeur (retenue).
2. **Chaque acteur paie** : le revendeur l'émission, le propriétaire les transferts et la
   déclaration de vol. Plus simple techniquement, mais le propriétaire devrait détenir des
   crypto-actifs. Écartée.

## Décision

- Chaque utilisateur dispose d'un **compte intelligent** (abstraction de compte,
  ERC-4337), créé automatiquement par l'application, sans phrase de récupération, et
  protégé par une **passkey** (clé P-256 dans l'enclave sécurisée, déverrouillée par
  biométrie).
- Les opérations passent par un **paymaster** : un contrat alimenté par l'éditeur, qui paie
  le gas à la place de l'utilisateur.
- Les lectures (consultation du statut, vérification d'une preuve de possession) ne coûtent
  rien.

## Conséquences

**Prix accepté**
- Un **coût réel pour l'éditeur**, faible et prévisible. Mesure du 2026-11-18 (registre
  sur Arbitrum Sepolia, projection sur Arbitrum One, hors surcoût ERC-4337) : environ
  **0,0085 $ par émission**, 0,0024 $ par transfert, 0,0013 $ par déclaration de vol,
  soit environ 85 $ pour 10 000 émissions. Détail dans
  [0005](0005-contrat-du-registre.md#déploiement-sur-arbitrum-sepolia-2026-11-18).
  Avec le compte intelligent et le paymaster (mesure du 2026-11-18, détail dans
  [0007](0007-portefeuille-safe-pimlico.md#preuve-de-concept-arbitrum-sepolia-2026-11-18)) :
  environ **0,006 $ par changement de statut**, 0,007 $ par transfert, plus **0,013 $ par
  compte créé**, une fois ; soit 3 à 4,5 fois le coût d'une opération directe, toujours
  sous le centime.
- Un **nouveau point de centralisation** : le paymaster.
- L'éditeur doit acquérir de l'ETH : point à valider juridiquement dans l'UEMOA (voir
  [cadrelegal-ci.md](../recherche/cadrelegal-ci.md) §5).

**Compensations**
- **Règles de sponsoring** contre l'abus : seuls les revendeurs autorisés voient leurs
  émissions sponsorisées ; transferts et déclarations limités par jeton et par période.
- **Mode de repli** : si le paymaster s'arrête (fonds épuisés, disparition de l'éditeur),
  les jetons, transferts et preuves restent valides. Seule la gratuité s'arrête : le
  propriétaire peut payer lui-même le gas depuis son compte (démontré sur Arbitrum Sepolia
  le 2026-11-18, voir [0007](0007-portefeuille-safe-pimlico.md)).
- **Supervision** du solde du paymaster et alerte avant épuisement.

**Évolution prévue** : après la phase gratuite, le coût pourra être refacturé aux
revendeurs (abonnement ou prix par émission) sans rien changer pour les propriétaires.
