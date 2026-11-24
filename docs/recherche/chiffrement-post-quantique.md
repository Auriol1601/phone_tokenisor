# Chiffrement post-quantique des attestations — état de l'art au 2026-11-24

Contexte : les enveloppes d'attestation ([0006](../decisions/0006-attestation.md)) sont
publiques et permanentes sur IPFS. Une clé de contenu scellée par X25519 seul pourrait être
retrouvée par un futur ordinateur quantique (« stocker maintenant, déchiffrer plus tard »),
risque R5 de l'[analyse d'impact](dossier-artci.md#6-analyse-dimpact). Décision qui en
découle : [0017](../decisions/0017-chiffrement-post-quantique.md).

Toutes les informations ci-dessous sont **datées** et changeront : relire les sources avant
toute révision.

## 1. Normes et brouillons

| Texte | Objet | État au 2026-11-24 |
|---|---|---|
| **FIPS 203** (NIST, août 2024) | ML-KEM-512/768/1024 | Norme publiée |
| **RFC 9180** | HPKE | RFC publiée |
| **draft-ietf-hpke-pq-05** (6 juillet 2026) | KEM post-quantiques et hybrides pour HPKE : ML-KEM seul, **MLKEM768-X25519** (0x647a), MLKEM768-P256, MLKEM1024-P384 ; KDF SHAKE (0x0010 à 0x0013) | Document du groupe de travail HPKE, voie normative ; pas encore de dernier appel |
| **draft-ietf-hpke-hpke** | Révision de HPKE (KDF « en une étape », `LabeledDerive`) | Document du groupe de travail |
| **draft-connolly-cfrg-xwing-kem-11** (23 septembre 2026) | X-Wing : ML-KEM-768 + X25519, combinaison SHA3-256 avec l'étiquette `\.//^\` | Soumission **individuelle** (flux indépendant), informative, **non adoptée** par le CFRG, « non endorsed by the IETF » |
| **draft-ietf-jose-hpke-encrypt-22** (6 juillet 2026) | HPKE dans JWE : modes « intégré » et « Key Encryption » (KE), `ek`, `Recipient_structure` | Approuvé, **dans la file de l'éditeur des RFC** (en attente d'affectation, 20 novembre 2026) ; pas encore de numéro |
| **draft-ietf-jose-hpke-pq-pqt-02** (25 octobre 2026) | Valeurs `alg` JOSE des suites PQ et PQ/T : **`HPKE-9-KE`** = MLKEM768-X25519 + SHAKE256 + AES-256-GCM | Document du groupe de travail, identifiants encore susceptibles de changer |
| draft-ietf-cose-hpke-pq-pqt-01 | Équivalent COSE | Document du groupe de travail |

**MLKEM768-X25519 et X-Wing.** Les deux brouillons revendiquent l'identifiant 0x647a, avec les
mêmes tailles (clé publique 1 216 octets, encapsulation 1 120 octets, clé privée = graine de
32 octets) et la même combinaison (étiquette X-Wing, via draft-irtf-cfrg-concrete-hybrid-kems).
Le **format sur le fil est identique** : nos tests reproduisent le vecteur de l'annexe C
d'X-Wing avec l'implémentation MLKEM768-X25519. Seule diffère la dérivation d'une clé à
partir d'un secret quelconque (`DeriveKeyPair`) : SHAKE256 étiqueté
(`LabeledDerive(ikm, "DeriveKeyPair", "", 32)`) dans hpke-pq, SHAKE256 brut dans X-Wing.
hpke-pq ne cite pas X-Wing ; c'est lui que JOSE et COSE référencent.

**Construction JOSE « Key Encryption »** (jose-hpke-encrypt-22 §6) : par destinataire, en-tête
`{"alg", "ek"}`, `encrypted_key` = CEK scellée par HPKE ; `info` =
`ASCII("JOSE-HPKE rcpt") || 0xFF || ASCII(enc) || 0xFF || recipient_extra_info` (vide par
défaut) ; `aad` HPKE vide. Le contenu reste chiffré par `enc` (A256GCM) avec l'en-tête protégé
comme données authentifiées. C'est la structure de notre enveloppe depuis 0006.

