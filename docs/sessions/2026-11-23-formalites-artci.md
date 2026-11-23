# 2026-11-23 — Formalités légales du pilote en Côte d'Ivoire : dossier ARTCI (jalon 1 → 2)

## Bilan

**Fait** (voir l'historique git du 2026-11-23, préfixe `session : formalités ARTCI`)

**Sources lues.**
- Loi n° 2013-450 : deux versions **non officielles**, un texte français par chapitres et une
  traduction anglaise intégrale, concordantes sur les articles utilisés. Le PDF du Journal
  officiel est une image, non lue.
- ARTCI : notice de la demande de transfert (2015), formulaires de demande d'autorisation et
  de transfert hors CEDEAO (texte extrait), communiqué du fichier national des correspondants
  (6 janvier 2026), plateforme **CERTINUM** (lancée le 2 juillet 2026).
- Non lus (PDF en image ou introuvables) : décret n° 2015-79, arrêtés sur le correspondant
  (2014 et n° 0099/MTND/CAB du 16 août 2024), décisions n° 2017-0354 et n° 2025-1332. Ils sont
  renvoyés au juriste.

**Constats qui changent l'analyse de [cadrelegal-ci.md](../recherche/cadrelegal-ci.md).**
- La publication sur la chaîne et IPFS est un transfert vers un pays tiers : il faut une
  **autorisation préalable** (art. 7 et 26). La désignation d'un correspondant ne dispense
  pas de cette autorisation (art. 6).
- L'IMEI pourrait être un « identifiant de même nature » qu'un numéro de téléphone (art. 7) :
  incertain. Un numéro de téléphone utilisé par le service de récupération y entre à coup
  sûr.
- L'exception « exécution d'un contrat » de l'art. 14 suppose un responsable « dûment
  autorisé ». La loi ne connaît pas l'intérêt légitime.
- Le formulaire de transfert prévoit des dérogations, dont l'exécution d'un contrat avec
  l'intéressé. Il demande aussi comment le consentement au transfert a été recueilli.
- Le silence de l'ARTCI vaut **rejet** au bout d'un mois, prorogeable d'un mois (art. 11).
- Le signataire doit être **de nationalité ivoirienne** (notice ARTCI). Il faut une personne
  morale (RCCM, NCC) ou un représentant (art. 9).
- La loi n'impose pas d'analyse d'impact. Elle est proposée en annexe volontaire.

**Livrables.**
- [donnees-personnelles-ci.md](../recherche/donnees-personnelles-ci.md) :
  - textes et état des sources ;
  - rôles des acteurs ;
  - inventaire des traitements T1 à T9 : finalités, personnes, données, destinataires,
    durées, lieux, responsables et sous-traitants ;
  - qualification des données publiées (adresses, HMAC, statut, enveloppes, gardiens) ;
  - droits des personnes face à l'immuabilité ;
  - régime de formalités.
- [dossier-artci.md](../recherche/dossier-artci.md) :
  - voie de dépôt (CERTINUM, demande d'avis préalable) ;
  - 14 pièces ;
  - trame des rubriques de la demande d'autorisation ;
  - destinataires et fondement du transfert ;
  - **16 questions au juriste** ;
  - analyse d'impact (11 risques) ;
  - étapes jusqu'aux données réelles.
- [cadrelegal-ci.md](../recherche/cadrelegal-ci.md) : renvoi en § 2, actions du § 7 mises à
  jour.

**Décisions**
- [0016](../decisions/0016-donnees-personnelles-du-pilote.md) créé : **Proposé**, à valider
  par le juriste. Choix de l'utilisateur :
  - **base légale** : exécution du service (CGU), avec une **acceptation expresse** (case non
    pré-cochée) de la publication irréversible et du transfert ; consentement réservé au
    facultatif. Recommandé, retenu ;
  - **hébergement** : **cloud hors CEDEAO** avec autorisation de l'ARTCI. La recommandation
    était la Côte d'Ivoire pour les services qui voient des données en clair. Conditions :
    coffre géré non exportable, région à protection équivalente (Union européenne de
    préférence), contrat ;
  - **durées** : journaux **3 ans glissants** (recommandé : 12 mois), à justifier par les
    enquêtes de vol ; IP en mémoire seulement ; jetons d'API 12 mois ; données du service de
    récupération 30 jours après son retrait ; revendeurs contrat + 5 ans ; chaîne
    permanente, rendue inexploitable par la destruction du pepper en fin de service ;
  - **correspondant** : **externe, établi en Côte d'Ivoire**, inscrit au fichier national
    avant le dépôt. Recommandé, retenu.
- Index des décisions : 0016 ajouté. Questions ouvertes « hébergement » et « base légale »
  retirées. Renvois ajoutés dans [0008](../decisions/0008-services-et-applications.md) et
  [0013](../decisions/0013-service-de-consultation.md).

**Sujets apparus et reportés**
- **KEM hybride** (ML-KEM-768 + X25519) des enveloppes : condition avant toute donnée réelle
  (0016 § 6, risque R5).
- **Données réelles sur le testnet ?** La roadmap prévoit au pilote « testnet, puis Arbitrum
  One ». Il faut trancher si des données réelles iront sur Arbitrum Sepolia : le dossier
  devrait alors le nommer.
- Choix du fournisseur cloud, de la région et du coffre de production (avec 0013).
- Modalités de vérification du service de récupération : un numéro de téléphone déclenche
  l'art. 7.
- Recensement des sous-traitants des applications (RPC, notifications, SMS) avec 0008.
- Piste contre la corrélation des téléphones d'un même propriétaire : un compte par
  téléphone (risque R1).
- Procédure de destruction du pepper en fin de service, avec la rotation du pepper.
- Restent des sessions précédentes :
  - acceptation de 0005 ;
  - déclaration de vol pendant le délai de garde ;
  - bundler public, service de sponsoring, coffre de production, indexeur ;
  - cession de l'attestation ;
  - preuve ERC-6492 par `eth_call`, vraie passkey ;
  - second fournisseur d'épinglage, `vct` définitif, licence du code ;
  - procédure de signature de la Safe ;
  - modèle C4 (Safe de l'éditeur, timelock, gardiens).

**Jalon 1 → 2** : le dossier est prêt à être confié au juriste et au correspondant. Il
reste :
- des actions hors dépôt de code : statut de l'éditeur, signataire ivoirien, juriste,
  correspondant, demande d'avis, hébergeur, dépôt sur CERTINUM, autorisation ;
- l'acceptation de 0005 ;
- le KEM hybride.

## Prompt de passation

```text
Sujet : chiffrement post-quantique des attestations — KEM hybride (ML-KEM-768 + X25519)
pour les enveloppes HPKE publiées sur IPFS, condition avant toute donnée réelle (0016 § 6,
risque R5 de l'analyse d'impact, conséquence de 0006).

Contexte : toutes les briques de la phase 1 sont démontrées sur Arbitrum Sepolia. Le dossier
ARTCI est préparé (docs/recherche/donnees-personnelles-ci.md, docs/recherche/dossier-artci.md).
La décision 0016 (Proposé) retient : exécution du service avec acceptation expresse, cloud
hors CEDEAO, journaux 3 ans, correspondant externe. Les enveloppes d'attestation sont
publiques et permanentes : un chiffrement X25519 seul est exposé au « stocker maintenant,
déchiffrer plus tard ». Voir docs/sessions/2026-11-23-formalites-artci.md.

À lire d'abord :
- CLAUDE.md et constitutions/ (art. 7 règles 1 et 2 ; pile technologique : chiffrement des
  attestations, sauvegarde de la clé) ;
- docs/decisions/0006 (format de l'enveloppe, bibliothèque hpke, conséquences) et 0015
  (graine X25519 partagée par Shamir, parts scellées par HPKE) ;
- docs/decisions/0016 § 6 et docs/recherche/dossier-artci.md § 6 (risque R5) ;
- attestation/src/enveloppe.ts, attestation/src/sauvegarde.ts et leurs tests.

Contraintes :
- bibliothèques auditées et standards ouverts (règle de choix n° 2) ; pas de cryptographie
  maison ;
- l'éditeur ne détient aucune clé de déchiffrement (art. 7 règle 2) ;
- format JWE en sérialisation JSON conservé ; enveloppe d'un seul bloc IPFS (taille à
  mesurer) ;
- compatibilité de la récupération (0015) : la clé du propriétaire doit rester dérivable
  d'une graine sauvegardée par les gardiens ;
- données fictives seulement (art. 7 règle 7).

Objectif et livrables :
- état de l'art daté : RFC et brouillons (HPKE PQ / X-Wing, ML-KEM FIPS 203, JOSE HPKE),
  bibliothèques TypeScript disponibles et leurs audits ;
- choix proposé dans un dossier de décision (ou complément de 0006) : KEM, dérivation de la
  clé depuis la graine, taille des enveloppes, migration des enveloppes de test ;
- preuve de concept : chiffrement et déchiffrement par le propriétaire et le revendeur,
  vecteurs des normes, récupération par les gardiens inchangée, coût et taille mesurés ;
- scénario de bout en bout rejoué si l'enveloppe change.

Points à trancher pendant la session :
- X-Wing, ou combinaison HPKE ML-KEM-768 + X25519 ;
- bibliothèque (noble-post-quantum, autre) ;
- passage aux nouvelles enveloppes : tout de suite, ou à partir du pilote.

Hors sujet : formalités ARTCI (dossier prêt, démarches hors dépôt de code), acceptation de
0005, contrat du registre, applications.

Fin de session : bilan et prompt de passation dans docs/sessions/ (article 11).
```
