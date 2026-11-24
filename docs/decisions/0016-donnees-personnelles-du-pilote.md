# 0016 — Données personnelles du pilote : base légale, hébergement, conservation, correspondant

- **Statut** : Proposé — choix retenus par l'utilisateur le 2026-11-23, à valider par le
  juriste ivoirien puis par l'ARTCI
- **Date** : 2026-11-23
- **Constitution** : aucun article modifié (met en œuvre l'art. 6, protection des données dès
  la conception, et l'art. 7 règles 1, 2 et 7 ; condition du jalon 1 → 2 de la
  [roadmap](../../constitutions/roadmap.md))

## Contexte

Aucune donnée personnelle réelle ne peut être traitée avant les formalités légales (art. 7
règle 7). En Côte d'Ivoire, la loi n° 2013-450 les confie à l'ARTCI. Deux questions ouvertes
de l'[index](README.md) bloquaient le dossier : la **base légale** et l'**hébergement** des
services centralisés. S'y ajoutaient les **durées de conservation** et le **correspondant**.

L'analyse figure dans [donnees-personnelles-ci.md](../recherche/donnees-personnelles-ci.md)
(inventaire T1 à T9, qualification de la blockchain et d'IPFS) et la trame du dossier dans
[dossier-artci.md](../recherche/dossier-artci.md). Constats qui fondent la décision :
- adresses, HMAC, statuts et enveloppes chiffrées sont des données personnelles
  (pseudonymisées ou chiffrées), au sens large de l'art. 1 ;
- leur publication sur une chaîne et sur IPFS vaut **transfert vers un pays tiers** (hors
  CEDEAO) : **autorisation préalable** (art. 7 et 26), que la désignation d'un correspondant
  ne dispense pas (art. 6) ;
- le retrait d'un consentement ouvre droit à l'effacement (art. 33), impossible sur la chaîne ;
- la loi ne fixe pas de durées : l'ARTCI les arrête par traitement (art. 43) ;
- l'ARTCI ne répond pas dans le délai d'un mois (prorogeable d'un mois) : rejet (art. 11).

## Décision

### 1. Rôles et formalités

- L'**éditeur** est responsable des traitements du système (T1, T3 à T9). Le **revendeur** est
  responsable des données de la vente et de sa copie de l'attestation (T2) ; responsabilité
  conjointe de l'émission à confirmer.
- Formalités visées : **mise en conformité** (dossier global, ou autorisations) et
  **autorisation de transfert hors CEDEAO**, par CERTINUM. Une **demande d'avis** sur la
  blockchain et IPFS les précède.
- Toutes les données publiées sont traitées **comme des données personnelles**. La thèse
  contraire n'est soutenue que dans la demande d'avis.

### 2. Base légale : exécution du service, avec acceptation expresse

- **Exécution du contrat** (art. 14), c'est-à-dire des CGU acceptées par le propriétaire, le
  revendeur et le gardien, pour tous les traitements nécessaires au service : registre,
  attestation, consultation, comptes, récupération, revendeurs, assistance. Les journaux de
  sécurité s'y rattachent (la loi ne connaît pas l'intérêt légitime).
- À la création du compte, **case non pré-cochée** et notice : l'utilisateur accepte
  expressément que des données pseudonymisées ou chiffrées soient **publiées pour toujours,
  dans le monde entier**, hors CEDEAO, et ne pourront pas être effacées. Cette acceptation
  est une condition du service, pas une base retirable. Elle répond aussi à la rubrique
  « consentement » du formulaire de transfert.
- **Consentement** distinct et retirable pour le facultatif seulement : numéro de plainte
  conservé dans l'application ; acceptation par un proche du rôle de gardien.
- Le revendeur informe l'acheteur au comptoir (modèle fourni par l'éditeur).

### 3. Hébergement : cloud hors CEDEAO, avec autorisation de l'ARTCI

