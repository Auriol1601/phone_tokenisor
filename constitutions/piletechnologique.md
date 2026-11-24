# Pile technologique

> Fait partie de la constitution ([mission.md](mission.md)). Ne contient que les choix
> **acceptés**. Les choix proposés (TypeScript, PostgreSQL, Flutter, Next.js…) sont dans les
> [dossiers de décision](../docs/decisions/README.md) et n'entrent ici qu'une fois acceptés.

## Choix acceptés

| Brique | Choix | Dossier |
|---|---|---|
| Registre des jetons | Blockchain **Arbitrum One**, standard **ERC-721** | [0003](../docs/decisions/0003-blockchain-arbitrum-one.md) |
| Contrat du registre | **Solidity**, contrats audités **OpenZeppelin**, **proxy UUPS** | [0005](../docs/decisions/0005-contrat-du-registre.md) |
| Gouvernance du registre | Mises à jour par un **`TimelockController`** d'OpenZeppelin d'au moins **7 jours**, piloté par une **multisignature Safe** de l'éditeur d'au moins deux signatures ; **gel irréversible** des mises à jour au plus tard en phase 4 | [0005](../docs/decisions/0005-contrat-du-registre.md) |
| Comptes des utilisateurs | **Abstraction de compte ERC-4337**, signature par **passkey** | [0004](../docs/decisions/0004-frais-sponsorises.md) |
| Paiement des frais | **Paymaster ERC-4337** alimenté par l'éditeur | [0004](../docs/decisions/0004-frais-sponsorises.md) |
| Implémentation du compte | **Safe** avec module **4337** et signataire **passkey** Safe (contrats audités, sans contrat de compte propre) | [0007](../docs/decisions/0007-portefeuille-safe-pimlico.md) |
| Paymaster et bundler | **Paymaster propre** limité au registre, sponsoring signé par l'éditeur ; **tout bundler ERC-4337** | [0007](../docs/decisions/0007-portefeuille-safe-pimlico.md) |
| Récupération du compte | Module de **récupération sociale Candide** (audité) : **gardiens 2 sur 3**, **délai de garde**, annulation par le propriétaire ; la nouvelle passkey devient propriétaire par son **signataire WebAuthn Safe** | [0015](../docs/decisions/0015-recuperation-par-gardiens.md) |
| Sauvegarde de la clé de chiffrement | Clé X25519 dérivée d'une **graine**, partagée par **Shamir** entre les gardiens du compte, parts scellées par **HPKE**, remises au seul compte récupéré | [0015](../docs/decisions/0015-recuperation-par-gardiens.md) |
| Preuve de possession (CU1) | Défi **EIP-712** signé par le compte détenteur, vérifié hors chaîne par **ERC-1271** (**ERC-6492** si le compte n'est pas déployé) | [0012](../docs/decisions/0012-preuve-de-possession.md) |
| Attestation d'achat | **SD-JWT VC** (RFC 9901) signé **ES256** par le revendeur, clé publique inscrite dans le registre ; présentation liée à la preuve de possession par son condensat | [0006](../docs/decisions/0006-attestation.md) |
| Chiffrement des attestations | **AES-256-GCM**, clé enveloppée par **HPKE** (RFC 9180, X25519) pour le propriétaire et le revendeur, chiffrement chez le revendeur | [0006](../docs/decisions/0006-attestation.md) |
| Stockage des attestations | **IPFS**, attestation chiffrée en un bloc brut, CID inscrit dans le jeton | Art. 3, [0006](../docs/decisions/0006-attestation.md) |
| Index de recherche par IMEI | **HMAC** avec clé secrète **non exportable** (KMS ou HSM) | [0001](../docs/decisions/0001-index-imei-hmac.md) |
| Coffre du pepper et consultation | Interface **PKCS#11** ; réponse limitée au **statut** et à la **concordance** d'un jeton présenté | [0013](../docs/decisions/0013-service-de-consultation.md) |

## Règles de choix

Tout nouveau choix technologique doit :
1. respecter les règles intangibles de l'article 7 ;
2. reposer sur des **standards ouverts** et, pour la cryptographie, des bibliothèques
   **auditées** ;
3. rester **remplaçable** : aucun fournisseur dont la disparition invaliderait les preuves
   (article 7, règle 3).
