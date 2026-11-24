# 2026-11-24 — Acceptation de la décision 0005 : contrat du registre et gouvernance (jalon 1 → 2)

## Bilan

**Fait** (commits du 2026-11-24 : `phase 1 : contrôle de la disposition du stockage`,
`constitution: décision 0005 acceptée`, `session : acceptation du registre`)

**Points ouverts de 0005, vérifiés avant l'acceptation**
- Conception, statut, destruction, revendeurs : **129 tests** Foundry passent, y compris sur
  des copies d'Arbitrum Sepolia et d'Arbitrum One (nœuds publics).
- Gouvernance en place sur Arbitrum Sepolia : `test_RegistreDeSepoliaGouverne` confirme la
  configuration consignée.
- Déploiement réel répété sur une copie d'Arbitrum One : test vert.
- Coût mesuré : registre, gouvernance, surcoût ERC-4337 (0007).
- 0017 n'a aucun effet sur le contrat : la clé inscrite est celle de **signature** du
  revendeur.
- **Écart trouvé** : l'étape 1 de la procédure de mise à jour (« disposition du stockage
  contrôlée ») n'était outillée nulle part. Tout le stockage est en ERC-7201, donc
  `forge inspect storageLayout` est vide. Et depuis le transfert de gouvernance, aucun test
  ne mettait plus à jour le proxy réellement déployé.

