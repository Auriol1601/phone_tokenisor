# 2026-11-27 — Passerelle de l'éditeur (brique 1 du MVP)

## Bilan

**Fait** (commits du 2026-11-27) :
- `décision 0024 : passerelle de l'éditeur, dépôts signés, bundler standard, relais de la récupération` ;
- `session : passerelle de l'éditeur, bilan et passation`.

**Choix de l'utilisateur** : toutes les recommandations, en une seule série de questions.

| Point | Choix |
|---|---|
| Dépôts IPFS | **Revendeur inscrit, dépôt signé ES256** avec sa clé du registre ; 32 Kio, ± 5 min, 200 par 24 h |
| API du bundler | **JSON-RPC standard** des bundlers ERC-4337 (v0.7) |
| Règles du relais | **Strictes** : notre paymaster ou aucun, simulation, `preVerificationGas` couvrant la composante L1, liste fermée pour la récupération, quotas, budget journalier |
| Adresse de relais | **Clé en coffre** (`phonetok-relais`, AWS KMS en production), **alimentée par la Safe** (`alimenter-relais`), surveillée par le veilleur |

**Construit**
- [services/passerelle/](../../services/passerelle/README.md) : dépôt signé, lecture des
  blocs épinglés (hors ligne), bundler (`eth_sendUserOperation`,
  `eth_getUserOperationReceipt`), relais de la récupération, émetteur sérialisé (nonce
  local et du nœud), compteurs persistés, second fournisseur d'épinglage (facultatif).
  Réutilise le coffre du sponsoring et le CID d'`attestation/`. **43 tests.**
- `attestation/src/ipfs.ts` : `PasserelleEditeur` (dépôt signé, lecture), `messageDepot`,
  interface `LecteurIpfs`, `NoeudIpfs.lireLocal`.
- Veilleur : solde de l'adresse de relais (alerte 50 %, réapprovisionnement 25 %),
  virement de la Safe vers le relais reconnu comme prévu, ligne au bilan. **30 tests.**
- `operation_safe.py preparer alimenter-relais` : virement sans données vers la seule
  adresse `relais` consignée ; l'adresse de relais ne peut devenir ni revendeur ni
  signataire.
- `contracts/deployments/421614.json` : `relais`, `soldeCibleRelais` (0,002 ETH).
- Scénario : tout passe par la passerelle, sauf les transactions de la Safe et
  l'approvisionnement du revendeur jetable ; `preVerificationGas` estimé.
- Modèle C4 : passerelle « Construit », **coffre de la clé de relais** ajouté ; validé par
  `structurizr/structurizr` v2026.10.26, un modèle fautif rejeté, `workspace.json` et les
  12 vues régénérés, rendu de deux vues contrôlé par Mermaid CLI.
