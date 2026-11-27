# Dossiers de décision (ADR)

Chaque décision d'architecture ou de produit fait l'objet d'un dossier : contexte, options,
décision, conséquences et sources. C'est ici que vivent le détail, les données datées et
les choix encore révisables. La [constitution](../../constitutions/mission.md) ne retient
que ce qui est accepté et durable.

## Statuts

| Statut | Signification |
|---|---|
| **Proposé** | Retenu pour avancer, révisable sans formalité. N'engage pas la constitution. |
| **Accepté** | Tranché. S'il touche un principe ou une règle, la constitution est amendée dans le même commit. |
| **Remplacé** | Rendu caduc par un dossier plus récent, indiqué dans l'en-tête. |
| **Abandonné** | Écarté sans remplacement. |

Un dossier accepté ne se modifie plus sur le fond : on le remplace par un nouveau dossier.

## Index

| N° | Décision | Statut |
|---|---|---|
| [0001](0001-index-imei-hmac.md) | Recherche de statut par IMEI : index HMAC à clé secrète | Accepté |
| [0002](0002-detention-des-cles.md) | Détention des clés de chiffrement des attestations | Proposé |
| [0003](0003-blockchain-arbitrum-one.md) | Blockchain : Arbitrum One, jetons ERC-721 | Accepté |
| [0004](0004-frais-sponsorises.md) | Frais de transaction sponsorisés par l'éditeur | Accepté |
| [0005](0005-contrat-du-registre.md) | Contrat du registre et évolutivité : proxy UUPS, timelock de 7 jours piloté par une Safe 2 sur 3 de l'éditeur, gel irréversible en phase 4 ; audit externe avant Arbitrum One | Accepté |
| [0006](0006-attestation.md) | Attestation : SD-JWT signé par le revendeur, chiffrement AES-256-GCM + HPKE, IPFS, divulgation liée à la preuve de possession | Accepté |
| [0007](0007-portefeuille-safe-pimlico.md) | Portefeuille : compte Safe protégé par passkey, paymaster propre, tout bundler ERC-4337 | Accepté |
| [0008](0008-services-et-applications.md) | Services et applications : TypeScript (passerelle et services), Flutter (propriétaire), Next.js (revendeur) ; base d'index retirée du MVP (révision 0023) | Proposé |
| [0009](0009-rattachement-fne.md) | Le jeton se rattache à la FNE, il ne remplace pas la facture | Accepté |
| [0010](0010-regles-du-pilote.md) | Règles du pilote : liste blanche des revendeurs, déclaration de vol | Proposé |
| [0011](0011-une-conversation-un-sujet.md) | Méthode de travail : une conversation, un sujet, une passation | Accepté |
| [0012](0012-preuve-de-possession.md) | Preuve de possession : défi EIP-712 signé par le compte, vérifié par ERC-1271 | Accepté |
| [0013](0013-service-de-consultation.md) | Service de consultation par IMEI : coffre PKCS#11, réponse minimale | Accepté |
| [0014](0014-emission-authentifiee-et-scenario.md) | Émission authentifiée par jeton d'API, scénario de bout en bout du jalon 1 → 2 | Accepté |
| [0015](0015-recuperation-par-gardiens.md) | Récupération par gardiens : module Candide audité, gardiens 2 sur 3, délai de garde, graine de la clé de chiffrement partagée entre les gardiens | Accepté |
| [0016](0016-donnees-personnelles-du-pilote.md) | Données personnelles du pilote : exécution du service avec acceptation expresse, cloud hors CEDEAO autorisé par l'ARTCI, journaux 3 ans, correspondant externe | Proposé — à valider par le juriste |
| [0017](0017-chiffrement-post-quantique.md) | Chiffrement post-quantique des attestations : KEM hybride MLKEM768-X25519, enveloppe JOSE HPKE-9-KE, sauvegarde des gardiens comprise | Proposé — acceptation subordonnée à l'audit de la bibliothèque ML-KEM ou au WebCrypto natif |
| [0018](0018-licence-du-code.md) | Licence : tout le code sous Apache-2.0, documentation sous CC BY 4.0 | Accepté |
| [0019](0019-preparation-audit-registre.md) | Préparation de l'audit externe du registre : version candidate `registre-audit-rc1`, Slither et Wake avec tri de chaque résultat, audit après l'avis du juriste sans attendre l'ARTCI | Accepté |
| [0020](0020-signature-safe-editeur.md) | Signature de la Safe de l'éditeur : S1 et S2 internes sur deux sites, S3 extérieur, sans noms dans le dépôt ; portefeuilles Ledger et Trezor ; Safe{Wallet} au quotidien, outil autonome (`cast`) pour le contrôle indépendant et en secours ; annonce sous 24 h ; urgence en 24 h | Accepté |
| [0021](0021-cle-de-sponsoring-en-coffre.md) | Clé de sponsoring du paymaster en coffre : AWS KMS (`ECC_SECG_P256K1`) en production, SoftHSM2 (PKCS#11) en phase 1 ; service de sponsoring avec plafonds et quotas gradués ; dépôt de quatre semaines ; rotation par un nouveau paymaster, répétée sur Arbitrum Sepolia | Accepté |
| [0022](0022-veilleur-et-alertes.md) | Surveillance et alertes de l'éditeur : veilleur minimal sans base ni clé (timelock et annonces, signataires, dépense du paymaster rapprochée du journal, dépôt), courriel et bilan quotidien, annonce contrôlée ; réapprovisionnement `alimenter-paymaster` | Accepté |
| [0023](0023-modele-c4-et-mvp.md) | Modèle C4 de la phase 1 et conteneurs du MVP : passerelle de l'éditeur (dépôt IPFS, relais et bundler), gardien de récupération à part, relais de l'éditeur pour bundler, applications Flutter et Next.js, ordre de construction | Accepté |
| [0024](0024-passerelle-de-l-editeur.md) | Passerelle de l'éditeur : dépôts signés ES256 par un revendeur inscrit, bundler JSON-RPC standard (notre paymaster ou aucun, simulation, `preVerificationGas` couvrant la composante L1), relais d'une liste fermée de transactions de récupération ; adresse de relais en coffre, sans rôle, alimentée par la Safe (`alimenter-relais`) et surveillée par le veilleur | Accepté |

## Questions ouvertes

Elles n'ont pas encore de dossier. Chacune en recevra un quand elle sera instruite.

- **Agrément des revendeurs** au-delà du pilote : qui autorise un revendeur à émettre ?
- **Validation des déclarations de vol** (dépôt de plainte, PLCC) avant affichage.
- **Accès au service de consultation** : public et anonyme avec limitation, ou réservé aux
  comptes vérifiés ?
- **Modèle économique** après la phase gratuite : abonnement revendeur ou prix par émission ?
- **Rotation du pepper** compatible avec les HMAC inscrits sur la chaîne.

## État du jalon 1 → 2 (au 2026-11-25)

Conditions de la [roadmap](../../constitutions/roadmap.md) :

| Condition | État |
|---|---|
| Scénario de bout en bout sur le testnet | **Rempli** : 103 contrôles, dernier passage le 2026-11-27 (jeton n° 17), par la passerelle de l'éditeur ([0024](0024-passerelle-de-l-editeur.md)) ; sponsoring par le coffre ([0021](0021-cle-de-sponsoring-en-coffre.md)), dépenses rapprochées du journal par le veilleur ([0022](0022-veilleur-et-alertes.md)) |
| Coût réel mesuré | **Rempli** : [0005](0005-contrat-du-registre.md), [0007](0007-portefeuille-safe-pimlico.md) |
| 0005 accepté avant tout déploiement sur Arbitrum One | **Rempli** le 2026-11-24 |
| Formalités légales (art. 7 règle 7) | **En cours** : [0016](0016-donnees-personnelles-du-pilote.md) à valider par le juriste, puis dépôt et autorisation de l'ARTCI ([dossier-artci.md](../recherche/dossier-artci.md)) |

À remplir aussi avant les données réelles : la condition d'acceptation de
[0017](0017-chiffrement-post-quantique.md) (audit de la bibliothèque ML-KEM, ou WebCrypto
natif).

Le passage du pilote du testnet à Arbitrum One se fait ensuite, pendant la phase 2, aux
conditions de [0005](0005-contrat-du-registre.md#conditions-du-premier-déploiement-sur-arbitrum-one) :
audit externe du registre, du paymaster et de la gouvernance ; signataires et procédure de
signature ; clé de sponsoring en coffre ([0021](0021-cle-de-sponsoring-en-coffre.md)). La
licence est choisie ([0018](0018-licence-du-code.md)).

| Condition (0005) | État au 2026-11-25 |
|---|---|
| 1. Formalités légales | **En cours** : 0016 chez le juriste, puis ARTCI |
| 2. Audit externe | **Prêt** ([0019](0019-preparation-audit-registre.md)) : consultation sur accord de l'utilisateur, après l'avis du juriste |
| 3. Signataires et procédure de signature | **Procédure écrite et répétée** ([0020](0020-signature-safe-editeur.md), [procédure](../exploitation/procedure-signature-safe.md)) ; alertes du veilleur ([0022](0022-veilleur-et-alertes.md)) : opération non annoncée, changement de signataire. Restent, sur accord de l'utilisateur : désignation de S1, S2, S3 et registre hors dépôt ; achat des portefeuilles ; première cérémonie sur Arbitrum Sepolia |
| 4. Clé de sponsoring en coffre | **Choix fait, démontré et répété** ([0021](0021-cle-de-sponsoring-en-coffre.md)) : service de sponsoring, clé générée dans SoftHSM2, rotation vers un nouveau paymaster sur Arbitrum Sepolia ; surveillance du dépôt et de la dépense, et réapprovisionnement par la Safe, démontrés ([0022](0022-veilleur-et-alertes.md)). Reste, sur accord de l'utilisateur : création de la clé dans AWS KMS (compte cloud de 0016) et vérification de la signature `DIGEST` sur le vrai KMS |
| 5. Licence | **Remplie** ([0018](0018-licence-du-code.md)) |

L'audit est préparé ([0019](0019-preparation-audit-registre.md), [docs/audit/](../audit/README.md)) :
consultation des cabinets sur accord de l'utilisateur, démarrage après l'avis du juriste sur
[0016](0016-donnees-personnelles-du-pilote.md).

## Avancement du MVP (au 2026-11-27)

Carte : [architecture C4](../../architechtures/README.md), décision
[0023](0023-modele-c4-et-mvp.md). Les démarches juridiques avancent en parallèle ; données
fictives jusqu'à l'autorisation de l'ARTCI (art. 7 règle 7).

| Brique | État |
|---|---|
| Contrats (registre, paymaster, timelock), consultation, sponsoring, nœud IPFS, veilleur, outil de la Safe | **Construits** (Arbitrum Sepolia) |
| 1. Passerelle de l'éditeur (dépôt IPFS, relais et bundler) | **Construite** ([0024](0024-passerelle-de-l-editeur.md)) : le scénario de bout en bout passe par elle |
| 2. Application revendeur (Next.js) | À construire |
| 3. Application propriétaire et acquéreur (Flutter) | À construire |
| 4. Service de récupération (gardien de l'éditeur) | À construire |
| 5. Démonstration du MVP avec les applications réelles | À faire |

## Modèle

```markdown
# NNNN — Titre

- **Statut** : Proposé | Accepté | Remplacé par NNNN | Abandonné
- **Date** : AAAA-MM-JJ
- **Constitution** : articles concernés, ou « aucun »

## Contexte
## Options
## Décision
## Conséquences (prix accepté, compensations)
## Sources
```