**Réalisé** : [CompatibiliteMiseAJour.t.sol](../../contracts/test/CompatibiliteMiseAJour.t.sol)
- `test_DispositionDuStockageFigee` : emplacements bruts figés (RegistreStorage, ERC721,
  AccessControl, Initializable d'OpenZeppelin).
- `test_MiseAJourDuRegistreDeploye` : sur une copie de la chaîne, mise à jour du registre
  déployé par son vrai timelock (la Safe programme, un tiers exécute). Tout l'état lisible
  est comparé avant et après : jetons, rôles, gel toujours irréversible. Variables
  `DEPLOIEMENT_RPC_URL` et `IMPLEMENTATION_CANDIDATE`.
- **Test de mutation** : `jetonParHmac` et `clesRevendeurs` inversés, les deux tests échouent.
  Source restaurée.
- Procédure (0005, étape 1) et [README des contrats](../../contracts/README.md) mis à jour.

**Choix de l'utilisateur** (toutes les recommandations retenues)
- Paramètres de gouvernance **définitifs pour le pilote** : 7 jours, Safe 2 sur 3, gel en
  phase 4. Les réexamens du jalon 2 → 3 passeront par un nouveau dossier.
- **Audit externe avant le premier déploiement sur Arbitrum One**, en plus de celui du jalon
  2 → 3 :
  - périmètre : registre, paymaster et configuration de gouvernance (`Gouvernance.sol`,
    `DeployerGouverne`, `MiseAJourGouvernee`) ;
  - hors périmètre : contrats tiers audités (sauf leur intégration) et bibliothèques
    d'attestation (relèvent de 0017) ;
  - critère : celui de la roadmap, aucun point critique ouvert ; rapport publié.
- **0005 accepté.**

**Décisions**
- [0005](../decisions/0005-contrat-du-registre.md) : **Accepté**, avec une section
  « Acceptation (2026-11-24) ». Elle contient les vérifications, les paramètres, le
  périmètre de l'audit et les **conditions du premier déploiement sur Arbitrum One** :
  formalités ; audit ; signataires et procédure de signature ; clé de sponsoring en coffre ;
  licence.
- **Constitution amendée** dans le même commit (art. 10) :
  - [pile technologique](../../constitutions/piletechnologique.md) : lignes « Contrat du
    registre » et « Gouvernance du registre » (timelock d'au moins 7 jours, multisignature
    Safe d'au moins deux signatures, gel au plus tard en phase 4) ;
  - [article 9](../../constitutions/mission.md) : 0005 parmi les décisions fondatrices.
- Verrous Arbitrum One des scripts : messages mis à jour, refus maintenu.
- [Index des décisions](../decisions/README.md) :
  - 0005 « Accepté » ;
  - question ouverte « Licence du code » ;
  - nouvelle section **État du jalon 1 → 2**.

**Choix faits sans question, à corriger si besoin**
- La licence et la clé de sponsoring en coffre sont des conditions du déploiement sur One.
  Elles découlent de 0007 et de la mission 6.
- Le suivi du jalon se fait dans l'index des décisions, faute d'autre fichier de suivi.

**Jalon 1 → 2**
- Rempli : scénario, coût, 0005.
- Reste : formalités légales (0016 chez le juriste, puis ARTCI).
- Avant les données réelles : condition de 0017.

**Sujets apparus et reportés**
- **Licence du code** : à choisir avant de figer la version candidate à l'audit. Changer
  l'en-tête SPDX change les métadonnées, donc le code octet.
- **Préparation de l'audit** : version candidate figée, cahier des charges, documentation
  pour l'auditeur, consultation de cabinets.
- Audit des bibliothèques d'attestation : à décider avec 0017 (un autre spécialiste,
  probablement).
- `forge fmt --check` signale des écarts antérieurs dans `script/`. Ils n'ont pas été
  corrigés, pour ne pas mêler du reformatage à cette session.
- Restent des sessions précédentes :
  - procédure de signature de la Safe ;
  - alertes de l'indexeur ;
  - données réelles sur le testnet ;
  - fournisseur cloud et coffre de production ;
  - vérification du service de récupération ;
  - sous-traitants des applications ;
  - un compte par téléphone ;
  - destruction et rotation du pepper ;
  - déclaration de vol pendant le délai de garde ;
  - bundler public, service de sponsoring ;
  - cession de l'attestation ;
  - ERC-6492 par `eth_call` et vraie passkey ;
  - second fournisseur d'épinglage, `vct` définitif ;
  - modèle C4 ;
  - sujets propres à 0017 (WebCrypto des plateformes, clé publique de 1 216 octets,
    signatures post-quantiques).

## Prompt de passation

```text
Sujet : préparation de l'audit externe du registre (décision 0005, condition du premier
déploiement sur Arbitrum One) — figer la version candidate, choisir la licence du code,
rédiger le cahier des charges et le dossier pour l'auditeur.

Contexte : la décision 0005 est acceptée depuis le 2026-11-24, avec l'amendement de la
constitution (pile technologique, art. 9). Elle exige un audit externe avant le premier
déploiement sur Arbitrum One. Périmètre : registre, paymaster et configuration de
gouvernance (Gouvernance.sol, DeployerGouverne, MiseAJourGouvernee). Critère : aucun point
critique ouvert, rapport publié. Le contrôle de la disposition du stockage est outillé
(CompatibiliteMiseAJour.t.sol). Suite Foundry : 129 tests. Le jalon 1 → 2 n'attend plus que
les formalités légales (0016, juriste puis ARTCI). Voir
docs/sessions/2026-11-24-acceptation-registre.md.

À lire d'abord :
- CLAUDE.md et constitutions/ (pile technologique, règles de choix ; roadmap : jalon 2 → 3) ;
- docs/decisions/0005-contrat-du-registre.md, sections « Gouvernance » et « Acceptation » ;
- docs/decisions/0007-portefeuille-safe-pimlico.md (paymaster) ;
- contracts/README.md, src/, script/utils/Gouvernance.sol, test/.

Contraintes :
- la licence est une question ouverte de l'index : la trancher dans un dossier de décision
  (mission 6 : le code doit survivre à l'éditeur ; compatibilité avec OpenZeppelin MIT,
  Safe LGPL-3.0 et module Candide) ;
- règle de choix n° 2 (contrats audités) ; art. 7 règle 3 (validité sans l'éditeur) ;
- données fictives seulement (art. 7 règle 7) ;
- aucune démarche externe (contact de cabinets) sans accord de l'utilisateur.

Objectif et livrables :
- dossier de décision sur la licence, puis en-têtes SPDX mis à jour ;
- version candidate figée (étiquette git), tests et couverture mesurée ;
- dossier pour l'auditeur : architecture, invariants, modèle de menace, rôles et
  gouvernance, hypothèses sur les contrats tiers, hors périmètre ;
- cahier des charges : périmètre, livrables, critère, nouvel audit des correctifs, critères
  de choix d'un cabinet ;
- index des décisions à jour.

Points à trancher pendant la session :
- licence (MIT, Apache-2.0, LGPL-3.0, GPL-3.0, AGPL-3.0…) ;
- outils d'analyse statique à passer avant l'audit (Slither, Aderyn…) et traitement de
  leurs résultats ;
- calendrier : audit avant ou après les formalités ARTCI.

Hors sujet : chiffrement des attestations (0017), formalités ARTCI, applications, indexeur.

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
