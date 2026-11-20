# 2026-11-20 — Émission authentifiée et scénario de bout en bout du jalon 1 → 2 (phase 1)

Session ouverte dans la même conversation que les deux précédentes, à la demande de
l'utilisateur.

## Bilan

**Fait** (commits `5c5bced`, `588f238`)
- **Service de consultation** : `POST /v1/hmac` pour l'émission. Jeton d'API par revendeur,
  lié à son adresse, empreinte SHA-256 seule conservée ; rôle `REVENDEUR` lu sur le
  registre à chaque demande (403 dès la révocation on-chain) ; limitation par revendeur ;
  journal sans IMEI ; outil `administrer-jetons.ts`. 22 tests, dont 8 nouveaux.
- **[scenario/](../../scenario/README.md)** : un processus TypeScript (viem) enchaîne toutes
  les briques sur l'état réel de la chaîne. Portage du compte Safe + passkey, contrôlé
  contre Solidity et la chaîne (adresse CREATE2 du compte `0x668f…`, condensats et
  signature du vecteur de preuve). L'éditeur signe par `cast` et son keystore.
- **Scénario réussi sur Arbitrum Sepolia** : 10 étapes, **30 contrôles**, jeton n° 9.
  - Émission vers un compte non déployé.
  - Consultation « actif » et concordance (CU2).
  - Preuve de possession vérifiée par viem, autre passkey refusée (CU1).
  - Cession sponsorisée ; l'ancienne preuve ne vaut plus.
  - Déclaration de vol par la première opération de l'acquéreur ; consultation « volé » ;
    sa preuve donne l'alerte « jeton volé » (CU3).
  - Révocation : 403, puis 401.
- **Coût mesuré** (Arbitrum One) : émission 0,0078 $, compte 0,0129 $, cession 0,0074 $,
  vol + compte 0,0183 $. Vie complète du scénario ≈ 0,046 $, dont 0,038 $ pour l'éditeur.
- **Incidents** :
  - première exécution : connexion HTTP réutilisée morte, parce que les appels synchrones
    à `cast` bloquaient Node ; corrigé par des appels asynchrones ;
  - deuxième exécution : panne du nœud public pendant l'estimation du gaz. Le jeton n° 8
    reste détenu par un compte non déployé dont la passkey simulée est perdue. Corrigé par
    un nouvel essai avant diffusion seulement, et un nettoyage automatique en cas d'échec ;
  - revendeurs jetables des deux exécutions interrompues révoqués à la main, avec leurs
    jetons d'API.

**Décisions**
- [0014](../decisions/0014-emission-authentifiee-et-scenario.md) **acceptée** (choix de
  l'utilisateur) :
  - jeton d'API lié à l'adresse et rôle on-chain, plutôt qu'une signature EIP-712 par
    demande ;
  - orchestration TypeScript ;
  - compte du vendeur déployé avant la preuve.
- [0013](../decisions/0013-service-de-consultation.md) renvoie vers 0014 pour le calcul du
  HMAC à l'émission. Constitution inchangée.

**Sujets apparus et reportés**
- **Perte de passkey = jeton bloqué** : deux jetons de test (n° 2 et 8) le montrent déjà.
  La récupération par gardiens (0002, 0007) devient prioritaire avant le pilote.
- Preuve ERC-6492 par `eth_call` sans déploiement (viem `verifyHash`).
- Signature EIP-712 des demandes du revendeur (alternative écartée, possible plus tard).
- Bundler public, service de sponsoring et quotas, coffre de production, rotation et
  sauvegarde du pepper, authentification des demandeurs de consultation, conservation du
  journal d'audit (ARTCI), conteneur en `root`, cache PostgreSQL.
- Restent des sessions précédentes : condensat SD-JWT, vraie passkey, rapprochement IMEI
  affiché / jeton, pistes d'économie de gaz, émission par un revendeur à compte
  intelligent, `deployments/<chainId>.json` écrit avant confirmation, indexeur, préfixe
  `00` (GSMA), licence du code, clé du détenteur compromise.

**Jalon 1 → 2** : les deux conditions techniques sont **remplies** (scénario de bout en bout
sur le testnet, coût réel mesuré). Restent :
- l'acceptation de [0005](../decisions/0005-contrat-du-registre.md) (timelock,
  multisignature) avant tout déploiement sur Arbitrum One ;
- les formalités légales auprès de l'ARTCI (art. 7 règle 7).

En phase 1 (« valider chaque brique technique risquée »), deux briques ne sont pas encore
démontrées :
- l'**attestation** (SD-JWT, chiffrement, IPFS ; 0006), donc la partie « ne révéler que les
  champs choisis » de CU1 ;
- la **récupération par gardiens** (0002).

## Prompt de passation

```text
Sujet : attestation d'achat (décision 0006, phase 1) — SD-JWT signé par le revendeur,
chiffré pour le propriétaire et le revendeur, stocké sur IPFS, CID inscrit dans le jeton ;
divulgation sélective liée à la preuve de possession par le champ « divulgation » (0012).

Contexte : registre, paymaster, comptes Safe protégés par passkey, preuve de possession
(0012), consultation par IMEI (0013) et émission authentifiée (0014) fonctionnent sur
Arbitrum Sepolia ; le scénario de bout en bout (scenario/) passe. L'émission utilise encore
un CID fictif. Voir docs/sessions/2026-11-20-scenario-bout-en-bout.md.

À lire d'abord :
- CLAUDE.md et constitutions/ (mission art. 4 missions 1-2, art. 5 CU1 et CU3, art. 6,
  art. 7 règles 1, 2, 5 et 7, pile technologique) ;
- docs/decisions/0006 (proposé), 0002, 0009 (FNE), 0012, 0005 (clé publique du revendeur
  dans le registre) ; docs/recherche/cadrelegal-ci.md §3 (FNE) ;
- scenario/README.md, scenario/src/preuve.ts, contracts/src/RegistreJetons.sol.

Contraintes :
- art. 7 règle 7 : attestations et données personnelles fictives ; règle 2 : le système ne
  détient jamais de clé de déchiffrement ; règle 1 : rien de personnel en clair sur IPFS
  ou la chaîne ; règle 5 : rattachement à la FNE (0009) ;
- bibliothèques auditées ou standards ouverts (pile technologique, règles de choix) ;
- aucun déploiement sur Arbitrum One ; aucune clé ni secret dans le dépôt.

Objectif et livrables :
- attestation SD-JWT (VC) fictive signée ES256 par le revendeur (clé publique enregistrée
  avec son rôle), chaque champ divulgable séparément ;
- chiffrement AES-256-GCM + enveloppe HPKE (RFC 9180, X25519) pour le propriétaire et le
  revendeur ; déchiffrement par chacun, refus pour un tiers ;
- dépôt sur IPFS (nœud Kubo local en Docker), CID inscrit à l'émission ;
- présentation sélective vérifiée par un tiers : signature du revendeur, champs révélés,
  condensat de la présentation dans le champ « divulgation » du défi de 0012 ;
- 0006 complété ou remplacé ; intégration au scénario de bout en bout si le temps le permet.

Points à trancher pendant la session :
- bibliothèques SD-JWT et HPKE (maturité, audit) ;
- calcul du condensat de présentation (sd_hash) lié au défi ;
- liste des champs de l'attestation et rattachement FNE ;
- épinglage IPFS en phase 1 (Kubo seul, ou aussi un service d'épinglage).

Hors sujet : récupération par gardiens (sujet suivant pressenti), applications, bundler
public, service de sponsoring, coffre de production, timelock et multisignature.

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
