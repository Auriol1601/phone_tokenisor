# 0015 — Récupération par gardiens : module de récupération Safe audité, sauvegarde partagée de la clé de chiffrement

- **Statut** : Accepté (2026-11-20), sur décision de l'utilisateur, après la preuve de concept
  sur Arbitrum Sepolia : toutes les recommandations retenues (module de Candide, 3 gardiens
  au seuil 2, délai de garde de 3 jours au pilote, part de la clé détenue par le service de
  l'éditeur)
- **Date** : 2026-11-20
- **Complété par** : [0017](0017-chiffrement-post-quantique.md) (Proposé, 2026-11-24) : clé
  hybride MLKEM768-X25519 dérivée de la même graine, parts scellées avec la même suite,
  champ `cle` du message `RemiseDePart` en `bytes`
- **Constitution** : [pile technologique](../../constitutions/piletechnologique.md) (amendée :
  récupération du compte, sauvegarde de la clé de chiffrement). Met en œuvre
  [0002](0002-detention-des-cles.md) et l'art. 4 mission 2, dans le respect de l'art. 6
  (simplicité) et de l'art. 7 règles 2, 3, 4 et 6.

## Contexte

Un propriétaire qui perd son téléphone perd sa **passkey**, seul propriétaire de son compte
Safe ([0007](0007-portefeuille-safe-pimlico.md)) : son jeton est bloqué, comme les jetons de
test n° 2 et 8. Il perd aussi sa **clé X25519**, donc l'accès à son attestation
([0006](0006-attestation.md)). [0002](0002-detention-des-cles.md) a fixé l'orientation :
récupération par gardiens 2 sur 3, ne dépendant pas uniquement de l'éditeur, clé de
chiffrement distincte de la passkey mais couverte par la récupération.

Contraintes : contrats audités et aucun contrat de compte propre (0007) ; aucun gardien de
l'éditeur ne peut déchiffrer une attestation (art. 7 règle 2) ; récupération possible sans
l'éditeur (règle 3) ; un gardien de l'éditeur est une centralisation à consigner (règle 4) ;
aucun crypto-actif pour l'utilisateur (règle 6).

**Contrainte technique.** Le signataire partagé WebAuthn de Safe garde la clé publique de la
passkey dans le stockage du compte. Un module Safe ne peut que remplacer des propriétaires
(`swapOwner`), pas réécrire ce stockage : la nouvelle passkey doit devenir un **propriétaire
distinct**.

## Décision

### Compte : module de récupération sociale de Candide, v0.2.0

- Module Safe standard (`execTransactionFromModule`), indépendant du module 4337 : rien ne
  change dans le compte, le point d'entrée, le paymaster ni les preuves de 0012.
- Audits Ackee (v0.0.1), Nethermind et Certora. Certora a relevé 15 constats (1 moyen,
  5 faibles, 9 informatifs) ; 11 sont corrigés en v0.2.0, avec une revue des correctifs, et
  4 sont acceptés. Vérification formelle par Certora. Code source vérifié sur Sourcify
  (solc 0.8.20, OpenZeppelin 4.9.6).
- Déployé aux mêmes adresses sur toutes les chaînes prises en charge, une adresse par délai de
  garde :

  | Délai | Adresse | Arbitrum One | Arbitrum Sepolia |
  |---|---|---|---|
  | 3 jours | `0x00480F5ecC008995469fA7e12c70Ef3DC9FEe7fD` | oui | oui |
  | 7 jours | `0xEaC444E2F28469E641215F129874Aff8294cAfE0` | oui | oui |
  | 14 jours | `0x4d92D03a47468d9FC62495d85E3F205b4616FC5c` | oui | oui |
  | 3 minutes (essais) | `0x4dF6081A82E07A7cD99aEf91C72d12a5138e468B` | non | oui |

  Présence du code et `VERSION() = "0.2.0"` contrôlées sur les deux chaînes le 2026-11-20
  (lecture seule).

- **Déroulé.**
  1. Les gardiens signent hors chaîne un message EIP-712 :
     `ExecuteRecovery(address wallet, address[] newOwners, uint256 newThreshold, uint256 nonce)`.
  2. **N'importe qui** soumet les confirmations (`multiConfirmRecovery`). Le seuil atteint, le
     **délai de garde** démarre.
  3. Pendant le délai, le compte, donc la passkey actuelle, peut **annuler**
     (`cancelRecovery`). L'annulation invalide le nonce et toutes les confirmations
     recueillies.
  4. Après le délai, **n'importe qui** finalise (`finalizeRecovery`) : le module remplace le
     propriétaire.
- Gardiens au choix : adresse classique (ECDSA) ou contrat (ERC-1271), par exemple le compte
  Safe d'un proche protégé par sa propre passkey.

**Nouvelle passkey** : elle devient propriétaire sous la forme d'un **signataire WebAuthn
propre à la passkey** (`SafeWebAuthnSignerProxy`). Il est créé par la fabrique des contrats
passkey Safe v0.2.1 (`0x1d31F259eE307358a26dFb23EB365939E8641195`), la même suite que le
signataire partagé (0007). Son adresse est déterministe, et n'importe qui peut le déployer.
Les assertions WebAuthn gardent le même format ; seule change l'adresse du signataire dans la
signature de contrat Safe. L'ancienne configuration du signataire partagé reste dans le
stockage du compte, sans effet, puisqu'il n'est plus propriétaire.

**Gardiens inscrits à la création du compte.** Les données d'initialisation du Safe activent
le module et inscrivent les gardiens et le seuil (appels du MultiSend). Un compte **jamais
déployé** reste ainsi récupérable : ses données d'initialisation sont publiques, n'importe
qui le déploie, puis les gardiens agissent. L'adresse du compte dépend des gardiens
initiaux. Le propriétaire les change ensuite à volonté : ajout, révocation et seuil, par
transaction Safe relayée.

### Gardiens : 3, seuil 2 (choix par défaut du pilote)

| Gardien | Sur la chaîne | Signature |
|---|---|---|
| Un **proche** qui a l'application | son compte Safe, protégé par sa passkey | ERC-1271 |
| Un **appareil de secours** du propriétaire (second téléphone, tablette) ou un second proche | signataire WebAuthn de sa passkey, ou compte Safe | ERC-1271 |
| Le **service de récupération de l'éditeur** | clé ECDSA non exportable (KMS ou HSM), distincte des clés de sponsoring et du pepper | ECDSA |

- Le service de l'éditeur ne confirme qu'après une **vérification hors chaîne** du demandeur.
  Ses modalités (identité, facture FNE, numéro de téléphone) relèvent de l'application
  ([0008](0008-services-et-applications.md)).
- **Centralisation consignée (art. 7 règle 4)** : une seule fonction, co-signer une
  récupération. Compensations :
  1. seul, il ne peut rien (seuil 2) ;
  2. le propriétaire alerté peut annuler pendant le délai de garde ;
  3. le proche et l'appareil de secours suffisent sans lui (règle 3) ;
  4. le propriétaire peut le révoquer ou le remplacer à tout moment ;
  5. il ne détient aucune clé capable de déchiffrer une attestation (voir plus bas).
- Les gardiens ne sont pas un nouvel acteur de l'art. 3 : le proche est un utilisateur de
  l'application, l'appareil appartient au propriétaire, le service fait partie du système.

**Délai de garde : 3 jours** au pilote, révisable. Un délai plus long laisse plus de temps
pour déjouer une récupération frauduleuse, mais retarde d'autant le propriétaire qui a
vraiment perdu son téléphone, notamment pour déclarer le vol (voir conséquences). Changer
de délai revient à changer de module (désactiver, activer, réinscrire les gardiens).

### Paiement des opérations de récupération : relais de l'éditeur

Toutes les opérations de récupération sont des **transactions ordinaires**, soumises par une
adresse de l'éditeur qui en paie le gaz (le **relais**, le même rôle que son bundler) :
- confirmations et lancement du délai (`multiConfirmRecovery`) ;
- finalisation (`finalizeRecovery`) ;
- déploiement du signataire de la nouvelle passkey (`createSigner`) et, au besoin, du compte
  d'un gardien ou du compte récupéré ;
- opérations du propriétaire sur le module : annulation, gestion des gardiens. Elles prennent
  la forme d'une **transaction Safe** (`execTransaction`) signée par la passkey et relayée,
  sans remboursement.

Le paymaster reste **limité au registre** (0007), sans modification. Sans l'éditeur, n'importe
qui peut relayer : un gardien, un tiers, un autre service. Seule la gratuité s'arrête, comme
pour le mode de repli de 0004. Le service de relais applique ses propres règles contre
l'abus : il ne relaie que les opérations de récupération des comptes connus.

### Clé de chiffrement : graine partagée entre les mêmes gardiens

- La clé X25519 du propriétaire **dérive d'une graine** de 32 octets aléatoires
  (`DeriveKeyPair`, [RFC 9180](https://www.rfc-editor.org/rfc/rfc9180) §7.1.3). La clé privée
  reste non extractible ; la graine est le seul secret à sauvegarder.
- La graine est partagée par **Shamir**, au même seuil que le compte (2 sur 3), entre les
  mêmes gardiens. Chaque part est scellée par **HPKE** pour la clé X25519 de son gardien. Le
  contexte (compte, clé publique du propriétaire, seuil, numéro de part) est authentifié par
  chaque scellement.
- **Remise après la récupération du compte seulement.** Le nouvel appareil tire une clé
  temporaire et la fait signer par le compte : message EIP-712
  `RemiseDePart(address compte, bytes32 cle, uint64 echeance)`, domaine de 0012. Un gardien
  ne remet sa part, scellée pour cette clé, que si la signature est valide (ERC-1271). Or
  elle ne l'est qu'une fois la nouvelle passkey propriétaire, c'est-à-dire après le délai de
  garde et sans annulation. Le propriétaire reconstitue la graine et contrôle qu'elle redonne
  sa clé publique.
- Une part seule ne révèle **rien** de la graine. Le service de l'éditeur ne détient donc
  aucune clé capable de déchiffrer une attestation (art. 7 règle 2). Deux gardiens qui
  s'entendraient pourraient reconstituer la clé, comme ils pourraient prendre le compte,
  mais le délai de garde ne protège pas cette reconstitution, qui se fait hors chaîne : la
  règle de remise doit être appliquée par chaque gardien, dans son application ou dans le
  service.
- Bibliothèque **`shamir-secret-sharing` 0.0.4** (Privy) : GF(2^8), sans dépendance, aléa
  WebCrypto ; audits Cure53 (février 2023, constat corrigé) et Zellic (juillet 2023). Elle
  ne contrôle pas le résultat d'une reconstitution : le contrôle par la clé publique est fait
  par notre code.
- Chaque gardien garde sa part scellée : l'application du proche, la base du service de
  l'éditeur, l'appareil de secours. Rien n'est publié sur IPFS. L'acheminement des parts
  scellées (par l'API de l'éditeur, qui ne peut ouvrir que la sienne) relève de 0008.
- La graine est conservée dans le trousseau sécurisé du téléphone, au même niveau de
  protection que la clé : les enclaves ne gèrent pas X25519. Elle permet de refaire le
  partage quand les gardiens changent. En preuve de concept, elle est effacée de la mémoire
  après le partage.

Mise en œuvre : [contracts/test/utils/RecuperationGardiens.sol](../../contracts/test/utils/RecuperationGardiens.sol),
[scenario/src/recuperation.ts](../../scenario/src/recuperation.ts),
[attestation/src/sauvegarde.ts](../../attestation/src/sauvegarde.ts).

## Preuve de concept (Arbitrum Sepolia, 2026-11-20)

**Tests sur une copie d'Arbitrum Sepolia**
([RecuperationGardiens.t.sol](../../contracts/test/RecuperationGardiens.t.sol), 13 tests,
vrais contrats Safe, point d'entrée et module Candide). Le compte est créé avec ses trois
gardiens et le module activé, et le condensat EIP-712 des gardiens se calcule hors chaîne.
Cas qui aboutissent :
- récupération par le proche (ERC-1271) et le service (ECDSA) : finalisation refusée avant
  le délai, puis la nouvelle passkey est propriétaire ; preuve de possession valide avec elle,
  refusée avec l'ancienne ; opération sponsorisée signée par la nouvelle, refusée avec
  l'ancienne (`AA24`) ;
- récupération **sans l'éditeur** (proche + appareil de secours) ;
- compte jamais déployé : déployé par un tiers, puis récupéré ;
- après récupération, remplacement d'un gardien par transaction Safe relayée ;
- l'événement `RecoveryExecuted` permet d'alerter le propriétaire.

Cas refusés :
- un seul gardien, fût-il l'éditeur, par signature ou en direct ;
- annulation par le propriétaire pendant le délai : finalisation impossible, confirmations non
  rejouables ; une annulation signée par un tiers est refusée (`GS024`) ;
- signature d'un non-gardien, signature pour un autre propriétaire, signature d'une autre
  passkey que celle du proche, confirmations non triées ;
- opération d'annulation présentée au paymaster (`AppelNonSponsorise`).

**Sauvegarde de la clé** ([sauvegarde.test.ts](../../attestation/test/sauvegarde.test.ts),
13 tests) :
- toute paire de gardiens reconstitue la clé, qui déchiffre l'attestation ;
- clé privée non extractible ;
- refus : une part seule, même présentée deux fois ; une part ouverte par un autre gardien ;
  un contexte modifié ; une remise altérée ou destinée à un autre appareil ; des parts de deux
  sauvegardes différentes ; une reconstitution qui ne redonne pas la clé attendue.

**Scénario de bout en bout** ([scenario/](../../scenario/README.md), journal
[bout-en-bout-421614.json](../../scenario/resultats/bout-en-bout-421614.json)) : 16 étapes,
**74 contrôles, tous passés**, jeton n° 11, compte du vendeur
`0x5e0EE6DF93b5E96056efCd9c385aD1C1A6441126`.
1. Le compte du vendeur est créé avec le module (variante de 3 minutes) et ses trois gardiens :
   proche, appareil de secours, service de l'éditeur (clé jetable).
2. Le vendeur partage la graine de sa clé X25519 entre ses gardiens.
3. **Demande frauduleuse** : le proche et le service, trompés, confirment une récupération
   vers un imposteur. Le relais lance le délai de garde. Le vendeur l'annule par une
   transaction Safe signée par sa passkey et relayée. Une simulation montre ensuite qu'il
   n'y a plus rien à finaliser et que les confirmations ne se rejouent pas. Le compte du
   proche, jamais utilisé, avait été déployé par le relais.
4. **Perte du téléphone** :
   - le service seul est refusé (simulation) ;
   - le proche et le service confirment, et le délai de garde démarre ;
   - avant la fin du délai, la finalisation est refusée et les gardiens refusent de remettre
     leur part : la signature de la nouvelle passkey ne vaut pas encore pour le compte ;
   - après 3 minutes, le relais finalise et déploie le signataire de la nouvelle passkey, qui
     devient seule propriétaire du compte.
5. **Clé de l'attestation** :
   - la clé temporaire du nouvel appareil, signée par le compte, est acceptée ;
   - la part du service seule ne reconstitue rien ;
   - les parts du proche et du service redonnent la même clé X25519, qui déchiffre de
     nouveau l'attestation lue sur IPFS.
6. **CU1** avec la nouvelle passkey : preuve valide, présentation vérifiée ; l'ancienne passkey
   ne prouve plus rien. **Cession** sponsorisée signée par la nouvelle passkey.
7. **CU3** : la première opération de l'acquéreur déploie son compte, inscrit ses trois
   gardiens et déclare le vol. Le reste du scénario de 0014 et 0006 est inchangé.
8. Ni le vendeur ni l'acquéreur n'ont jamais détenu d'ETH.

**Coût** (mesure du 2026-11-20 14:25 UTC, projection sur Arbitrum One au prix de base de
0,0201 gwei, ETH = 1 750 $) :

| Opération | Gaz | Coût sur Arbitrum One |
|---|--:|--:|
| Création d'un compte **avec** module et 3 gardiens (fabrique) | 592 204 | 0,0211 $ |
| Création d'un compte sans gardiens (fabrique, pour comparaison) | 367 690 | 0,0131 $ |
| Première opération 4337 avec création du compte et des gardiens + déclaration de vol | 741 961 | 0,0265 $ |
| Récupération : confirmations de 2 gardiens (dont une ERC-1271 par passkey) + lancement du délai | 315 486 | 0,0113 $ |
| Récupération : finalisation | 95 665 | 0,0034 $ |
| Déploiement du signataire de la nouvelle passkey | 109 495 | 0,0040 $ |
| Annulation d'une récupération (transaction Safe relayée) | 118 354 | 0,0044 $ |
| Cession 4337 signée par le signataire propre à la passkey | 203 175 | 0,0074 $ |

Lecture :
- les gardiens ajoutent **≈ 225 000 gaz, environ 0,008 $, par compte créé**, une fois ;
- une **récupération complète** coûte ≈ 520 000 gaz, environ **0,019 $**, payés par l'éditeur. Il
  faut y ajouter 0,013 $ si le compte d'un gardien doit être déployé ;
- après récupération, une opération coûte ≈ 11 000 gaz de plus (appel du signataire propre),
  sans effet visible sur le prix (0,0074 $ par cession) ;
- pour 10 000 téléphones, les gardiens ajoutent environ 80 $ ; 5 % de récupérations par an
  coûteraient environ 10 $.

Les jetons n° 2 et 8 restent bloqués : leurs comptes ont été créés sans gardiens, et rien ne
peut plus les rattraper. Seuls les comptes créés avec des gardiens sont récupérables.

## Options écartées

**Module de récupération**
- **Modificateur Delay de Zodiac + Safe des gardiens** (modèle de Safe{RecoveryHub}) : audité
  (G0 Group, 2021), mais il faut déployer par compte un modificateur et un Safe de gardiens
  (coût, complexité). Le délai par défaut de RecoveryHub est de 28 jours, avec des
  prestataires commerciaux. Une faille a été publiée en juin 2026 sur Delay v1.1.0 ; la
  récupération n'était pas touchée.
- **Modules ERC-7579** (récupération sociale de Rhinestone) : ils exigent l'adaptateur
  Safe7579 à la place du module Safe 4337 v0.3.0, donc une autre pile que 0007.
- **Gardiens copropriétaires du Safe** : avec un seuil de 1, chaque gardien contrôle le compte
  seul ; avec un seuil de 2, le propriétaire ne peut plus agir seul. Ni délai, ni annulation.
- **Seconde passkey copropriétaire** (appareil de secours, seuil 1) : utile en complément,
  mais ne couvre pas le propriétaire qui n'a qu'un téléphone. Possible plus tard, par
  transaction Safe.
- **Contrat de récupération propre** : exclu par 0007 et par la règle de choix n° 2.

**Paiement**
- **Paymaster étendu au module de récupération** : nouveau déploiement et nouvel audit, et il ne
  couvrirait que les opérations du compte (annulation, gardiens). Les confirmations et la
  finalisation ne sont pas des opérations du compte.
- **Gaz payé par les gardiens** : contraire à l'art. 7 règle 6.

**Clé de chiffrement**
- **Séquestre chez l'éditeur** : contraire à l'art. 7 règle 2.
- **Nouvel envoi par le revendeur** de sa copie de l'attestation : ne couvre que le premier
  propriétaire et dépend du revendeur. Il reste un recours, pas le mécanisme.
- **Sauvegarde dans le nuage** (Google, Apple) ou **clé dérivée de la passkey** (extension PRF
  de WebAuthn) : dépend d'un fournisseur, ou de la passkey perdue elle-même. PRF reste un
  complément possible pour les passkeys synchronisées.
- **Partage XOR maison** : code cryptographique non audité.
- **Parts publiées sur IPFS** : rien ne l'impose, et les enveloppes X25519 publiques sont
  exposées au déchiffrement différé (calcul quantique).

## Conséquences

**Prix accepté**
- Création du compte plus chère : ≈ 0,008 $ de plus, une fois (module activé, trois gardiens
  inscrits). Chaque récupération coûte ≈ 0,019 $, payés par l'éditeur.
- Le **service de récupération** est une centralisation de plus (règle 4), compensée comme
  indiqué plus haut. Sa clé doit être non exportable et distincte des autres clés de
  l'éditeur.
- **Pas de déclaration de vol pendant le délai de garde** : le propriétaire qui a perdu son
  téléphone ne contrôle plus son compte avant la fin du délai (3 jours). Le voleur, lui, ne
  peut rien faire du jeton (passkey protégée par biométrie), mais le statut reste « actif »
  à la consultation pendant ce temps. Sujet à instruire.
- **Bundler public** : l'inscription des gardiens par l'`initCode` écrit dans le stockage du
  module associé au compte. ERC-7562 (STO-022) ne l'autorise que si la fabrique a déposé une
  mise, ce qui n'est pas le cas de la fabrique Safe. Les comptes sont donc créés par un appel
  direct à la fabrique (relayé), ou par le bundler de l'éditeur. À vérifier avec le bundler
  public.
- Une **passkey compromise** peut annuler indéfiniment les récupérations : à traiter avec le
  sujet « clé du détenteur compromise ».
- Après récupération, le propriétaire du compte est un signataire propre à la passkey. Les
  applications lisent `getOwners` pour connaître l'adresse à placer dans les signatures.
- Le module est sous licence GPL-3.0 ; il est appelé, pas incorporé à notre code.

**Compensations**
- Contrats audités et déployés par d'autres, aucun contrat de compte ni de récupération
  propre.
- Récupération possible sans l'éditeur (art. 7 règle 3) : proche et appareil de secours,
  soumission par n'importe qui.
- Le propriétaire garde la main : délai de garde, annulation, choix et changement des
  gardiens.
- L'éditeur ne peut ni prendre un compte, ni déchiffrer une attestation.

## Sources

- Candide, module de récupération sociale : déploiements
  (<https://docs.candide.dev/wallet/technical-reference/deployments>), guide
  (<https://docs.candide.dev/wallet/plugins/recovery-with-guardians/>), code et audits
  (<https://github.com/candidelabs/candide-contracts>) ; source vérifiée sur Sourcify
  (chaîne 421614, `0x4dF6081A82E07A7cD99aEf91C72d12a5138e468B`).
- Ackee Blockchain, revue du module de récupération sociale de Safe
  (<https://ackee.xyz/blog/safe-social-recovery-module/>).
- Safe, récupération avec Safe{RecoveryHub}
  (<https://help.safe.global/articles/9622260218-account-recovery-with-saferecoveryhub>) ;
  Zodiac (<https://github.com/gnosisguild/zodiac>).
- Privy, `shamir-secret-sharing` (<https://www.npmjs.com/package/shamir-secret-sharing>),
  audit Cure53 (<https://cure53.de/audit-report_privy-sss-library.pdf>).
- ERC-7562, règles de validation des opérations (STO-022).
