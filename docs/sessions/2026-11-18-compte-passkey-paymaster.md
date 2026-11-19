# 2026-11-18 — Compte ERC-4337 protégé par passkey et paymaster sur Arbitrum Sepolia (phase 1)

## Bilan

**Fait** (commits `3e55a9b`, `b10cd1f`)
- **Paymaster** [PaymasterRegistre](../../contracts/src/PaymasterRegistre.sol), fondé sur
  OpenZeppelin 5.7 : il sponsorise uniquement les appels simples aux fonctions du registre
  (émission, transfert, statut, destruction), signés par le service de sponsoring de
  l'éditeur. Validation sans état, donc sans mise en jeu. Déployé et vérifié (Arbiscan,
  Sourcify) sur Arbitrum Sepolia : `0xFFE024B2823915B163f141e2EE8114E61C426085`, dépôt
  de 0,003 ETH de test.
- **Compte** : Safe 1.4.1 + module 4337 v0.3.0 + signataire partagé WebAuthn de Safe,
  contrats déjà déployés partout, point d'entrée v0.7. Utilitaire
  [CompteSafePasskey.sol](../../contracts/test/utils/CompteSafePasskey.sol) : adresse
  CREATE2, `initCode`, opérations, assertion WebAuthn simulée (clé P-256 Foundry).
- **Scénario** [ScenarioCompte.s.sol](../../contracts/script/ScenarioCompte.s.sol) passé
  sur Arbitrum Sepolia :
  - émission vers un compte pas encore déployé ;
  - parcours sponsorisé : déploiement par la première opération, vol, retour actif,
    cession ; le compte n'a jamais détenu d'ETH ;
  - **mode de repli** : un autre compte paie lui-même son déploiement, un vol, un retour
    actif et une cession ;
  - destruction sponsorisée, HMAC libéré.
  
  L'adresse de testnet a joué le bundler : aucun fournisseur n'a été utilisé.
- **Surcoût mesuré** ([mesurer_couts.py](../../contracts/script/mesurer_couts.py) étendu à
  `handleOps`) : ≈ +107 000 gaz par opération pour le compte et la passkey, ≈ +19 000 pour
  le paymaster, ≈ 354 000 gaz pour créer un compte. Sur Arbitrum One : ≈ 0,006 $ par
  changement de statut, 0,007 $ par transfert, 0,013 $ par compte, contre 0,0013 et
  0,0024 $ en direct. Le précompilé P-256 (RIP-7212) est actif sur Arbitrum Sepolia.
- 76 tests passent : 13 tests unitaires du paymaster, 7 tests sur une copie d'Arbitrum
  Sepolia avec les vrais contrats Safe.
- **Incident** : une première exécution a échoué sur la destruction (gaz d'exécution
  réservé insuffisant, sous-estimé par la simulation de `forge script`). Le jeton n° 2
  reste sur le testnet, détenu par un compte dont la passkey simulée est perdue. Limites
  désormais tirées de `cast estimate` sur la chaîne.

**Décisions**
- [0007](../decisions/0007-portefeuille-safe-pimlico.md) réécrite et **acceptée**, sur
  décision de l'utilisateur : compte Safe protégé par passkey, paymaster propre vérifiant,
  n'importe quel bundler ERC-4337. Pimlico est écarté comme paymaster ; le fournisseur
  du bundler relève de 0008.
- [Pile technologique](../../constitutions/piletechnologique.md) amendée (commit
  `constitution:`).
- [0004](../decisions/0004-frais-sponsorises.md) : coût avec compte intelligent, mode de
  repli démontré.

**Sujets apparus et reportés**
- **Récupération par gardiens** (0002, 0007) : le signataire partagé n'accepte qu'une
  passkey par compte ; une seconde passkey ou des gardiens demandent un autre montage
  (signataire WebAuthn par passkey, module de récupération). À démontrer.
- **Bundler public** : soumettre une opération via un bundler tiers pour vérifier les
  règles ERC-7562 (accès au stockage du signataire partagé, précompilé P-256).