**Vecteurs de test publiés** : annexe A de hpke-pq-05 et fichier `test-vectors.json` du dépôt
du groupe (github.com/hpkewg/hpke-pq, branche `main`, lu le 2026-11-24, SHA-256 du fichier
`35c59f4a…3f613c`) : pour 0x647a, avec HKDF-SHA256 ou SHAKE256, et ChaCha20Poly1305
seulement (pas d'AES-256-GCM). Annexe C d'X-Wing-11 : deux vecteurs (graine, clé publique,
aléa d'encapsulation, encapsulation, secret partagé). Recipient_structure : exemple de
jose-hpke-encrypt-22 §6.1.1.

## 2. Implémentations TypeScript / JavaScript

| Paquet | Version | Contenu | Audit |
|---|---|---|---|
| `hpke` (panva) | 1.1.9 (installée), 1.1.10 (dernière) | HPKE complet ; MLKEM768-X25519 et SHAKE256 **sur WebCrypto** du moteur | Aucun audit public |
| `@panva/hpke-noble` | 1.1.9 | Mêmes algorithmes en JavaScript pur, sur `@noble/*` ; mêmes vecteurs que `hpke` | Aucun audit public |
| `@noble/post-quantum` | 0.7.1 (27 août 2026) | ML-KEM (FIPS 203), ML-DSA, SLH-DSA ; `ml_kem768_x25519` = X-Wing | **Aucun audit indépendant** ; auto-audit en avril 2026 (v0.6.1) ; « pas de protection contre les canaux auxiliaires » |
| `@noble/curves` | 2.4.0 | X25519 | Trail of Bits (v2.3.0, août 2026), Cure53 (v1.6.0, 2024), Kudelski (2023), Trail of Bits (2023) |
| `@noble/hashes` | 2.4.0 | SHA3 / SHAKE256 | Cure53 (v1.0.0, janvier 2022 ; SHA3 dans le périmètre, pas les ajouts cSHAKE/TurboSHAKE) ; auto-audits depuis avril 2026 |
| `@noble/ciphers` | 2.4.0 | AES-GCM, ChaCha20-Poly1305 | Cure53 (2024) : fuites temporelles de l'AES relevées (motif de rejet en 0006) |
| `@hpke/core` + `@hpke/hybridkem-x-wing` | — | Autre famille HPKE, extension X-Wing | Non étudié en détail |

## 3. Plateformes (WebCrypto natif)

| Moteur | ML-KEM | MLKEM768-X25519 | Remarques |
|---|---|---|---|
| **Node.js** | ≥ 24.7.0 (OpenSSL ≥ 3.5) | ≥ 24.22.0 et ≥ 26.10.0 | API « Modern Algorithms » au niveau de stabilité 1.1 (développement actif), avertissement « experimental » à l'exécution. Node 22 (OpenSSL 3.5.9) **ne l'expose pas**. Dernières versions : 24.22.3 LTS (10 nov. 2026), 22.23.5 LTS (11 nov. 2026), 26.13.1 LTS |
| **Chromium** | oui | X-Wing derrière une option (Chrome 150), mise en service visée pour 154 (source secondaire : ticket Deno n° 36769) | Selon la matrice de `hpke` : navigateurs « Chromium seulement » |
| Safari, Firefox | non trouvé | non trouvé | — |
| Cloudflare Workers | ML-KEM-768 (option de compatibilité) | oui selon `hpke` | — |

Mesuré ici (2026-11-24, poste de développement) : Node 24.22.3 génère, dérive d'une graine,
scelle et ouvre en MLKEM768-X25519 natif, clé privée non extractible ; le natif et noble
produisent et ouvrent les mêmes octets.

## 4. Points d'attention

- **Taille** : +1 120 octets d'encapsulation par destinataire (contre 32), clé publique de
  1 216 octets (contre 32).
- **Niveau de sécurité** : ML-KEM-768 vise la catégorie 3 du NIST ; l'hybride reste sûr tant
  que l'un des deux composants l'est. AES-256-GCM et SHA-256 gardent une marge suffisante
  face à l'algorithme de Grover.
- **Signatures** : ES256 (attestation), ECDSA (chaîne) et passkeys restent classiques. Le
  risque est différent : une signature ne se falsifie qu'au moment où l'attaquant dispose
  d'un ordinateur quantique, il n'y a pas de « stocker maintenant ». Sujet distinct (ML-DSA,
  évolution d'Ethereum).
- **Identifiants JOSE** : `HPKE-9-KE` vient d'un document de groupe de travail ; il peut
  changer avant la RFC.

## Sources

- draft-ietf-hpke-pq : <https://datatracker.ietf.org/doc/draft-ietf-hpke-pq/> ; vecteurs :
  <https://github.com/hpkewg/hpke-pq/blob/main/test-vectors.json>
- draft-connolly-cfrg-xwing-kem : <https://datatracker.ietf.org/doc/draft-connolly-cfrg-xwing-kem/>
- draft-ietf-jose-hpke-encrypt : <https://datatracker.ietf.org/doc/draft-ietf-jose-hpke-encrypt/>
- draft-ietf-jose-hpke-pq-pqt : <https://datatracker.ietf.org/doc/draft-ietf-jose-hpke-pq-pqt/>
- Node.js, Web Crypto API : <https://nodejs.org/api/webcrypto.html> ; versions :
  <https://nodejs.org/dist/index.json>
- `hpke` : <https://github.com/panva/hpke> ; `@panva/hpke-noble` :
  <https://www.npmjs.com/package/@panva/hpke-noble>
- `@noble/post-quantum` : <https://github.com/paulmillr/noble-post-quantum> ;
  `@noble/curves` : <https://github.com/paulmillr/noble-curves> ; `@noble/hashes` :
  <https://github.com/paulmillr/noble-hashes>
- WICG, Modern Algorithms in the Web Cryptography API :
  <https://wicg.github.io/webcrypto-modern-algos> ; Deno, ticket n° 36769 :
  <https://github.com/denoland/deno/issues/36769>
- Cloudflare, Web Crypto adds ML-KEM and ML-DSA support (28 septembre 2026) :
  <https://developers.cloudflare.com/changelog/post/2026-09-28-webcrypto-modern-algorithms/>
