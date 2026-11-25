# 2026-11-25 — Signataires et procédure de signature de la Safe de l'éditeur (condition 3 de 0005)

## Bilan

**Fait** (commits du 2026-11-25) :
- `décision 0020 : signature de la Safe de l'éditeur, outil autonome, répétition sur Sepolia` ;
- `session : signature de la Safe, bilan et passation`.

**Constats au départ**
- **Les scripts audités ne signent pas avec un portefeuille matériel.** `vm.sign`, dans
  `ScriptEditeur`, signe un condensat brut, ce que Ledger refuse. `vm.signTypedData`
  n'existe pas dans Foundry 1.5.1. Seul `cast wallet sign --ledger` ou `--trezor` signe en
  EIP-712 ou en message.
- **Sourcify ne connaît plus** les implémentations `0x90Da…10Ec` et `0xeF87…0D28` ni le
  paymaster de Sepolia, que le dépôt disait vérifiés. Le timelock et le proxy y sont
  encore.
- `forge verify-contract --verifier sourcify` interroge Etherscan dans Foundry 1.5.1, et
  échoue sans clé.

**Choix de l'utilisateur** (toutes les recommandations, une seule série de questions)

| Point | Choix |
|---|---|
| Outil de signature | **Deux voies** : Safe{Wallet} au quotidien ; contrôle indépendant obligatoire par l'outil du projet ; voie autonome de secours, sans aucun service de Safe. Scripts audités inchangés, donc pas de `rc2` |
| Annonce | dépôt public (`docs/annonces/`) et site, **sous 24 h** ; revendeurs prévenus directement ; une opération non annoncée est annulée |
| Signataires | S1 et S2 internes sur deux sites, S3 extérieur à l'équipe opérationnelle ; **pas de noms dans le dépôt**, registre hors dépôt ; deux fabricants (Ledger, Trezor) |
| Urgence | deux signatures en **24 h** ; jeton d'API coupé dans l'heure ; exercice chaque trimestre |

**Outils** (hors périmètre audité)
- [contracts/script/operation_safe.py](../../contracts/script/operation_safe.py), en
  Python 3 (bibliothèque standard) avec `cast`. Ses commandes :
  - `preparer` : autoriser ou révoquer un revendeur, programmer une mise à jour, annuler,
    retirer des fonds, remplacer un signataire ;
  - `verifier` : condensats recalculés sans Safe et comparés à `getTransactionHash` ;
    décodage de l'appel, y compris imbriqué dans `schedule` ; cible attendue ; nonce ;
    refus du `DELEGATECALL` et des remboursements ;
  - pour une mise à jour, `verifier` contrôle aussi :
    - `proxiableUUID` ;
    - **`METTEUR_A_JOUR` auto-administré** dans l'implémentation visée ;
    - retour à une implémentation antérieure ;
    - Sourcify, et Arbiscan si une clé est fournie ;
  - `signer`, en mode EIP-712 ou message ;
  - `executer`, qui assemble et relaie ;
  - `examiner` : lecture publique d'une opération du timelock ;
  - `executer-timelock` ;
  - `autotest`.
- [contracts/script/publier_sourcify.py](../../contracts/script/publier_sourcify.py) :
  publication du code par l'API v2 de Sourcify, sans clé.