- **Service de sponsoring** : quotas par jeton et par période, clé non exportable (0008).
- **Pistes d'économie** non mesurées : regrouper les opérations, `Safe` au lieu de
  `SafeL2`, initialisation du compte plus légère.
- 0008 cite encore permissionless.js comme bibliothèque du portefeuille : à revoir avec
  0008.
- Émission par un revendeur doté d'un compte intelligent : le paymaster l'accepte, mais elle
  n'a pas été jouée.
- Restent des sessions précédentes : écriture de `deployments/<chainId>.json` après
  confirmation, indexeur et réémission d'un même HMAC, préfixe `00` (GSMA), licence du
  code, clé du détenteur compromise.

**Jalon 1 → 2** : la brique « l'utilisateur ne paie jamais » est validée sur le testnet.
Manquent la preuve de possession (CU1) et la consultation par IMEI, qui dépendent de
0006 et 0008.

## Prompt de passation

```text
Sujet : preuve de possession (CU1) par le compte Safe protégé par passkey — le
propriétaire signe un défi aléatoire, un tiers le vérifie (ERC-1271) contre le détenteur
du jeton du registre de Sepolia (phase 1).

Contexte : le registre (proxy 0x43bb930C544036027269B5Fb706b0088389D3524) et le paymaster
(0xFFE024B2823915B163f141e2EE8114E61C426085) sont déployés sur Arbitrum Sepolia. Les
comptes Safe protégés par passkey y détiennent, cèdent et déclarent volés des jetons,
frais sponsorisés ou payés en mode de repli ; la décision 0007 est acceptée. Voir
docs/sessions/2026-11-18-compte-passkey-paymaster.md. Le jalon 1 → 2 exige encore la
preuve de possession et la consultation par IMEI.

À lire d'abord :
- CLAUDE.md et constitutions/ (mission art. 5 CU1, pile technologique, roadmap) ;
- docs/decisions/0007 (compte Safe + passkey), 0006 (attestation, proposé), 0002 ;
- contracts/README.md, contracts/test/utils/CompteSafePasskey.sol,
  contracts/test/CompteSafePasskey.t.sol.

Contraintes :
- art. 7 règle 7 : données fictives uniquement ; art. 7 règle 3 : la preuve doit rester
  vérifiable sans l'éditeur (lecture directe de la chaîne) ;
- art. 6 : divulgation minimale, cryptographie invisible pour l'utilisateur ;
- aucun déploiement sur Arbitrum One ; aucune clé ni secret dans le dépôt (keystore
  Foundry « phonetok-sepolia », mot de passe dans ~/.foundry/phonetok-sepolia.mdp) ;
- Foundry dans ~/.foundry/bin ; toujours --sender ; la simulation de forge script
  sous-estime le gaz d'exécution (voir 0007).

Objectif et livrables :
- format du défi (anti-rejeu : nonce, échéance, chaîne, registre, identifiant du jeton,
  domaine du vérificateur), signé par la passkey selon EIP-712 ou ERC-7739 ;
- vérification par un tiers : ownerOf(id) puis isValidSignature (ERC-1271) du Safe,
  en lecture seule, testée sur une copie d'Arbitrum Sepolia et sur le vrai réseau
  (eth_call) ;
- cas refusés : autre passkey, défi expiré ou rejoué, jeton volé ou cédé ;
- décision consignée (nouveau dossier ou complément de 0006).

Points à trancher pendant la session :
- message signé : défi brut, EIP-712, ou enveloppe ERC-7739 contre le rejeu entre comptes ;
- vérification hors chaîne (viem/eth_call) seule, ou aussi un contrat vérificateur ;
- place de la divulgation sélective (SD-JWT, 0006) : liaison au défi maintenant ou plus tard.

Hors sujet : récupération par gardiens, bundler public, service de sponsoring, chiffrement
et IPFS, service de consultation, applications, indexeur, timelock et multisignature.

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
