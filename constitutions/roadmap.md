# Roadmap

> Fait partie de la constitution ([mission.md](mission.md)). Fixe l'ordre des phases et
> les conditions de passage. Le suivi des tâches se fait ailleurs.

| Phase | Objectif | Réseau | Utilisateurs | Données |
|---|---|---|---|---|
| **0 — Cadrage** | Trancher ce qui obligerait à réécrire le code | — | — | — |
| **1 — Preuve de concept** | Valider chaque brique technique risquée | Testnet | Équipe | Fictives |
| **2 — Pilote** | Faire vivre CU1, CU2 et CU3 de bout en bout | Testnet, puis Arbitrum One | Revendeurs pilotes | Réelles |
| **3 — Production** | Sécuriser et ouvrir au public, gratuitement | Arbitrum One | Public | Réelles |
| **4 — Extension** | Élargir, formaliser les coopérations, définir le modèle économique | Arbitrum One | Public | Réelles |

## Conditions de passage

**Jalon 0 → 1**
- Dossiers [0005](../docs/decisions/0005-contrat-du-registre.md) à
  [0008](../docs/decisions/0008-services-et-applications.md) suffisamment stables pour
  démarrer (ils peuvent rester « Proposé »).

**Jalon 1 → 2**
- Un scénario de bout en bout (émission, preuve de possession, transfert, déclaration de
  vol, consultation) passe sur le testnet.
- Le coût réel des opérations est mesuré.
- Le dossier [0005](../docs/decisions/0005-contrat-du-registre.md) est **accepté** avant
  tout déploiement sur Arbitrum One.
- Les **formalités légales** sont accomplies (article 7, règle 7).

**Jalon 2 → 3**
- Au moins une cession réelle et une déclaration de vol de test réussies avec un revendeur
  pilote.
- Audit externe du contrat et du paymaster sans point critique ouvert ; test d'intrusion
  des services.
- Mode de repli démontré : sans paymaster, un propriétaire peut encore transférer son
  jeton.

**Phase 4 — engagements**
- **Gel des mises à jour du contrat** (article 4, mission 6).
- Instruction des questions ouvertes : agrément des revendeurs, validation des
  déclarations de vol, coopération avec la PLCC, modèle économique.

## Hors roadmap

Preuves ZK, SAV, place de marché : hors périmètre (article 8).
