# 0006 — Attestation : format, chiffrement, stockage

- **Statut** : Proposé
- **Date** : 2026-11-09
- **Constitution** : aucun article modifié (met en œuvre les art. 6 et 7)

## Contexte

L'attestation est signée par le revendeur, chiffrée, stockée hors chaîne, et doit permettre
la divulgation sélective (CU1, CU3) sans que le système puisse la lire.

## Décision proposée

**Format — SD-JWT VC**
- Le revendeur signe l'attestation. **Chaque champ** (modèle, date, revendeur, prix, IMEI,
  numéro de série, identité, référence FNE ou RNE) est divulgable séparément.
- Le propriétaire révèle uniquement les champs choisis. Le vérificateur contrôle la
  signature du revendeur sur ces champs.
- Liaison au détenteur : pas de *key binding JWT* ; le condensat de la présentation figure
  dans le champ `divulgation` du défi de preuve de possession, signé par le compte détenteur
  ([0012](0012-preuve-de-possession.md)). Calcul exact du condensat : à fixer.
- Standard IETF, compatible avec l'écosystème des identités numériques.
- Clé de signature du revendeur : clé ES256 **non extractible** générée par WebCrypto sur
  son poste ; clé publique enregistrée avec le rôle `REVENDEUR` (voir
  [0005](0005-contrat-du-registre.md)). Une clé matérielle ou un KMS pourront la remplacer.

**Chiffrement — multi-destinataires** (met en œuvre [0002](0002-detention-des-cles.md))
- Attestation chiffrée avec une clé symétrique aléatoire (**AES-256-GCM**).
- Clé enveloppée par **HPKE (RFC 9180, X25519)** pour chaque destinataire : le propriétaire
  et le revendeur émetteur.
- Chiffrement fait **côté application revendeur** : le système ne voit jamais
  l'attestation en clair.

**Stockage — IPFS**
- Épinglage chez **au moins deux fournisseurs indépendants** (un service d'épinglage et un
  nœud Kubo de l'éditeur).
- Le portefeuille du propriétaire conserve une copie locale chiffrée et peut la
  ré-épingler.

## Options écartées

- **Preuves à divulgation nulle de connaissance (ZK)** : hors périmètre pour l'instant.
- **Attestation signée en bloc** (JWT classique) : pas de divulgation sélective.

## Conséquences

- Effacement possible par désépinglage et destruction des clés (*crypto-shredding*).
