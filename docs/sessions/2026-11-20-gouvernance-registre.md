# 2026-11-20 — Gouvernance du registre : timelock et multisignature de l'éditeur (décision 0005, jalon 1 → 2)

## Bilan

**Fait** (voir l'historique git du 2026-11-23, préfixes `phase 1 : gouvernance` et `session : gouvernance`)

**Constat et correctif du gel.**
- Le gel prévu (renoncer à `METTEUR_A_JOUR`) n'était pas irréversible :
  `DEFAULT_ADMIN_ROLE`, administrateur de ce rôle et détenu lui aussi par le timelock,
  pouvait le réattribuer. Le test du gel ne couvrait pas ce cas.
- Correctif dans [RegistreJetons.sol](../../contracts/src/RegistreJetons.sol) :
  `METTEUR_A_JOUR` s'administre lui-même (`getRoleAdmin`). Sans ce correctif, les nouveaux
  tests du gel échouent.

**Configuration choisie** : toutes les recommandations ont été retenues par l'utilisateur.
- `TimelockController` d'OpenZeppelin, délai de **7 jours**.
- La Safe propose et annule seule ; tout le monde exécute après le délai ; le timelock n'a
  pas d'administrateur.
- **Safe 2 sur 3**, portefeuilles matériels, une seule Safe au pilote.
- Revendeurs autorisés et révoqués **directement** par la Safe.
- Paymaster possédé par la Safe ; clé de sponsoring immuable, rotation par un nouveau
  paymaster.
- L'adresse de déploiement ne garde aucun rôle.
- **Gel en phase 4**, sur critères, annoncé 30 jours avant.

**Outils** ([contracts/](../../contracts/README.md)) :
- bibliothèque [Gouvernance.sol](../../contracts/script/utils/Gouvernance.sol), commune aux
  scripts et aux tests ;
- [DeployerGouverne.s.sol](../../contracts/script/DeployerGouverne.s.sol) : déploiement réel
  prêt, qui refuse toujours Arbitrum One ;
- [TransfererGouvernance.s.sol](../../contracts/script/TransfererGouvernance.s.sol) et
  [MiseAJourGouvernee.s.sol](../../contracts/script/MiseAJourGouvernee.s.sol) (`proposer`,
  `executer`, `annuler`) ;
- [ScriptEditeur.sol](../../contracts/script/utils/ScriptEditeur.sol) : signature des
  transactions Safe par les keystores des signataires. Les scripts de la phase 1 passent
  par la Safe.

**Tests** :
- [Gouvernance.t.sol](../../contracts/test/Gouvernance.t.sol) (14 tests) ;
- [GouvernanceSafe.t.sol](../../contracts/test/GouvernanceSafe.t.sol) (6 tests : vraie Safe
  2 sur 3 sur une copie d'Arbitrum Sepolia, déploiement réel répété sur une copie d'Arbitrum
  One) ;
- 2 tests ajoutés ou renforcés dans [MiseAJour.t.sol](../../contracts/test/MiseAJour.t.sol) ;
- suite Foundry complète : **127 tests**.

**Démonstration sur Arbitrum Sepolia** (délai de 5 minutes, trois keystores de test comme
signataires) :
- Safe `0x9c56…B00a` et timelock `0xedA9…0465` (vérifié) créés ; rôles du registre et
  propriété du paymaster transférés ; l'adresse de testnet a renoncé à tout (contrôlé par
  `cast`).
- Mise à jour vers `0x90Da…10Ec` (le correctif du gel, code vérifié) :
  - programmée par la Safe avec deux signatures, visible par `CallScheduled` ;
  - exécution anticipée refusée (`eth_call`) ;
  - exécutée après le délai par une adresse sans rôle ;
  - `METTEUR_A_JOUR` est désormais auto-administré, et les données sont conservées.
- **Scénario de bout en bout rejoué** sur le registre gouverné : 16 étapes, **79 contrôles** (74 auparavant), jeton n° 12. Les 5 contrôles ajoutés : gouvernance consignée ; l'adresse de l'éditeur n'a aucun rôle ; timelock et Safe en place ; l'éditeur seul ne peut pas autoriser un revendeur ; une seule signature de la Safe ne suffit pas. Autorisation et révocation du revendeur par la Safe (2 signatures), sans délai.

**Coût** (projection sur Arbitrum One) :
- mise en place : Safe 0,011 $, timelock 0,060 $, rôles et paymaster ≈ 0,01 $ ;
- mise à jour : implémentation 0,094 $, programmation 0,005 $, exécution 0,002 $.
- revendeurs par la Safe : autorisation 0,008 $ (contre 0,003 $ en direct), révocation 0,004 $.

**Divers**
- [mesurer_couts.py](../../contracts/script/mesurer_couts.py) décode l'appel interne des
  transactions Safe, et libelle par leur sélecteur les appels dont Foundry n'a pas consigné
  le nom.
- Avec plusieurs keystores, `forge script` demande `--account` et `--password-file` répétés,
  un par compte, avec des chemins entre guillemets (le dossier utilisateur contient une
  espace).

