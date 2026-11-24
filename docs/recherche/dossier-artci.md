# Dossier ARTCI du pilote — trame, pièces, analyse d'impact, questions au juriste

> Note de recherche. Met en œuvre la décision
> [0016](../decisions/0016-donnees-personnelles-du-pilote.md) à partir de l'inventaire de
> [donnees-personnelles-ci.md](donnees-personnelles-ci.md). Condition du jalon 1 → 2
> ([roadmap](../../constitutions/roadmap.md), art. 7 règle 7).
>
> **Ce n'est pas un avis d'avocat.** Trame à compléter et à valider par le juriste ivoirien
> et le correspondant ; les points incertains sont signalés **[juriste]**.

## 1. Voie de dépôt

- **Plateforme CERTINUM** (certinumapdp.ci), lancée le 2 juillet 2026 : dépôt et suivi en
  ligne, paiement en ligne. Elle distingue :
  - la **mise en conformité**, dossier global d'une entité qui traite des données pour
    plusieurs finalités, sanctionnée par un label valable un an ;
  - l'**autorisation ponctuelle**, pour une seule finalité ;
  - le **transfert hors CEDEAO**, autorisation spécifique, indépendante de la mise en
    conformité.
- Le pilote a plusieurs finalités (T1 à T9) : **mise en conformité + transfert hors CEDEAO**
  paraît la bonne combinaison **[juriste]**.
- Voie classique, toujours valable : formulaires PDF de l'ARTCI, adressés au Président du
  Conseil de régulation (ARTCI, Marcory Anoumanbo, BP 2203 Abidjan 18), par courrier ou tout
  moyen contre accusé de réception (art. 10).
- **Frais** : non trouvés (seul le tarif de la vidéosurveillance est publié) **[juriste]**.
- **Délai** : un mois, prorogeable d'un mois ; **le silence vaut rejet** (art. 11). Relancer
  avant l'échéance.
- **Avant le dépôt** : une **demande d'avis** (art. 9 et 47) sur la qualification de la
  blockchain publique et d'IPFS. Elle évite un rejet sur le point le plus nouveau du dossier.

## 2. Pièces

| N° | Pièce | Source ou état |
|---|---|---|
| 1 | Formulaire (ou saisie CERTINUM) de demande d'autorisation, un par traitement ou dossier global | § 3 ci-dessous |
| 2 | Formulaire de transfert hors CEDEAO, **un par destinataire** | § 4 |
| 3 | Statuts, RCCM, numéro de compte contribuable (NCC) de l'éditeur ; à défaut d'établissement en Côte d'Ivoire, mandat de son représentant (art. 9) | **À créer ou à confirmer** |
| 4 | Pièce d'identité du représentant légal signataire, **de nationalité ivoirienne** (notice ARTCI) | Exigence de la notice, sans article de la loi trouvé **[juriste]** |
| 5 | Désignation du correspondant et preuve de son inscription au fichier national | Décision 0016 |
| 6 | Description du système : contexte, conteneurs et flux ([workspace.dsl](../../architechtures/workspace.dsl)), données publiées et non publiées | À rédiger d'après l'inventaire |
| 7 | Analyse d'impact | § 6, à compléter |
| 8 | Politique de sécurité : réponses aux 34 questions de la rubrique 9 du formulaire, mesures de l'art. 41 | À rédiger avec l'hébergeur |
| 9 | Grille des durées de conservation | Décision 0016 |
| 10 | Conditions générales d'utilisation, notice d'information (art. 28), texte de la case d'acceptation | À rédiger (applications, 0008) |
| 11 | Procédure d'exercice des droits (art. 29 à 38), service chargé des réponses | À rédiger |
| 12 | Contrats avec les sous-traitants (hébergeur cloud, coffre, épinglage IPFS, RPC) et leurs clauses de protection | Exigées en annexe par la rubrique VI.3 du formulaire de transfert |
| 13 | Modèle de contrat avec les revendeurs pilotes : rôles, information des acheteurs, formalités propres du revendeur | À rédiger |
| 14 | Preuve du paiement des frais | Montant inconnu |

