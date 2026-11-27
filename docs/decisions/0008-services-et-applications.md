# 0008 — Services et applications

- **Statut** : Proposé
- **Date** : 2026-11-09 ; révisé le 2026-11-27 par [0023](0023-modele-c4-et-mvp.md)
- **Constitution** : aucun article modifié

## Contexte

Les conteneurs du modèle C4 ([workspace.dsl](../../architechtures/workspace.dsl)) doivent
recevoir une technologie. Choix guidés par la cohérence de la pile et les outils déjà
maîtrisés par l'équipe.

## Décision proposée

| Conteneur | Technologie | Raison |
|---|---|---|
| Passerelle de l'éditeur (dépôt IPFS, relais et bundler) et services | **TypeScript sur Node.js**, **viem** | Même pile que les services construits en phase 1 (consultation, sponsoring, veilleur) |
| ~~Base d'index~~ | ~~PostgreSQL~~ | Retirée du MVP (0013, 0023) : le registre donne `jetonParHmac` ; à réintroduire si la latence gêne |
| Application propriétaire | **Flutter** (Android, iOS) | Une seule base de code ; accès à l'enclave sécurisée, à la caméra (QR codes) et à la biométrie |
| Application revendeur | **Web, Next.js** | Utilisée au comptoir sur ordinateur ou tablette ; chiffrement dans le navigateur |

**Révision du 2026-11-27** ([0023](0023-modele-c4-et-mvp.md)) :
- l'API devient la **passerelle de l'éditeur** : dépôt des attestations chiffrées, relais
  et bundler. Les règles de sponsoring sont dans le service de sponsoring (0021) ;
- le **gardien de récupération** est un service à part (0015) ;
- les applications **Flutter** et **Next.js** sont confirmées par l'utilisateur pour le
  MVP. L'acceptation attend l'inventaire des bibliothèques cryptographiques auditées en
  Dart.

Les deux paragraphes qui suivent sont ceux du 2026-11-09.

**Rôle de l'API** : dépôt et lecture des attestations chiffrées sur IPFS, indexation des
événements du contrat, règles de sponsoring du paymaster. Elle ne manipule que des données
chiffrées et ne peut rien déchiffrer.

**Rôle de la base d'index** : c'est un **cache** de `HMAC → identifiant du jeton → statut`,
alimenté par les événements du contrat. La blockchain reste la source de vérité, et l'index
peut être entièrement reconstruit à partir de la chaîne.

L'application propriétaire sert aussi d'application de vérification pour l'acquéreur
(CU1, CU2).

## Conséquences

- Hébergement de l'API, du service de consultation et du coffre : cloud hors CEDEAO, avec
  autorisation de l'ARTCI, proposé en [0016](0016-donnees-personnelles-du-pilote.md).
