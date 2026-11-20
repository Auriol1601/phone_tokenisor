# 2026-11-20 — Attestation d'achat : SD-JWT chiffré sur IPFS (phase 1)

## Bilan

**Fait** (commits `94e874f`, `dcd7e43`)
- **[attestation/](../../attestation/README.md)** : bibliothèque TypeScript commune au
  revendeur, au propriétaire et aux vérificateurs.
  - SD-JWT VC signé ES256 par le revendeur (`@sd-jwt/core` 0.25.0), huit champs divulgables
    séparément ; `iss` = compte du revendeur au format CAIP-10.
  - Enveloppe JWE JSON générale : AES-256-GCM, clé scellée par HPKE X25519 (`hpke` 1.1.9)
    pour le propriétaire et le revendeur, sans identifiant de destinataire, empreinte du JWT
    signé en clair.
  - Un seul bloc IPFS brut : CID recalculé localement, lecture par passerelle contrôlée.
  - Vérification sans l'éditeur : événement `Emis`, CID et empreinte, clé du revendeur en
    vigueur à l'émission (événements `RevendeurAutorise`, recherche par fenêtres de
    9 millions de blocs).
  - 35 tests : vecteurs RFC 9180 A.1, RFC 9901 §4.2.3 et §5.2, CID d'IPFS ; falsifications
    (dont la régression CVE-2026-62374) ; lecture du registre ; revérification du vecteur
    publié.
- **[services/ipfs](../../services/ipfs/README.md)** : nœud Kubo 0.43.1 en Docker, API et
  passerelle liées à 127.0.0.1.
- **Scénario de bout en bout** réussi sur Arbitrum Sepolia : 12 étapes, **49 contrôles**,
  jeton n° 10, CID `bafkreigpjknicbuf5icqmhfwmuymjpql4a6n2cbbyefhtokrprezdsclrm`.
  - Vraie clé ES256 du revendeur dans le registre, vrai CID à l'émission.
  - CU1 : le vendeur ne révèle que modèle, date et FNE ; la présentation est liée à sa preuve
    de possession par le condensat ; une présentation élargie ne vaut pas avec la même
    signature.
  - CU3 sans le propriétaire : le revendeur transmet IMEI, numéro de série et FNE, sans
    l'identité de l'acheteur ; l'IMEI concorde avec le jeton « volé ».
  - Après révocation du revendeur, l'attestation reste vérifiable (art. 7 règle 3).
  - Vecteur public : [attestation-421614.json](../../scenario/resultats/attestation-421614.json).
- **Coût** : émission avec un vrai CID inchangée (0,0078 $) ; autorisation d'un revendeur avec
  une clé de 65 octets 0,0052 $ (147 440 gaz).

**Décisions**
- [0006](../decisions/0006-attestation.md) **acceptée** (choix de l'utilisateur, toutes les
  recommandations retenues) :
  - bibliothèques `@sd-jwt/core` et `hpke`, sans audit public, primitives WebCrypto ;
  - condensat = `sd_hash` de RFC 9901 §4.3.1, plus liaison au jeton par l'empreinte du JWT
    dans l'enveloppe ;
  - champs de 0006, référence FNE (numéro, empreinte) ;
  - Kubo seul en phase 1.
- Pile technologique amendée (commit `constitution:`) : attestation, chiffrement, stockage.
  [0012](../decisions/0012-preuve-de-possession.md) renvoie au condensat démontré.

**Sujets apparus et reportés**
- **Cession de l'attestation** : le CID est figé à l'émission. Piste : remettre au nouveau
  propriétaire une présentation sans l'identité de l'acheteur plutôt que la clé de contenu.
- **KEM hybride post-quantique** (ML-KEM-768 + X25519) avant les données réelles : les
  enveloppes sont publiques et durables.
- Second fournisseur d'épinglage au pilote (API *IPFS Pinning Service*) ; API RPC de Kubo
  derrière l'API de l'éditeur (0008).
- Sauvegarde des clés du revendeur (signature, chiffrement) ; transmission de la clé
  publique X25519 du propriétaire au revendeur (application).
