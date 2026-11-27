# Journal des sessions

Application de l'article 11 de la [constitution](../../constitutions/mission.md) : une
conversation, un sujet, une passation.

Chaque conversation laisse ici un fichier `AAAA-MM-JJ-sujet.md` contenant son bilan et le
**prompt de passation** à coller pour ouvrir la conversation suivante.

## Sessions

| Date | Sujet | Fichier |
|---|---|---|
| 2026-11-06 → 2026-11-18 | Cadrage : constitution, architecture C4, décisions fondatrices, cadre légal | [2026-11-18-cadrage.md](2026-11-18-cadrage.md) |
| 2026-11-18 | Contrat du registre des jetons (phase 1) | [2026-11-18-contrat-registre.md](2026-11-18-contrat-registre.md) |
| 2026-11-18 | Déploiement du registre sur Arbitrum Sepolia et coût réel (phase 1) | [2026-11-18-deploiement-sepolia.md](2026-11-18-deploiement-sepolia.md) |
| 2026-11-18 → 2026-11-19 | Compte ERC-4337 protégé par passkey et paymaster sur Arbitrum Sepolia (phase 1) | [2026-11-18-compte-passkey-paymaster.md](2026-11-18-compte-passkey-paymaster.md) |
| 2026-11-19 | Preuve de possession (CU1) par le compte Safe protégé par passkey (phase 1) | [2026-11-19-preuve-de-possession.md](2026-11-19-preuve-de-possession.md) |
| 2026-11-20 | Consultation de statut par IMEI, pepper dans un coffre PKCS#11 (phase 1) | [2026-11-20-consultation-imei.md](2026-11-20-consultation-imei.md) |
| 2026-11-20 | Émission authentifiée et scénario de bout en bout du jalon 1 → 2 (phase 1) | [2026-11-20-scenario-bout-en-bout.md](2026-11-20-scenario-bout-en-bout.md) |
| 2026-11-20 | Attestation d'achat : SD-JWT chiffré sur IPFS, divulgation liée à la preuve de possession (phase 1) | [2026-11-20-attestation.md](2026-11-20-attestation.md) |
| 2026-11-20 | Récupération par gardiens du compte Safe et de la clé de chiffrement (phase 1) | [2026-11-20-recuperation-gardiens.md](2026-11-20-recuperation-gardiens.md) |
| 2026-11-20 → 2026-11-23 | Gouvernance du registre : timelock et Safe 2 sur 3 de l'éditeur, gel irréversible (0005, jalon 1 → 2) | [2026-11-20-gouvernance-registre.md](2026-11-20-gouvernance-registre.md) |
| 2026-11-23 | Formalités légales du pilote : inventaire des traitements, qualification de la blockchain et d'IPFS, dossier ARTCI, décision 0016 (jalon 1 → 2) | [2026-11-23-formalites-artci.md](2026-11-23-formalites-artci.md) |
| 2026-11-24 | Chiffrement post-quantique des attestations : KEM hybride MLKEM768-X25519 (HPKE-9-KE), sauvegarde des gardiens comprise, décision 0017 (jalon 1 → 2) | [2026-11-24-chiffrement-post-quantique.md](2026-11-24-chiffrement-post-quantique.md) |
| 2026-11-24 | Acceptation de la décision 0005 : contrôle du stockage avant mise à jour, audit externe avant Arbitrum One, amendement de la constitution (jalon 1 → 2) | [2026-11-24-acceptation-registre.md](2026-11-24-acceptation-registre.md) |
| 2026-11-24 | Préparation de l'audit externe du registre : licence Apache-2.0 (0018), version candidate `registre-audit-rc1`, couverture 100 %, Slither et Wake, dossier pour l'auditeur et cahier des charges (0019) | [2026-11-24-preparation-audit.md](2026-11-24-preparation-audit.md) |
| 2026-11-25 | Signataires et procédure de signature de la Safe de l'éditeur : décision 0020, outil autonome `operation_safe.py`, procédure du signataire, annonces, répétition sur Arbitrum Sepolia (condition 3 de 0005) | [2026-11-25-signature-safe.md](2026-11-25-signature-safe.md) |
| 2026-11-25 | Clé de sponsoring du paymaster en coffre : décision 0021, service de sponsoring (quotas, plafonds), AWS KMS en production et SoftHSM2 en phase 1, rotation vers un nouveau paymaster sur Arbitrum Sepolia (condition 4 de 0005) | [2026-11-25-cle-de-sponsoring.md](2026-11-25-cle-de-sponsoring.md) |
| 2026-11-25 | Surveillance et alertes de l'éditeur : décision 0022, veilleur sans base ni clé (timelock et annonces, signataires, dépense du paymaster rapprochée du journal par `userOpHash`, dépôt), courriel et bilan quotidien, `alimenter-paymaster`, exercice sur Arbitrum Sepolia | [2026-11-25-veilleur-alertes.md](2026-11-25-veilleur-alertes.md) |
| 2026-11-27 | Modèle C4 de la phase 1 et carte du MVP : décision 0023, conteneurs construits et à construire, passerelle de l'éditeur, gardien de récupération, applications Flutter et Next.js, ordre de construction | [2026-11-27-modele-c4-mvp.md](2026-11-27-modele-c4-mvp.md) |
| 2026-11-27 | Passerelle de l'éditeur (brique 1 du MVP) : décision 0024, dépôts signés ES256, bundler JSON-RPC standard, relais de la récupération, adresse de relais en coffre alimentée par la Safe ; scénario de bout en bout par la passerelle (103 contrôles) | [2026-11-27-passerelle.md](2026-11-27-passerelle.md) |

## Modèle

````markdown
# AAAA-MM-JJ — Sujet

## Bilan
- Ce qui a été fait (avec commits).
- Décisions prises (dossiers créés ou modifiés).
- Sujets apparus et reportés.

## Prompt de passation

```text
Sujet : <un seul sujet>

Contexte : <où en est le projet, derniers commits>

À lire d'abord : <fichiers>

Contraintes : <articles de la constitution et décisions qui s'appliquent>

Objectif et livrables : <ce qui doit exister à la fin>

Points à trancher pendant la session : <questions>

Hors sujet : <ce qu'on ne traite pas>

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
````
