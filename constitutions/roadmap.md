# Roadmap — Système de tokénisation de téléphone reconditionné

> Découle de [mission.md](mission.md) et de [piletechnologique.md](piletechnologique.md).
> Chaque phase se termine par un **jalon** : des critères de sortie vérifiables et les
> décisions qui doivent être prises avant de passer à la suite.
>
> Les durées ne sont pas encore estimées. Elles dépendent de la taille de l'équipe, qui
> reste à préciser.

## Vue d'ensemble

| Phase | Objectif | Réseau | Utilisateurs |
|---|---|---|---|
| 0 — Cadrage | Trancher les décisions bloquantes | — | — |
| 1 — Preuve de concept | Valider chaque brique technique risquée | Testnet | Équipe |
| 2 — MVP pilote | Faire vivre CU1, CU2 et CU3 de bout en bout | Testnet, puis L2 réel | 1 à 3 revendeurs pilotes |
| 3 — Mise en production | Sécuriser et ouvrir au public, gratuitement | L2 réel | Public |
| 4 — Extension | Plus de revendeurs, coopération formalisée, modèle économique | L2 réel | Public |

## Phase 0 — Cadrage

**Objectif** : prendre les décisions sans lesquelles le code devrait être réécrit.

**Décisions à prendre**
- [x] **Réseau L2** : Arbitrum One (piletechnologique.md §2.1).
- [x] **Évolutivité du contrat** : par défaut, proxy UUPS avec timelock et multisignature,
  gelé après audit (§2.2). À reconfirmer avant le premier déploiement réel, car il ne peut
  pas être changé ensuite.
- [x] **Revendeurs agréés, version pilote** : par défaut, liste blanche gérée par
  l'éditeur, en attendant un dispositif d'agrément (mission.md §9).
- [x] **Déclaration de vol** : par défaut, immédiate par le détenteur du jeton ; validation
  par dépôt de plainte à réexaminer en phase 4.
- [x] **Pays pilote** : Côte d'Ivoire.
- [ ] **Cadre légal** : analyse préparatoire faite ([cadrelegal.md](cadrelegal.md)) ;
  validation par un juriste et dossier ARTCI à mener (cadrelegal.md §7).
- [ ] **Revendeurs pilotes** identifiés.

**Jalon 0** : toutes les décisions ci-dessus sont reportées dans mission.md ou
piletechnologique.md avec le statut DÉCIDÉ.

## Phase 1 — Preuve de concept technique (testnet)

**Objectif** : valider isolément les briques risquées, sans interface soignée.

**Livrables**
- [ ] **Contrat du registre** : ERC-721 avec CID, HMAC, revendeur émetteur, statut, rôle
  `REVENDEUR` et unicité par HMAC ; tests Foundry, y compris fuzzing.
- [ ] **Attestation** : création d'un SD-JWT signé par le revendeur, divulgation sélective
  d'un champ, vérification par un tiers.
- [ ] **Chiffrement** : AES-256-GCM et HPKE pour deux destinataires (propriétaire,
  revendeur), puis ré-enveloppement pour un nouveau propriétaire.
- [ ] **IPFS** : dépôt chez deux fournisseurs d'épinglage, lecture par CID.
- [ ] **Service de consultation** : HMAC de l'IMEI calculé par un KMS sans que le service
  voie jamais le pepper, avec validation du format de l'IMEI.
- [ ] **Portefeuille** : compte ERC-4337 signé par passkey sur un vrai téléphone, opération
  sponsorisée par un paymaster.
- [ ] **Script de bout en bout** : émission, preuve de possession, transfert, déclaration de
  vol et consultation du statut.

**Jalon 1**
- Le script de bout en bout passe sur le testnet.
- Le coût réel d'une émission et d'un transfert est mesuré et reporté dans l'arbitrage n°4.
- Le choix par défaut Safe + Pimlico est confirmé ou remplacé, au vu des coûts mesurés (§3).

## Phase 2 — MVP pilote

**Objectif** : de vrais revendeurs émettent des jetons pour de vrais téléphones, et de vrais
propriétaires s'en servent.

**Livrables**
- [ ] **Application revendeur (web)** : saisie de la vente, signature, chiffrement dans le
  navigateur, émission du jeton (vue « Émission »).
- [ ] **Application propriétaire (Flutter)** : création du portefeuille, réception du jeton,
  preuve de possession par QR code (CU1), cession (CU2), déclaration de vol (CU3).
- [ ] **Vérification par l'acquéreur** : consultation par IMEI et vérification de la preuve
  de possession, dans l'application propriétaire.
- [ ] **API backend et indexeur** : dépôt IPFS, indexation des événements, base d'index
  reconstructible depuis la chaîne.
- [ ] **Règles de sponsoring** du paymaster : émission réservée aux revendeurs autorisés,
  limites par jeton et par période.
- [ ] **Service de consultation** : limitation de débit, journal d'audit.
- [ ] **Récupération de compte** 2 sur 3 (arbitrage n°2).
- [ ] Bascule du testnet vers le L2 réel pour les revendeurs pilotes, en accès restreint.

**Jalon 2**
- Au moins une cession réelle (CU2) et une déclaration de vol de test (CU3) ont été menées
  avec un revendeur pilote.
- Les retours des revendeurs et des propriétaires sont recueillis. La cryptographie doit
  rester invisible pour eux (principe « simplicité »).

## Phase 3 — Sécurisation et mise en production

**Objectif** : ouvrir au public, gratuitement, avec un niveau de sécurité de production.

**Livrables**
- [ ] **Audit externe** du contrat du registre et du paymaster.
- [ ] **Test d'intrusion** de l'API, du service de consultation et des applications.
- [ ] **Procédure de rotation du pepper** conçue et testée (piletechnologique.md §5.1).
- [ ] **Supervision** : solde du paymaster avec alerte avant épuisement, disponibilité du
  service de consultation, tentatives d'énumération d'IMEI.
- [ ] **Mode de repli testé** : paymaster arrêté, le propriétaire peut encore transférer son
  jeton en payant lui-même le gas.
- [ ] **Documentation publique** : comment vérifier un téléphone, comment déclarer un vol.
- [ ] **Formalités ARTCI** accomplies (déclaration ou autorisation, transferts hors
  CEDEAO) avant toute ouverture au public.
- [ ] Publication sur les magasins d'applications.

**Jalon 3** : audit sans point critique ouvert, mode de repli démontré, application publiée.

## Phase 4 — Extension

- [ ] **Dispositif d'agrément des revendeurs** au-delà de la liste blanche pilote.
- [ ] **Gel des mises à jour du contrat** une fois audité et stabilisé (mission 6).
- [ ] **Coopération formalisée avec les forces de l'ordre / PLCC** : procédure de
  transmission des éléments de traçage (CU3) et d'identification du revendeur émetteur.
- [ ] **Partenariat ARTCI / opérateurs** : croiser la consultation de statut avec la liste
  noire IMEI de la GSMA (cadrelegal.md §4).
- [ ] **Intégration FNE** pour préremplir l'attestation, si la DGI propose une API
  (cadrelegal.md §3).
- [ ] **Modèle économique après la phase gratuite** : abonnement revendeur ou prix par
  émission (arbitrage n°4).
- [ ] **Accès au service de consultation** : public ou réservé aux comptes vérifiés, selon
  les abus constatés (mission.md §9).

## Plus tard (hors périmètre actuel)

- Preuves à divulgation nulle de connaissance (ex. « acheté il y a moins de 12 mois »).
- Traitement des réclamations SAV.
- Place de marché ou paiement.