## 3. Demande d'autorisation : trame des rubriques

Rubriques du formulaire ARTCI de demande d'autorisation préalable, avec la réponse proposée.

| Rubrique | Réponse proposée |
|---|---|
| Déclarant | Éditeur (personne morale) ; représentant légal ; contact |
| Service chargé de la mise en œuvre ; sous-traitants | Équipe technique de l'éditeur ; hébergeur cloud, coffre, épinglage IPFS |
| Finalité | Identité numérique vérifiable des téléphones reconditionnés : émission d'un jeton lié à l'attestation d'achat, preuve de possession, cession, déclaration de vol et consultation de statut |
| Fondement juridique | Exécution du service souscrit (CGU), avec acceptation expresse de la publication et du transfert ; consentement pour les traitements facultatifs (0016) |
| Personnes concernées | Clients (propriétaires, acquéreurs), revendeurs, proches désignés comme gardiens |
| Consentement recueilli ? | Oui, pour la publication et le transfert : case non pré-cochée et CGU |
| Technologies particulières | Blockchain publique, IPFS, chiffrement de bout en bout, pseudonymisation par HMAC à clé secrète. Pas de géolocalisation, ni de biométrie traitée par l'éditeur : la biométrie déverrouille la passkey **sur l'appareil**, rien ne sort **[juriste : à le dire explicitement]** |
| Données traitées | Inventaire T1 à T9 |
| Transfert hors CEDEAO | Oui : annexe transfert (§ 4) |
| Interconnexions | Aucune avec d'autres fichiers. Lecture du registre public seulement. Croisement avec la base GSMA : phase 4, hors dossier |
| Droit d'accès : information, service | Mentions dans l'application et sur le site ; adresse dédiée du correspondant |
| Sécurité (34 questions) | Points forts à mettre en avant : pepper et clés dans un coffre non exportable ; aucune clé de déchiffrement chez l'éditeur ; attestations chiffrées AES-256-GCM + HPKE ; TLS ; journaux sans IMEI ni IP ; environnements séparés ; **données fictives seulement en développement et en test** (question 14, déjà la règle 7) ; suppression automatique en fin de durée (questions 28 à 30, sauf chaîne : voir analyse d'impact) |

## 4. Transfert hors CEDEAO

**Destinataires** (un formulaire chacun) :

| Destinataire | Type | Données | Pays |
|---|---|---|---|
| Réseau Arbitrum One (séquenceur, nœuds, lecteurs) | Catégorie « réseau public » **[juriste]** | T1 | Monde entier |
| Réseau IPFS public | Idem | Enveloppes chiffrées (T2) | Monde entier |
| Hébergeur cloud de l'éditeur | Sous-traitant | T3 à T7, T9 | Pays de la région choisie (0016) |
| Fournisseur du coffre (KMS ou HSM géré) | Sous-traitant | Pepper, clé du service de récupération (jamais exportés) | Idem |
| Service d'épinglage IPFS | Sous-traitant | Enveloppes chiffrées | Selon le fournisseur |
| Fournisseur RPC, bundler public, notifications | Sous-traitants éventuels | Adresses, opérations, IP | À recenser avec 0008 |

**Fondement** (rubrique VI) : « transfert nécessaire à l'exécution d'un contrat entre le
responsable du traitement et l'intéressé » pour la chaîne et IPFS ; pour les sous-traitants,
garanties contractuelles (VI.3, clauses en annexe) et, si possible, pays doté d'une autorité
de contrôle (question du formulaire).

**Sécurité des transferts** (rubrique VII) : rien n'est publié en clair ; HMAC à clé secrète ;
chiffrement des attestations ; TLS vers les sous-traitants ; clés non exportables ; clauses de
confidentialité, d'audit et de destruction.

## 5. Questions au juriste

1. **IMEI** : est-il un « identifiant de même nature » qu'un numéro de téléphone (art. 7, c) ?
2. **Statut « volé »** publié par la victime : donnée « relative aux infractions » (art. 7, b) ?
   Et le numéro de plainte conservé par le propriétaire ?
