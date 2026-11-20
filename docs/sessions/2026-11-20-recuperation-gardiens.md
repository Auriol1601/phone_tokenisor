# 2026-11-20 — Récupération par gardiens du compte et de la clé de chiffrement (phase 1)

## Bilan

**Fait** (commits `c7c92af`, `35af0ca`)

**Choix du module, après comparaison.**
- Retenu : module de récupération sociale de **Candide v0.2.0**.
  - Audité par Ackee, Nethermind et Certora (11 constats corrigés en v0.2.0) ; vérification
    formelle par Certora.
  - Source vérifiée sur Sourcify, présence contrôlée sur Arbitrum Sepolia et Arbitrum One.
  - Module Safe standard, indépendant du module 4337.
- Écartés : modificateur Delay de Zodiac avec un Safe de gardiens par compte, modules
  ERC-7579 (autre pile que 0007), gardiens copropriétaires, contrat propre.

**Contrainte découverte.** Le signataire partagé WebAuthn garde la clé de la passkey dans le
stockage du compte. La nouvelle passkey devient donc propriétaire sous la forme d'un
**signataire WebAuthn propre** (fabrique Safe v0.2.1), par `swapOwner`.

**[RecuperationGardiens.t.sol](../../contracts/test/RecuperationGardiens.t.sol)** : 13 tests
sur une copie d'Arbitrum Sepolia, avec les vrais contrats Safe et Candide.
- Récupération par proche + service ; récupération sans l'éditeur.
- Un gardien seul refusé ; annulation par le propriétaire ; confirmations falsifiées refusées.
- Compte jamais déployé récupérable ; paymaster inchangé ; remplacement d'un gardien.
- Suite Foundry complète : 106 tests.

**[sauvegarde.ts](../../attestation/src/sauvegarde.ts)** : sauvegarde de la clé de
chiffrement.
- Clé X25519 dérivée d'une graine (RFC 9180 `DeriveKeyPair`).
- Partage de Shamir 2 sur 3 avec `shamir-secret-sharing` 0.0.4 (Privy, audits Cure53 et
  Zellic).
- Parts scellées par HPKE pour chaque gardien, puis remises scellées pour une clé temporaire
  du nouvel appareil, signée par le compte (ERC-1271).
- 13 tests ; suite de l'attestation : 48 tests.

**Scénario de bout en bout** réussi sur Arbitrum Sepolia : 16 étapes, **74 contrôles**,
jeton n° 11.
- Le compte du vendeur est créé avec ses trois gardiens.
- Une demande frauduleuse est annulée par le vendeur pendant le délai de garde.
- Passkey perdue : le service seul est refusé ; avec le proche, le délai de 3 minutes
  démarre ; la finalisation et la remise des parts sont refusées avant son terme ; ensuite
  la nouvelle passkey est propriétaire.
- La clé X25519 est reconstituée et l'attestation de nouveau déchiffrée.
- CU1 et cession avec la nouvelle passkey ; l'ancienne ne prouve plus rien.
- Le compte de l'acquéreur est créé avec ses gardiens par sa première opération 4337.

**Coût** (projection sur Arbitrum One) :
- gardiens à la création du compte : ≈ 0,008 $ de plus ;
- récupération complète : ≈ 0,019 $ ;
- annulation : 0,004 $.

**Décisions**
- [0015](../decisions/0015-recuperation-par-gardiens.md) **acceptée** (choix de l'utilisateur,
  toutes les recommandations retenues) :
  - module de Candide ;
  - gardiens : un proche, un appareil de secours, le service de récupération de l'éditeur ;
    seuil 2 ;
  - délai de garde de **3 jours** au pilote ;
  - opérations relayées par l'éditeur, paymaster inchangé ;
  - graine partagée entre les mêmes gardiens, dont une part pour le service de l'éditeur.
- Pile technologique amendée (commit `constitution:`) : récupération du compte, sauvegarde de
  la clé de chiffrement.
- Renvois ajoutés dans [0002](../decisions/0002-detention-des-cles.md),
  [0006](../decisions/0006-attestation.md) et [0007](../decisions/0007-portefeuille-safe-pimlico.md).
  0002 reste « Proposé » : le ré-enveloppement à la cession n'est pas démontré.

**Sujets apparus et reportés**
- **Déclaration de vol pendant le délai de garde** : le propriétaire sans téléphone ne peut
  rien déclarer pendant 3 jours, et le statut reste « actif » à la consultation.
- **Bundler public** : l'inscription des gardiens par `initCode` relève d'ERC-7562 (STO-022),
  qui exige une fabrique ayant déposé une mise. En attendant, les comptes sont créés par un
  appel direct à la fabrique ou par le bundler de l'éditeur.