- Docs : procédure du signataire (« Réapprovisionner l'adresse de relais »), READMEs des
  services, du scénario et de l'architecture, index des décisions.

**Sur Arbitrum Sepolia** (testnet, données fictives)
- Clé de relais `0x7f2312fbBdC52406d53A1956Da8c08d4ed566362`, générée dans le coffre, non
  exportable.
- Trésorerie de test → Safe : 0,0025 ETH. **Safe → relais : 0,002 ETH** (nonce 24, S1 et S2,
  [`0x85b3…4995`](https://sepolia.arbiscan.io/tx/0x85b3c6bfebf362f673e80bd0ebb9b00317f0dde08e5bfc3067040004fc694995)).
  **Safe au nonce 25.** Deux fichiers falsifiés refusés.
- **Scénario réussi, 103 contrôles, jeton n° 17.** Les deux `handleOps` remboursent le
  relais (+0,14 et +0,30 µETH). Dépense nette du relais : 0,0000381 ETH par passage.
- Un premier passage a échoué (reçu non sérialisable : `bigint` des journaux de viem) ;
  corrigé et couvert par un test. Il a émis le jeton n° 16 ; le nettoyage a révoqué le
  revendeur jetable.

**Choix faits sans question, à corriger si besoin**
- Solde cible du relais : 0,002 ETH sur Sepolia ; budget journalier : 25 % (0,0005 ETH).
- Quotas : 30 opérations et 10 relais par compte et par 24 h ; débit 30 / 120 / 10 par
  minute et par client.
- Plafonds du bundler : `maxFeePerGas` ≤ 10 × prix de base ; validation 1,5 M, appel 1 M,
  `preVerificationGas` 300 000, total 3 M. Relais : 1 M de gaz.
- Clé du revendeur gardée une minute (révocation effective dans la minute).
- La gestion des gardiens par le propriétaire (ajout, retrait, seuil) entre dans la liste
  fermée du relais, avec l'annulation.
- Port 8070 ; la passerelle joint Kubo par le réseau Docker `ipfs_default`.
- `scenario/resultats/` régénéré par le passage réussi.

**Aucune démarche externe**, rien poussé.

**Sujets apparus et reportés**
- `eth_estimateUserOperationGas` (surcharges d'état) pour les applications.
- **Plafond `preVerificationGas` du sponsoring (150 000)** : à revoir pour Arbitrum One
  (composante L1).
- Second fournisseur d'épinglage : compte (sur accord) et port de pair de Kubo.
- Restent des sessions précédentes : inventaire cryptographique Dart (session Flutter),
  fournisseur SMTP et adresses des alertes, veilleur sur Arbitrum One, conditions 3 et 4
  de 0005, coffre du pepper en production, cabinets d'audit, pousser les commits, bundler
  public et ERC-7562, `ScenarioCompte.s.sol`, intégration continue, Sourcify, `forge fmt`.

## Prompt de passation

```text
Sujet : application revendeur (MVP, brique 2 de la décision 0023) — application web Next.js
utilisée au comptoir : saisie de la vente (facture FNE, téléphone), HMAC de l'IMEI par le
service de consultation (jeton d'API), attestation SD-JWT signée ES256 et chiffrée
(attestation/), dépôt signé par la passerelle, émission sponsorisée du jeton par un compte
ERC-4337 du revendeur, via le service de sponsoring et le bundler de la passerelle.

Contexte : objectif de l'utilisateur, terminer le MVP ; les démarches juridiques avancent en
parallèle et ne bloquent pas (données fictives seulement, art. 7 règle 7). Construits sur
Arbitrum Sepolia : contrats, consultation, sponsoring, nœud IPFS, veilleur, outil de la
Safe, passerelle (0024 : POST /v1/attestations signé ES256, GET /ipfs/<cid>, POST /rpc
bundler JSON-RPC standard v0.7, POST /v1/relais ; adresse de relais 0x7f23…6362 en coffre).
Scénario de bout en bout : 103 contrôles (jeton n° 17), tout passe par la passerelle. Safe
au nonce 25. Voir docs/sessions/2026-11-27-passerelle.md.

À lire d'abord : CLAUDE.md et constitutions/ ; docs/decisions/0023 et 0024 ; 0008 (Next.js,
proposé), 0006 et 0017 (attestation, chiffrement), 0009 (FNE), 0013 et 0014 (HMAC, jeton
d'API), 0021 (sponsoring, quotas revendeur), 0016 (données personnelles) ; attestation/src
(attestation.ts, enveloppe.ts, ipfs.ts) ; services/passerelle/README.md ;
scenario/src/scenario.ts (émission) et safe-passkey.ts.

Contraintes : chiffrement et signature dans le navigateur (le système ne voit jamais
l'attestation en clair, art. 7 règles 1 et 2) ; clé ES256 du revendeur non extractible ;
règles de choix de la pile (bibliothèques auditées, standards ouverts, remplaçables) ; ne pas
modifier le périmètre audité (0019) ; aucune démarche externe ni poussée sans accord. Mettre
à jour le modèle C4 (application revendeur « Construit ») et le valider par
structurizr/structurizr.

Points à trancher : compte du revendeur (Safe et passkey, comme le propriétaire, ou autre
signataire) et émission sponsorisée (rôle REVENDEUR porté par ce compte) ; garde et
sauvegarde de la clé ES256 et de la clé de chiffrement du revendeur dans le navigateur ;
authentification au comptoir et jeton d'API ; saisie de l'IMEI et du QR code du
propriétaire ; eth_estimateUserOperationGas ou limites fixes ; WebCrypto et ML-KEM dans le
navigateur (0017).

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