Les services centralisés (consultation et HMAC, coffre du pepper, service de récupération,
API, base d'index, nœud IPFS, relais et bundler) sont hébergés chez un **fournisseur cloud
hors CEDEAO**, déclaré comme sous-traitant dans la demande de transfert. Des autorisations
de l'ARTCI pour un hébergement AWS sont relevées dans
[cadrelegal-ci.md](../recherche/cadrelegal-ci.md) § 2 (précédent non revérifié le 2026-11-23).

Conditions :
- **coffre géré non exportable** (KMS ou HSM cloud) pour le pepper et la clé du service de
  récupération ; l'IMEI ne fait que transiter en mémoire ;
- **région** dans un pays doté d'une autorité de protection et d'un niveau au moins
  équivalent (une région de l'Union européenne est la plus simple à défendre) ;
- contrat avec clauses de confidentialité, sécurité, audit et destruction, jointes au dossier ;
- fournisseur, région et coffre : à choisir avec le **coffre de production** de
  [0013](0013-service-de-consultation.md).

### 4. Durées de conservation

| Données | Durée |
|---|---|
| Données publiées sur la chaîne (T1) | Permanentes par construction ; rendues inexploitables en fin de service par la **destruction du pepper** |
| Enveloppes d'attestation épinglées par l'éditeur | Tant que le jeton existe ; désépinglage sur demande du propriétaire ou à la destruction du jeton |
| Copie de l'attestation chez le revendeur | Selon ses obligations comptables (10 ans, OHADA, à confirmer) : responsabilité du revendeur |
| Journaux d'audit (consultation, émission, récupération) | **3 ans glissants**, puis suppression |
| Adresses IP (limitation de débit, bundler, relais) | En mémoire seulement, quelques minutes ; jamais journalisées |
| Jetons d'API des revendeurs | Validité de 12 mois ; empreinte supprimée à l'expiration ou à la révocation |
| Données du service de récupération (part scellée, éléments de vérification) | Tant qu'il est gardien du compte ; supprimées 30 jours après son retrait |
| Revendeurs (interlocuteurs, contrat) | Durée du contrat + 5 ans |
| Assistance et demandes de droits | 3 ans après la clôture |

Les 3 ans des journaux dépassent la fourchette usuelle (6 mois à 1 an, CNIL) : ils sont
justifiés par les enquêtes de vol, dont le délai de prescription des délits est à confirmer
par le juriste. Les journaux ne contiennent ni IMEI ni adresse IP.

### 5. Correspondant : externe, établi en Côte d'Ivoire

- Cabinet ou consultant ivoirien répondant au profil de l'arrêté n° 0099/MTND/CAB du
  16 août 2024, désigné par l'éditeur et inscrit au fichier national des correspondants
  **avant le dépôt** du dossier.
- Missions (art. 12) : liste des traitements, accessible sur demande ; contact de l'ARTCI et
  des personnes ; suivi du rapport annuel de sécurité (art. 42).
- Il ne dispense d'aucune formalité ici (transfert vers un pays tiers, art. 6).

### 6. Conditions avant toute donnée réelle

1. Autorisation(s) de l'ARTCI notifiée(s).
2. Correspondant inscrit ; juriste consulté sur les questions de
   [dossier-artci.md](../recherche/dossier-artci.md#5-questions-au-juriste).
3. Décision sur le **KEM hybride** des enveloppes ([0006](0006-attestation.md), risque R5) :
   instruite par [0017](0017-chiffrement-post-quantique.md) (Proposé), remplie à son
   acceptation.
4. CGU, notice, case d'acceptation, procédure des droits, contrats des sous-traitants et des
   revendeurs.
5. Le **numéro de plainte** ne va jamais sur la chaîne (art. 7 règle 1).

## Options écartées

**Base légale**
- **Consentement pour tout** : son retrait (art. 33) ouvrirait un droit à l'effacement que la
  chaîne ne peut pas satisfaire.
- **Contrat seul, sans acceptation expresse** : affaiblit la demande de transfert, qui
  demande comment l'accord de la personne a été recueilli.

**Hébergement**
- **Côte d'Ivoire pour les services qui voient des données en clair** (recommandé, écarté
  par l'utilisateur) : l'IMEI et les identités ne seraient pas sortis de la CEDEAO, au prix
  d'un HSM matériel et d'un centre de données local à exploiter.
- **Tout en CEDEAO** : offre cloud et HSM plus restreinte, sans éviter l'autorisation de
  transfert qu'imposent déjà la chaîne et IPFS.

**Durées des journaux**
- **12 mois** (recommandé) et **6 mois** : écartés par l'utilisateur au profit d'un recul de
  3 ans pour les enquêtes de vol.

**Correspondant**
- **Interne** : qualifications exigées par l'arrêté non connues, indépendance plus difficile.
- **Aucun au pilote** : l'ARTCI constitue depuis 2026 un fichier national ; désigner plus
  tard n'aurait rien économisé.

**Formalités**
- **Ne rien déclarer** au motif que les données publiées ne sont pas personnelles : la
  qualification des adresses rend ce pari trop risqué ; il ne sert que d'argument de la
  demande d'avis.

## Conséquences

- L'IMEI saisi et les éléments de vérification de la récupération sont traités hors CEDEAO.
  Compensations : coffre non exportable, mémoire seulement pour l'IMEI, région à protection
  équivalente, contrat. C'est un risque de l'analyse d'impact (R4).
- Les journaux conservés 3 ans sont une cible plus durable (R8) ; ils ne contiennent que des
  HMAC.
- L'éditeur doit disposer d'une **personne morale** (RCCM, NCC) ou d'un représentant en Côte
  d'Ivoire, et d'un signataire **de nationalité ivoirienne** (notice ARTCI) : à vérifier.
- Le jalon 1 → 2 dépend désormais d'un délai administratif (un à deux mois après dépôt,
  rejet en cas de silence) et des étapes de [dossier-artci.md](../recherche/dossier-artci.md#7-étapes-jusquaux-données-réelles).
- Chaque modification d'un traitement autorisé (nouveau sous-traitant, nouvelle donnée) se
  déclare à l'ARTCI.
- Ce dossier passera **Accepté** après l'avis du juriste ; l'autorisation de l'ARTCI sera
  consignée ici.

## Sources

Voir [donnees-personnelles-ci.md](../recherche/donnees-personnelles-ci.md#sources) et
[dossier-artci.md](../recherche/dossier-artci.md#sources).
