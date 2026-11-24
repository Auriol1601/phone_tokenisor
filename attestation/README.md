# Attestation d'achat (phase 1)

Décisions [0006](../docs/decisions/0006-attestation.md) et
[0017](../docs/decisions/0017-chiffrement-post-quantique.md) (KEM hybride post-quantique).
Bibliothèque TypeScript commune au
revendeur (émission, chiffrement), au propriétaire (déchiffrement, présentation) et à tout
vérificateur (acquéreur, forces de l'ordre). Données fictives uniquement (art. 7 règle 7).

```text
revendeur : attestation ──SD-JWT signé ES256──▶ chiffrée (AES-256-GCM + HPKE MLKEM768-X25519)
            pour le propriétaire et pour lui-même ──▶ IPFS (bloc brut) ──CID──▶ emettre(…, cid)

propriétaire : IPFS ──▶ déchiffre ──▶ présente les champs choisis ; condensat de la
               présentation dans le champ « divulgation » du défi qu'il signe (0012)

vérificateur : Emis(idJeton) ─▶ revendeur, CID ; enveloppe ─▶ CID et empreinte du JWT ;
               RevendeurAutorise ─▶ clé à l'émission ; signature ES256, divulgations
```

| Fichier | Rôle |
|---|---|
| [src/attestation.ts](src/attestation.ts) | SD-JWT VC : clés ES256, émission, présentation, condensat, vérification |
| [src/enveloppe.ts](src/enveloppe.ts) | JWE JSON général : AES-256-GCM, une entrée HPKE-9-KE par destinataire, empreinte du JWT |
| [src/hpke.ts](src/hpke.ts) | Suite HPKE commune : MLKEM768-X25519, SHAKE256, AES-256-GCM (décision 0017) |
| [src/cid.ts](src/cid.ts) | CID d'un bloc IPFS brut (CIDv1, `raw`, SHA-256), recalculable par tous |
| [src/ipfs.ts](src/ipfs.ts) | Dépôt et épinglage sur Kubo ; lecture par passerelle contrôlée contre le CID |
| [src/registre.ts](src/registre.ts) | Événement `Emis` du jeton et clé du revendeur en vigueur à l'émission |
| [src/verification.ts](src/verification.ts) | Vérification complète d'une présentation pour un jeton, sans l'éditeur |
| [src/sauvegarde.ts](src/sauvegarde.ts) | Sauvegarde de la clé de chiffrement du propriétaire auprès de ses gardiens : graine, partage de Shamir 2 sur 3, parts scellées par HPKE (décision 0015) |
| [src/fictif.ts](src/fictif.ts) | Attestation fictive |

## Format

**Attestation** : SD-JWT ([RFC 9901](https://www.rfc-editor.org/rfc/rfc9901)) au profil
SD-JWT VC, en-tête `{"typ":"dc+sd-jwt","alg":"ES256"}`.

| Champ | Visible | Contenu |
|---|---|---|
| `iss` | toujours | compte du revendeur, CAIP-10 : `eip155:<chaîne>:<adresse>` |
| `vct` | toujours | `urn:phonetok:attestation-achat:1` |
| `modele`, `date_vente`, `imei`, `numero_serie` | au choix | texte |
| `prix` | au choix | `{montant, devise: "XOF"}` |
| `acheteur` | au choix | `{nom, prenoms}` |
| `revendeur` | au choix | `{raison_sociale, ncc}` |
| `facture` | au choix | `{type: "FNE" \| "RNE", numero, empreinte}` (décision 0009) |

Pas de *key binding JWT* : la présentation (`<JWT>~<divulgation>~…~`) est liée au détenteur
par `divulgation = SHA-256(présentation)` dans le défi EIP-712 de la décision 0012, calcul
identique au `sd_hash` de RFC 9901 §4.3.1.

**Enveloppe** : JWE en sérialisation JSON générale ([RFC 7516](https://www.rfc-editor.org/rfc/rfc7516)
§7.2.1), un seul bloc IPFS brut.

```json
{
  "protected": "<base64url {\"enc\":\"A256GCM\",\"cty\":\"dc+sd-jwt\",\"empreinte\":\"<SHA-256 du JWT signé>\"}>",
  "recipients": [
    {"header": {"alg": "HPKE-9-KE", "ek": "<clé encapsulée, 1 120 octets>"}, "encrypted_key": "<CEK scellée, 48 octets>"}
  ],
  "iv": "…", "ciphertext": "…", "tag": "…"
}
```

Mode « Key Encryption » de draft-ietf-jose-hpke-encrypt-22 : HPKE
([RFC 9180](https://www.rfc-editor.org/rfc/rfc9180)) mode de base, KEM hybride
**MLKEM768-X25519** (draft-ietf-hpke-pq-05, format X-Wing), SHAKE256, AES-256-GCM, soit
`HPKE-9-KE` (draft-ietf-jose-hpke-pq-pqt-02) ; `info` = `Recipient_structure`, `aad` HPKE vide.
Aucun identifiant de destinataire en clair. Deux destinataires : ≈ 5,7 Ko. L'ancien format
(`HPKE-X25519-SHA256-A256GCM`) est refusé.

**Clés** : signature ES256 du revendeur (WebCrypto) et chiffrement MLKEM768-X25519 des
destinataires (clé publique de 1 216 octets), avec une clé privée **non extractible**. La clé publique du revendeur est inscrite
dans le registre (`autoriserRevendeur`) : point P-256 non compressé, 65 octets.

**Sauvegarde de la clé du propriétaire** ([décision 0015](../docs/decisions/0015-recuperation-par-gardiens.md)) :
la clé MLKEM768-X25519 dérive d'une graine de 32 octets (`DeriveKeyPair`, draft-ietf-hpke-pq-05
§4), partagée par Shamir entre les gardiens du compte (seuil 2 sur 3). Chaque part est scellée
par HPKE pour son gardien (`info` = `phonetok/sauvegarde/part/2`), puis remise au nouvel
appareil, scellée pour sa clé temporaire (`phonetok/sauvegarde/remise/2`), une fois la récupération du compte
finalisée. Données authentifiées : compte, clé publique du propriétaire, seuil, numéro de part.

## Bibliothèques

| Paquet | Version | Rôle |
|---|---|---|
| `@sd-jwt/core` | 0.25.0 | SD-JWT (OpenWallet Foundation) ; ≥ 0.20.0 corrige CVE-2026-62374 |
| `hpke` | 1.1.9 | HPKE (panva), sans dépendance, sur WebCrypto ; AEAD AES-256-GCM |
| `@panva/hpke-noble` | 1.1.9 | KEM MLKEM768-X25519 et KDF SHAKE256 en JavaScript pur, sur `@noble/*` 2.4.0 |
| `@noble/post-quantum` | 0.7.1 | ML-KEM-768 (FIPS 203) et combinaison X-Wing ; **sans audit indépendant** (condition d'acceptation de 0017) |
| `viem` | 2.58.2 | Lecture du registre |
| `shamir-secret-sharing` | 0.0.4 | Partage de Shamir (Privy), sans dépendance ; audits Cure53 (2023) et Zellic (2023) |

Audits : `shamir-secret-sharing` (Cure53, Zellic), `@noble/curves` (Trail of Bits 2026,
Cure53 2024), `@noble/hashes` (Cure53 2022). Les autres n'ont pas d'audit public. ECDSA P-256,
SHA-256, AES-GCM et l'aléa sont ceux de la plateforme (WebCrypto, OpenSSL dans Node). Versions
figées ; tests contre les vecteurs publiés (hpke-pq-05, X-Wing-11 annexe C,
jose-hpke-encrypt-22 §6.1.1, RFC 9901 §4.2.3 et §5.2, CID d'IPFS). Sous Node ≥ 24.22, un test
vérifie en plus que le WebCrypto natif (OpenSSL 3.5) produit et ouvre les mêmes octets ; il est
sauté sous Node 22.

## Lancer les tests

Prérequis : Node 22.18 ou plus ; pour les tests IPFS, le nœud Kubo
([services/ipfs](../services/ipfs/README.md)) ; pour les tests de registre, un accès au nœud
public d'Arbitrum Sepolia (lecture seule).

```sh
cd attestation
npm ci
npm test               # normes, SD-JWT, enveloppe, sauvegarde, IPFS, registre
npm run verifier-types
```

Le vecteur publié par le scénario ([scenario/resultats/attestation-421614.json](../scenario/resultats/attestation-421614.json))
est revérifié par `test/registre.test.ts` : présentation, enveloppe et jeton réels, données fictives.