- `vct` définitif sous un domaine de l'éditeur ; format de l'empreinte FNE selon la DGI.
- Audit des bibliothèques SD-JWT et HPKE dans l'audit externe du jalon 2 → 3.
- Indice de bloc d'émission fourni par l'indexeur ; valeur `alg` à migrer vers JOSE-HPKE à
  la publication de la RFC.
- Restent des sessions précédentes : récupération par gardiens, preuve ERC-6492 par
  `eth_call`, vraie passkey, rapprochement IMEI affiché / jeton, bundler public, service de
  sponsoring, coffre de production, rotation du pepper, indexeur, licence du code, clé du
  détenteur compromise.

**Phase 1** : toutes les briques risquées sont démontrées sauf la **récupération par
gardiens** (0002). La perte d'une passkey bloque le jeton (n° 2 et 8). Avec cette session,
elle prive aussi le propriétaire de sa clé X25519, donc de son attestation.

## Prompt de passation

```text
Sujet : récupération par gardiens (décisions 0002 et 0007, phase 1) — un propriétaire qui
perd sa passkey retrouve le contrôle de son compte Safe, donc de son jeton, et l'accès à son
attestation (clé X25519), sans que l'éditeur puisse agir seul.

Contexte : registre, paymaster, comptes Safe protégés par passkey, preuve de possession
(0012), consultation par IMEI (0013), émission authentifiée (0014) et attestation SD-JWT
chiffrée sur IPFS (0006, acceptée) fonctionnent sur Arbitrum Sepolia ; le scénario de bout
en bout passe (12 étapes, 49 contrôles). Les jetons n° 2 et 8 sont bloqués : passkeys
simulées perdues. Voir docs/sessions/2026-11-20-attestation.md.

À lire d'abord :
- CLAUDE.md et constitutions/ (mission art. 4 mission 2, art. 6 simplicité, art. 7 règles
  2, 3, 4 et 6, pile technologique) ;
- docs/decisions/0002 (gardiens 2 sur 3, clé de chiffrement distincte de la passkey), 0007
  (Safe, module 4337, paymaster limité au registre), 0004, 0006 (clés X25519), 0012 ;
- scenario/src/safe-passkey.ts, scenario/src/scenario.ts, contracts/src/ (paymaster).

Contraintes :
- art. 7 règle 2 : aucun gardien opéré par l'éditeur ne peut déchiffrer une attestation ;
  règle 3 : la récupération reste possible sans l'éditeur ; règle 4 : un gardien de
  l'éditeur est une centralisation à consigner ; règle 6 : aucun crypto-actif pour
  l'utilisateur (frais de récupération sponsorisés ou payés par un gardien) ;
- contrats audités, sans contrat de compte propre (0007) ; règles de choix de la pile ;
- aucun déploiement sur Arbitrum One ; aucune clé ni secret dans le dépôt ; données fictives.

Objectif et livrables :
- module de récupération compatible Safe 1.4.1 + module 4337 v0.3.0 + signataire passkey,
  audité, choisi après comparaison ;
- démonstration sur Arbitrum Sepolia : passkey perdue → gardiens (2 sur 3) → nouvelle
  passkey propriétaire du compte → preuve de possession valide ; délai de garde et
  annulation par le propriétaire ; tentative d'un seul gardien refusée ;
- récupération de la clé X25519 de l'attestation (sauvegarde chiffrée, gardiens ou autre),
  sans clé de déchiffrement chez l'éditeur ;
- dossier de décision (nouveau ou 0002 complété), intégration au scénario si le temps le
  permet.

Points à trancher pendant la session :
- module de récupération (audit, compatibilité, coût) ;
- nature et nombre des gardiens, délai de garde, rôle éventuel de l'éditeur ;
- sponsoring des opérations de récupération (le paymaster est limité au registre) ;
- sauvegarde et récupération de la clé X25519.

Hors sujet : cession de l'attestation, KEM post-quantique, applications, bundler public,
service de sponsoring, coffre de production, timelock et multisignature (0005).

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