- Application (0008) :
  - vérification hors chaîne par le service de récupération ;
  - alerte du propriétaire sur `RecoveryExecuted` ;
  - acheminement et garde des parts scellées ;
  - graine dans le trousseau et nouveau partage quand les gardiens changent ;
  - seconde passkey copropriétaire en complément.
- Clé du service de récupération en KMS ou HSM (coffre de production).
- Passkey compromise qui annule les récupérations (avec « clé du détenteur compromise »).
- Modèle C4 : gardiens, service de récupération, relais.
- Jetons n° 2 et 8 définitivement bloqués : leurs comptes ont été créés sans gardiens.
- Restent des sessions précédentes :
  - cession de l'attestation, KEM hybride post-quantique ;
  - preuve ERC-6492 par `eth_call`, vraie passkey, rapprochement IMEI affiché / jeton ;
  - service de sponsoring, coffre de production, rotation du pepper, indexeur ;
  - second fournisseur d'épinglage, `vct` définitif, licence du code ;
  - **timelock et multisignature (0005)**.

**Phase 1** : toutes les briques techniques risquées sont démontrées sur Arbitrum Sepolia.
Pour le jalon 1 → 2, il reste :
- l'acceptation de [0005](../decisions/0005-contrat-du-registre.md) (timelock, multisignature)
  avant tout déploiement sur Arbitrum One ;
- les formalités légales auprès de l'ARTCI (art. 7 règle 7).

## Prompt de passation

```text
Sujet : gouvernance du registre (décision 0005, jalon 1 → 2) — confier l'administration et
les mises à jour du registre à un timelock piloté par une multisignature de l'éditeur, le
démontrer sur Arbitrum Sepolia et soumettre 0005 à acceptation avant tout déploiement sur
Arbitrum One.

Contexte : toutes les briques de la phase 1 sont démontrées sur Arbitrum Sepolia, dont la
récupération par gardiens (0015, acceptée) ; le scénario de bout en bout passe (16 étapes,
74 contrôles). Le registre (proxy UUPS) est déployé ; ses rôles (DEFAULT_ADMIN_ROLE,
METTEUR_A_JOUR, GESTIONNAIRE_REVENDEURS) et la propriété du paymaster sont détenus par
l'adresse de testnet. Pour le jalon 1 → 2, il reste 0005 et les formalités légales. Voir
docs/sessions/2026-11-20-recuperation-gardiens.md.

À lire d'abord :
- CLAUDE.md et constitutions/ (art. 4 mission 6, art. 7 règles 3 et 4, roadmap : jalon
  1 → 2, gel des mises à jour en phase 4, pile technologique) ;
- docs/decisions/0005 (précisions de la phase 1, déploiement sur Sepolia), 0007 (Safe,
  paymaster Ownable), 0015 (relais, modules Safe), 0004 ;
- contracts/src/RegistreJetons.sol, contracts/src/PaymasterRegistre.sol,
  contracts/script/Deployer.s.sol, contracts/test/MiseAJour.t.sol, contracts/deployments/.

Contraintes :
- art. 4 mission 6 : les détenteurs voient toute mise à jour à l'avance ; gel prévu ;
- art. 7 règle 4 : centralisation explicite, limitée, compensée ; règle 3 : jetons,
  transferts et preuves restent valides sans l'éditeur ;
- contrats audités (TimelockController d'OpenZeppelin, Safe en multisignature), aucun
  contrat de gouvernance propre ; règles de choix de la pile ;
- aucun déploiement sur Arbitrum One ; aucune clé ni secret dans le dépôt ; données fictives.

Objectif et livrables :
- configuration comparée puis choisie : délai du timelock (7 jours minimum selon 0005),
  proposeurs, exécuteurs, annulateurs ; multisignature Safe (nombre de signataires, seuil,
  nature des clés) ; répartition des rôles du registre et du paymaster ; renonciation de
  l'adresse de déploiement ;
- tests Foundry : mise à jour par le timelock, exécution avant le délai refusée,
  annulation, aucun rôle résiduel au déployeur, gel (renonciation) ;
- démonstration sur Arbitrum Sepolia (délai court) : rôles transférés au timelock et à la
  multisignature, une mise à jour proposée, visible, puis exécutée après le délai ;
- script de déploiement réel prêt, refus d'Arbitrum One maintenu ; dossier 0005 complété
  et soumis à acceptation.

Points à trancher pendant la session :
- délai du timelock ; composition et seuil de la multisignature ;
- autorisation et révocation des revendeurs : sous timelock ou directes (révocation
  urgente) ;
- qui peut annuler une mise à jour ; modalités et date du gel ;
- gouvernance du paymaster (propriétaire, retrait des fonds) et de la clé de sponsoring.

Hors sujet : récupération par gardiens (faite, 0015), déclaration de vol pendant le délai de
garde, cession de l'attestation, KEM post-quantique, applications, bundler public, service
de sponsoring, formalités légales, déploiement sur Arbitrum One.

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