**Répétition sur Arbitrum Sepolia** (keystores de test, aucun service de Safe ; détail dans
[0020 § 10](../decisions/0020-signature-safe-editeur.md#10-répétition-sur-arbitrum-sepolia-2026-11-25))
- Implémentation candidate `0x49FD…15a9`, le code de `registre-audit-rc1` :
  - déployée et publiée sur Sourcify (`exact_match`) ;
  - `CompatibiliteMiseAJour` passé ;
  - programmée par la Safe avec des signatures EIP-712 et message ;
  - **exécutée** après le délai par le relais sans rôle.
- **Exercice d'urgence** :
  - mise à jour suspecte programmée, un retour à `0xeF87…0D28` ;
  - `examiner` la **refuse**, car le gel deviendrait réversible ;
  - **annulée** 3 minutes avant l'échéance.
- Revendeur fictif autorisé puis révoqué. Retrait de 0,0001 ETH du paymaster.
- **Remplacement de S3** par un keystore S4 : l'ancien S3 est refusé par l'outil, puis S3
  est rétabli avec la signature de S4.
- 8 transactions Safe (nonces 5 à 12) et une exécution du timelock. État final : la Safe a
  ses trois signataires d'origine.
- Fichiers falsifiés après signature, refusés à la vérification comme à l'exécution :
  données changées, `DELEGATECALL`, condensats effacés.
- `autotest` passe. La suite Foundry passe : **136 tests**, copie d'Arbitrum One comprise.

**Documents**
- Décision [0020](../decisions/0020-signature-safe-editeur.md) : **Accepté**.
- [Procédure du signataire](../exploitation/procedure-signature-safe.md), pour un
  non-développeur :
  - dix règles, charte du signataire ;
  - mise en place ;
  - les deux voies pas à pas ;
  - une fiche par opération, des fiches réflexes ;
  - l'exercice trimestriel.
- [docs/annonces/](../annonces/README.md) : modèle d'avis, et avis de la répétition sur
  Sepolia.
- Mis à jour :
  - `deployments/421614.json` : implémentation `0x49FD…15a9`, précédente `0x90Da…10Ec` ;
  - README des déploiements : état Sourcify ;
  - README des contrats : signature matérielle, outil, publication Sourcify ;
  - dossier pour l'auditeur, § 8 : outils hors périmètre ;
  - index des décisions : 0020 et **tableau des cinq conditions** du premier déploiement.

**Choix faits sans question, à corriger si besoin**
- Mode EIP-712 par défaut, mode message en repli. Python plutôt que du shell, pour le
  décodage et les fichiers JSON.
- Annulation : l'outil montre les refus de l'opération visée « pour information » ; ils ne
  bloquent pas l'annulation.
- Fichiers d'opération exécutés commités dans `deployments/operations-<chainId>/` à
  l'avenir ; ceux de la répétition dans `repetition-signature-421614/`.
- Gel, changement de délai et changement de gestionnaire sont **décodés et signalés**, mais
  pas préparés par l'outil : ce sera à faire avec leur dossier.
- Le registre de Sepolia passe à `0x49FD…15a9`, le code de `rc1`. Cela met en place l'en-tête
  Apache-2.0 annoncé à la session précédente.
- Quatrième keystore de test `phonetok-signataire-4`, hors dépôt (`~/.foundry`).

**Aucune démarche externe** : aucun signataire désigné, aucun matériel acheté, rien poussé.

**Sujets apparus et reportés**
- **Condition 3, fin** (sur accord de l'utilisateur) :
  - désignation de S1, S2 et S3, charte, registre hors dépôt ;
  - achat de deux Ledger et d'un Trezor, ou l'inverse ;
  - **première cérémonie** sur Sepolia : Safe{Wallet} et outil, EIP-712 et message ; les
    adresses matérielles remplacent les keystores par `swapOwner`.

  Elle confirmera aussi la signature EIP-712 d'un Trezor par `cast`, non vérifiée.
- **Republier sur Sourcify** `0x90Da…10Ec`, `0xeF87…0D28` et le paymaster `0xFFE0…6085`,
  avec les sources de leurs commits. Relever aussi l'état d'Arbiscan pour `0x49FD…15a9`,
  dont Cloudflare bloque la lecture automatique.
- **Adresse de trésorerie** de l'éditeur (destination des retraits) et **adresse de relais**
  de production : à créer, avec les signataires.
- Préparation, dans l'outil, des opérations de gel, de délai et de changement de
  gestionnaire : avec leur dossier.
- Alertes de l'indexeur sur `CallScheduled`, `Cancelled` et les changements de signataires
  (0005) : la règle « non annoncée sous 24 h, donc suspecte » gagnerait à être automatisée.
- Restent des sessions précédentes :
  - clé de sponsoring en coffre (condition 4) ;
  - pousser `registre-audit-rc1` et les commits, sur accord ;
  - consultation des cabinets ;
  - confirmation des droits sur le code par le juriste ;
  - intégration continue ;
  - `forge fmt` des scripts ;
  - et les autres sujets de
    [2026-11-24-preparation-audit.md](2026-11-24-preparation-audit.md).

## Prompt de passation

```text
Sujet : clé de sponsoring du paymaster dans un coffre non exportable (condition 4 du
premier déploiement sur Arbitrum One, décisions 0005 et 0007) — choix du coffre (KMS cloud
ou HSM), signature secp256k1 du sponsoring par le coffre, service de sponsoring minimal
avec ses quotas, rotation par un nouveau paymaster, répétition sur Arbitrum Sepolia.

Contexte : 0005 accepté. Conditions du premier déploiement sur Arbitrum One :
1. formalités : 0016 chez le juriste, puis ARTCI ;
2. audit externe : préparé (0019), version candidate registre-audit-rc1 ; consultation sur
   accord de l'utilisateur, audit après l'avis du juriste ;
3. signataires et procédure : procédure écrite et répétée (0020,
   docs/exploitation/procedure-signature-safe.md) ; restent la désignation, l'achat des
   portefeuilles et la première cérémonie, sur accord de l'utilisateur ;
4. clé de sponsoring en coffre : à faire ;
5. licence : remplie (0018).
Le paymaster (PaymasterRegistre, PaymasterSigner d'OpenZeppelin) a une clé de sponsoring
immuable ; sur Sepolia c'est le keystore phonetok-sepolia, qui relaie aussi. La rotation
passe par un nouveau paymaster, puis le retrait du dépôt de l'ancien par la Safe
(operation_safe.py retirer-fonds). Le pepper est déjà dans un coffre PKCS#11 (0013,
SoftHSM2 en phase 1). Suite Foundry : 136 tests. Registre de Sepolia :
implémentation 0x49FD…15a9 (code de rc1) depuis le 2026-11-25.
Voir docs/sessions/2026-11-25-signature-safe.md.

À lire d'abord :
- CLAUDE.md et constitutions/ ;
- docs/decisions/0007-portefeuille-safe-pimlico.md (paymaster, service de sponsoring) ;
- docs/decisions/0005-contrat-du-registre.md (« Gouvernance » : clé de sponsoring immuable,
  dépôt limité, rotation ; « Acceptation » : conditions) ;
- docs/decisions/0013-service-de-consultation.md (coffre PKCS#11) ;
- contracts/src/PaymasterRegistre.sol, contracts/script/DeployerPaymaster.s.sol,
  scenario/ (sponsoring actuel), docs/audit/registre/dossier-auditeur.md (§ 6, P1 à P5).

Contraintes :
- art. 7 règles 3, 4 et 6 ; pile technologique, règles de choix (standards ouverts,
  remplaçable) ;
- clé non exportable, distincte des signataires de la Safe et de l'adresse de déploiement
  (0005) ;
- ne pas modifier le périmètre audité sans nouvelle version candidate (0019) : le
  paymaster en fait partie ;
- données fictives seulement (art. 7 règle 7) ;
- aucune démarche externe (compte cloud, achat de HSM) sans accord de l'utilisateur ; ne
  rien pousser sans accord.

Objectif et livrables :
- dossier de décision : coffre retenu et sa compatibilité secp256k1 (KMS cloud, HSM
  PKCS#11), hébergement, quotas et règles du service de sponsoring, montant du dépôt,
  surveillance, rotation et compromission de la clé ;
- signature du sponsoring par le coffre démontrée (SoftHSM2 ou équivalent en phase 1),
  signature acceptée par PaymasterRegistre ;
- répétition sur Arbitrum Sepolia : nouveau paymaster dont la clé est dans le coffre,
  opération sponsorisée, retrait du dépôt de l'ancien par la Safe ;
- index des décisions et tableau des conditions à jour.

Points à trancher pendant la session :
- KMS cloud ou HSM, et dépendance au fournisseur ;
- quotas par compte et par revendeur, et réponse à un abus ;
- montant du dépôt et seuil de réapprovisionnement ;
- sort de l'ancien paymaster de Sepolia.

Hors sujet : signataires de la Safe (condition 3), audit et cabinets, formalités ARTCI,
chiffrement des attestations (0017), applications, indexeur.

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