3. **Blockchain et IPFS** : la qualification de transfert vers un pays tiers est-elle la bonne ?
   Comment remplir « un formulaire par destinataire » pour un réseau public ? Faut-il d'abord
   une demande d'avis ?
4. **Dérogations** de la rubrique VI du formulaire (exécution d'un contrat) : sur quel texte
   reposent-elles, l'art. 26 n'en prévoyant pas ?
5. **Art. 14** : l'exception « exécution d'un contrat » exige un responsable « dûment
   autorisé ». Confirme-t-on que l'autorisation de l'ARTCI suffit ? L'acceptation expresse
   prévue en 0016 est-elle bien analysée comme une modalité du contrat, et non comme un
   consentement retirable (art. 33) ?
6. **Base légale des journaux** : la loi ne connaît pas l'« intérêt légitime ». La sécurité du
   service (limitation de débit, détection d'énumération) relève-t-elle du contrat ?
7. **Rôles** : le revendeur est-il responsable distinct ou conjoint de l'attestation ? Les
   propriétaires qui publient leurs transferts sont-ils exclus par l'art. 4 ?
8. **Entité** : l'éditeur doit-il être établi en Côte d'Ivoire, ou un représentant suffit-il
   (art. 9) ? D'où vient l'exigence de **nationalité ivoirienne** du signataire (notice ARTCI) ?
9. **Procédure** : mise en conformité CERTINUM ou autorisation(s) ponctuelle(s) ? Frais ?
   Que changent les décisions n° 2017-0354 et n° 2025-1332 ?
10. **Correspondant** : contenu de l'arrêté n° 0099/MTND/CAB du 16 août 2024 (profil,
    correspondant externe, mutualisation) ; l'arrêté de 2014 est-il abrogé ?
11. **Durées** : la grille de 0016 est-elle acceptable, notamment 3 ans pour les journaux
    (prescription des délits) et contrat + 5 ans pour les revendeurs ? La conservation
    permanente sur la chaîne est-elle défendable ?
12. **Effacement** : le *crypto-shredding* (désépinglage, destruction des clés) vaut-il
    effacement ? La destruction du pepper en fin de service vaut-elle effacement des HMAC ?
13. **Réquisitions** : que doit et peut fournir l'éditeur sur réquisition judiciaire
    (journaux de HMAC, rien de déchiffrable) ?
14. **Revendeurs pilotes** : quelles formalités propres doivent-ils avoir accomplies ?
15. **Testnet** : si le pilote commence sur Arbitrum Sepolia avec des données réelles, le
    dossier doit-il nommer ce réseau ?
16. Rappel de [cadrelegal-ci.md](cadrelegal-ci.md) § 5 : statut du jeton au regard des
    crypto-actifs, achat d'ETH par l'éditeur. Sans effet sur ce dossier, mais à traiter
    dans la même consultation.

## 6. Analyse d'impact

**La loi n'en impose pas** : aucune disposition trouvée dans les art. 1 à 54. Elle est
proposée quand même, en annexe volontaire : la blockchain publique est un traitement nouveau
pour l'ARTCI, et l'EDPB (02/2025) recommande une analyse d'impact pour ce type de traitement.
Méthode : description, nécessité et proportionnalité, risques, mesures (inspirée du PIA de la
CNIL).

### 6.1 Nécessité et proportionnalité

- **Finalités** déterminées et légitimes (art. 16) : constitution, art. 1, 4 et 5.
- **Minimisation** : rien en clair sur la chaîne ; réponse de la consultation limitée au
  statut ; attestation à divulgation sélective ; journaux sans IMEI ni IP.
- **Pourquoi une blockchain publique** : les preuves doivent survivre à la disparition de
  l'éditeur (mission 6, art. 7 règle 3). Une base centrale ne le permet pas.
- **Pourquoi un index par IMEI** : détecter un téléphone volé dont le vendeur ne présente pas
  de jeton (0001).

### 6.2 Risques et mesures

| Risque pour les personnes | Gravité | Vraisemblance | Mesures | Reste à faire |
|---|---|---|---|---|
| R1 — Une adresse reliée à une personne révèle tous ses téléphones et ses cessions | Moyenne | Moyenne | Consultation sans identifiant de jeton (0013) ; information claire | Piste : un compte par téléphone |
| R2 — Énumération des IMEI par le service | Moyenne | Faible | Limitation de débit, HMAC réservé aux revendeurs (0014), journal | Authentification légère (0008) |
| R3 — Compromission du pepper : les HMAC publiés deviennent recalculables | Élevée | Faible | Coffre non exportable, jamais en clair, sauvegarde sous enveloppe | Choix du coffre de production ; rotation (question ouverte) |
| R4 — Accès de l'hébergeur ou d'une autorité étrangère aux services hors CEDEAO (IMEI transitant en mémoire, journaux) | Moyenne | Faible | Clés non exportables, chiffrement, contrats, région à protection équivalente (0016) | Choix du fournisseur et de la région |
| R5 — Déchiffrement futur des attestations publiques (calcul quantique) | Élevée | Faible à long terme | Chiffrement AES-256 ; aucune donnée en clair ; KEM hybride MLKEM768-X25519 (HPKE-9-KE) en place sur le testnet depuis le 2026-11-24 | **Acceptation de [0017](../decisions/0017-chiffrement-post-quantique.md)** : audit de la bibliothèque ML-KEM ou WebCrypto natif |
| R6 — Impossibilité d'effacer ce qui est sur la chaîne | Moyenne | Certaine | Minimisation ; information et acceptation expresse ; *crypto-shredding* ; destruction du pepper en fin de service | Validation **[juriste]** |
| R7 — Prise de compte par une récupération frauduleuse | Élevée | Faible | Seuil 2 sur 3, délai de garde, annulation, alerte (0015) | Modalités de vérification (0008) |
| R8 — Fuite des journaux conservés 3 ans | Faible | Faible | HMAC seulement, accès restreint, chiffrement au repos | |
| R9 — Exposition du proche gardien (adresse publique liée au compte) | Faible | Moyenne | Information et acceptation du proche | |
| R10 — Statut « volé » faux ou abusif | Moyenne | Faible | Seul le détenteur peut le déclarer (0010) | Validation des déclarations (phase 4) |
| R11 — Copie de l'attestation chez le revendeur (perte, fuite) | Moyenne | Moyenne | Copie chiffrée ; obligations du revendeur au contrat | Sauvegarde des clés du revendeur (0008) |

## 7. Étapes jusqu'aux données réelles

1. Statut de l'éditeur : entité en Côte d'Ivoire ou représentant ; signataire ivoirien.
2. Juriste ivoirien mandaté ; correspondant externe désigné et inscrit au fichier national.
3. Demande d'avis à l'ARTCI sur la blockchain et IPFS.
4. Choix de l'hébergeur cloud, de la région et du coffre ; contrats de sous-traitance.
5. Acceptation de la décision sur le KEM hybride des enveloppes (R5,
   [0017](../decisions/0017-chiffrement-post-quantique.md)).
6. Rédaction des CGU, de la notice, de la case d'acceptation, de la procédure des droits, du
   contrat revendeur.
7. Dépôt (CERTINUM) : mise en conformité + transfert ; suivi du délai d'un mois.
8. **Autorisation notifiée** : premières données réelles (art. 7 règle 7).
9. Ensuite : rapport annuel de sécurité (art. 42), renouvellement du label, déclaration de
   toute modification (notice ARTCI).

## Sources

Voir [donnees-personnelles-ci.md](donnees-personnelles-ci.md#sources), et en particulier :
- formulaires de demande d'autorisation préalable et de transfert hors CEDEAO :
  <http://www.autoritedeprotection.ci/docs/DEMANDE-DAUTORISATION-PREALABLE-1307201.pdf>,
  <http://www.autoritedeprotection.ci/docs/FORMULAIRE-TRANSFERT-DES-DONNEES-1307202.pdf> ;
- CERTINUM, annonce du lancement (2 juillet 2026) : <https://certinumapdp.ci/detailActualite/2>.