**Décisions**
- [0005](../decisions/0005-contrat-du-registre.md) complétée (section « Gouvernance ») et
  **soumise à acceptation**. Statut : « Proposé — soumis à acceptation » ; l'acceptation (avec l'amendement de la pile technologique et de l'article 9, préparé dans la section Conséquences) attend la confirmation de l'utilisateur.
- Renvoi ajouté dans [0007](../decisions/0007-portefeuille-safe-pimlico.md) (propriété du
  paymaster).

**Sujets apparus et reportés**
- **Indexeur** (0008) : alertes sur `CallScheduled`, `Cancelled`, `RoleGranted`,
  `RoleRevoked` et sur les changements de signataires de la Safe.
- Procédure opérationnelle de signature : portefeuilles matériels, Safe{Wallet} ou outil
  équivalent sur Arbitrum One, annonce publique d'une mise à jour.
- Au jalon 2 → 3 : passage à 3 sur 5, séparation des Safes de gouvernance et
  d'exploitation, annulateur indépendant.
- Contrôle automatique de la disposition du stockage avant une mise à jour
  (`openzeppelin-foundry-upgrades` ou équivalent).
- Modèle C4 : Safe de l'éditeur, timelock (avec gardiens, service de récupération, relais).
- Restent des sessions précédentes :
  - déclaration de vol pendant le délai de garde ;
  - bundler public, service de sponsoring, coffre de production, indexeur ;
  - cession de l'attestation, KEM post-quantique ;
  - preuve ERC-6492 par `eth_call`, vraie passkey ;
  - rotation du pepper, second fournisseur d'épinglage, `vct` définitif, licence du code ;
  - jetons n° 2 et 8 bloqués.

**Jalon 1 → 2** : conditions techniques remplies, gouvernance démontrée. Restent l'**acceptation de 0005** (décision de l'utilisateur) et les **formalités légales** (ARTCI).

## Prompt de passation

```text
Sujet : formalités légales du pilote en Côte d'Ivoire (jalon 1 → 2, art. 7 règle 7) —
préparer le dossier ARTCI : formalités préalables du traitement, analyse d'impact, transfert
hors CEDEAO éventuel, en traitant explicitement la blockchain publique et IPFS.

Contexte : toutes les briques de la phase 1 sont démontrées sur Arbitrum Sepolia ; le
registre y est gouverné par un timelock piloté par une Safe 2 sur 3 de l'éditeur (0005,
section Gouvernance) ; le scénario de bout en bout passe sur ce registre gouverné.
Restent pour le jalon 1 → 2 : l'acceptation de 0005 (soumise à l'utilisateur, hors sujet de cette session) et les formalités légales. Voir
docs/sessions/2026-11-20-gouvernance-registre.md.

À lire d'abord :
- CLAUDE.md et constitutions/ (art. 7 règles 1, 2 et 7 ; roadmap : jalon 1 → 2) ;
- docs/recherche/cadrelegal-ci.md (§ 2 données personnelles, § 5 crypto-actifs, § 7 actions) ;
- docs/decisions/0001, 0006, 0009, 0010, 0013, 0014, 0015 (données traitées, où, par qui) ;
- architechtures/workspace.dsl.

Contraintes :
- aucune donnée personnelle réelle avant les formalités (art. 7 règle 7) ;
- rien de personnel ni d'IMEI sur la blockchain ou IPFS, ni en clair ni réversible sans clé
  (art. 7 règle 1) ; l'éditeur ne détient aucune clé de déchiffrement (règle 2) ;
- la note juridique n'est pas un avis d'avocat : tout point incertain est signalé comme tel,
  avec sa source, et renvoyé au juriste ivoirien ;
- constitution courte : le détail va dans docs/recherche/ et docs/decisions/.

Objectif et livrables :
- inventaire des traitements de données personnelles (finalités, catégories, personnes,
  destinataires, durées, lieux d'hébergement, responsables et sous-traitants) ;
- qualification de la blockchain publique et d'IPFS (données chiffrées, HMAC à clé secrète,
  adresses de comptes) au regard de la loi n° 2013-450 ;
- trame du dossier ARTCI (déclaration ou autorisation, analyse d'impact, transfert) et liste
  des pièces, questions à poser au juriste ;
- choix proposé de la base légale et de l'hébergement (questions ouvertes de l'index des
  décisions) dans un dossier de décision ;
- mise à jour de cadrelegal-ci.md § 7.

Points à trancher pendant la session :
- base légale (exécution du service ou consentement) ;
- hébergement des services centralisés (CEDEAO ou hors CEDEAO avec autorisation) ;
- durées de conservation (attestations, journaux d'audit, jetons d'API) ;
- correspondant à la protection des données.

Hors sujet : code des contrats et des services, gouvernance du registre (faite, 0005),
déploiement sur Arbitrum One, achat d'ETH par l'éditeur au-delà de son impact sur le
dossier, applications.

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
