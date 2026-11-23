# Données personnelles du pilote — inventaire et qualification (loi n° 2013-450)

> Note de recherche. Prépare le [dossier ARTCI](dossier-artci.md) et la décision
> [0016](../decisions/0016-donnees-personnelles-du-pilote.md). Complète
> [cadrelegal-ci.md](cadrelegal-ci.md) § 2.
>
> **Ce n'est pas un avis d'avocat.** Analyse technique préparatoire, établie le 2026-11-23 à
> partir de sources publiques. Chaque point incertain porte la mention **[juriste]** et figure
> parmi les questions du [dossier ARTCI](dossier-artci.md#5-questions-au-juriste).

## 1. Textes et état des sources

| Texte | Ce qu'on en tire | Lu ? |
|---|---|---|
| Loi n° 2013-450 du 19 juin 2013 | Définitions (art. 1), formalités (art. 5 à 13), principes (art. 14 à 27), droits (art. 28 à 38), sécurité (art. 39 à 44), Autorité et sanctions (art. 45 à 52) | Oui, par deux versions **non officielles** : texte français de loidici.biz et traduction anglaise d'ictpolicyafrica. Le PDF du Journal officiel, publié par l'ARTCI, est une image non lue. Concordance des deux versions vérifiée sur les art. 6, 7, 9, 11, 12, 14, 16, 26, 33, 40 à 43, 47 et 53. |
| Décret n° 2015-79 du 4 février 2015 (dépôt des déclarations et demandes d'autorisation) | Modalités, peut-être des frais | Non : PDF en image |
| Arrêté n° 511/MPTIC/cab du 11 novembre 2014, puis arrêté n° 0099/MTND/CAB du 16 août 2024 (profil du correspondant) | Qualifications et conditions d'emploi du correspondant | Non : PDF en image, ou introuvable |
| Notice ARTCI « Comment remplir sa demande de transfert de données à l'étranger » (1er octobre 2015) | Notion de flux transfrontalier, rubriques, délai, signataire | Oui |
| Formulaires ARTCI : demande d'autorisation préalable, transfert hors CEDEAO | Rubriques exactes du dossier | Oui (texte extrait) |
| Communiqué ARTCI du 6 janvier 2026 | Fichier national des correspondants | Oui |
| Plateforme CERTINUM (certinumapdp.ci), lancée le 2 juillet 2026 | Dépôt en ligne : mise en conformité, autorisations, transferts | Page d'accueil et FAQ seulement |
| Décision ARTCI n° 2017-0354 (procédure de mise en conformité), modifiée par la n° 2025-1332 du 5 novembre 2025 | Procédure en vigueur | Non : PDF illisible **[juriste]** |
| EDPB, lignes directrices 02/2025 sur la blockchain, v2.0 du 7 juillet 2026 | Référence européenne, non applicable en Côte d'Ivoire, utile comme argumentaire | Oui (résumé) |
| CNIL, délibération n° 2021-122 (journalisation) | Durée de conservation des journaux : 6 mois à 1 an, jusqu'à 3 ans si justifié | Oui (résumé) |

**Veille** : un projet de révision de la loi et d'autorité de protection distincte de l'ARTCI
est évoqué (échéance indicative 2025), sans texte adopté trouvé.

## 2. Notions utiles de la loi

- **Donnée à caractère personnel** (art. 1) : toute information relative à une personne
  physique « identifiée ou identifiable directement ou indirectement ». Les personnes morales
  ne sont pas protégées.
- **Pays tiers** (art. 1) : tout État **non membre de la CEDEAO**. Selon la notice de
  l'ARTCI, constitue un **flux transfrontalier** toute communication, copie ou déplacement de
  données vers un destinataire hors CEDEAO, y compris un **hébergement technique à
  l'étranger**.
- **Responsable du traitement** (art. 1) : décide, seul ou **conjointement**, de collecter et
  traiter les données et en fixe les finalités. **Sous-traitant** : traite pour son compte.
  **Destinataire** : toute personne habilitée à recevoir communication des données.
- **Exclusion** (art. 4) : traitements strictement personnels ou domestiques, **sauf
  diffusion** ou communication systématique à des tiers.

## 3. Rôles

| Acteur | Rôle proposé | Commentaire |
|---|---|---|
| **Éditeur** | Responsable du traitement du système : registre (contrat, champs publiés), consultation, HMAC d'émission, comptes et parrainage, récupération, revendeurs, indexation, assistance | Il conçoit le contrat et décide de ce qui est publié, même si des tiers font tourner les nœuds. |
| **Revendeur** | Responsable de la collecte des données de la vente et du contenu de l'attestation qu'il signe et dont il garde une copie | Il collecte déjà ces données pour la facture (FNE). Le format de l'attestation étant fixé par l'éditeur, une **responsabilité conjointe** pour l'émission est possible **[juriste]**. Chaque revendeur pilote doit avoir ses propres formalités ARTCI pour son fichier clients. |
| **Propriétaire, acquéreur** | Personnes concernées | Leurs transferts et déclarations sont publiés sur la chaîne. L'art. 4 n'exclut pas la diffusion : l'éditeur, qui en a conçu le mécanisme, en reste responsable **[juriste]**. |
| **Hébergeur cloud, coffre (KMS/HSM), service d'épinglage IPFS, fournisseur de nœud RPC, fournisseurs de notifications et de SMS (applications)** | Sous-traitants de l'éditeur (art. 40) | Contrats avec garanties suffisantes ; transfert hors CEDEAO pour chacun d'eux s'il y est situé. |
| **Séquenceur et nœuds d'Arbitrum, nœuds IPFS publics, toute personne qui lit la chaîne** | Destinataires d'une diffusion publique, ni sous-traitants ni responsables | Ils n'agissent pas sur instruction de l'éditeur. Le formulaire de transfert demande « un formulaire par destinataire » : il faudra décrire une **catégorie** (« réseau public ») **[juriste]**. |

## 4. Inventaire des traitements

Bases légales, hébergement et durées : choix de la décision
[0016](../decisions/0016-donnees-personnelles-du-pilote.md). « Public » signifie lisible par
quiconque, dans le monde entier, sans limite de durée.

### T1 — Registre des jetons (Arbitrum One)

| Rubrique | Contenu |
|---|---|
| Finalité | Identité numérique du téléphone : unicité, propriété, transferts, statut (art. 1 et 4 de la constitution) |
| Personnes | Propriétaires successifs ; gardiens proches ; revendeurs en entreprise individuelle |
| Données | `HMAC(pepper, IMEI)` ; adresse du compte détenteur et historique des transferts ; statut (actif, volé, perdu) et ses changements ; CID de l'attestation chiffrée ; adresse et clé publique du revendeur ; adresses des gardiens inscrites dans le module de récupération ; horodatage des blocs |
| Jamais publié | IMEI, numéro de série, identité, prix, numéro de plainte, numéro de téléphone (art. 7 règle 1 de la constitution) |
| Origine | Revendeur (émission), propriétaire (transfert, statut, gardiens) |
| Destinataires | Public |
| Durée | Permanente : la chaîne n'efface rien |
| Lieu | Réseau mondial ; séquenceur d'Arbitrum One opéré hors CEDEAO |
| Responsable | Éditeur |

### T2 — Attestation d'achat (revendeur, IPFS)

| Rubrique | Contenu |
|---|---|
| Finalité | Remplacer la copie papier de la facture : preuve d'achat portable, vérifiable, à divulgation sélective (CU1, CU3) |
| Personnes | Acheteurs (premiers propriétaires) ; revendeurs |
| Données (chiffrées) | Modèle, date de vente, prix, IMEI, numéro de série, nom et prénoms de l'acheteur, raison sociale et NCC du revendeur, référence et empreinte de la FNE ou du RNE ([0006](../decisions/0006-attestation.md)) |
| Origine | Saisie par le revendeur au comptoir, dans l'application revendeur (navigateur) ; chiffrement sur place pour le propriétaire et le revendeur |
| Destinataires | En clair : le propriétaire, le revendeur, et les vérificateurs pour les seuls champs que le propriétaire divulgue. Chiffrée : public (IPFS) |
| Durée | Enveloppe épinglée par l'éditeur tant que le jeton existe, désépinglée sur demande ; copie du revendeur selon ses obligations comptables (10 ans, OHADA, à confirmer) |
| Lieu | Données en clair : appareils du propriétaire et du revendeur. Enveloppe : nœud IPFS de l'éditeur, service d'épinglage, réseau IPFS mondial |
| Responsable | Revendeur (contenu, copie) ; éditeur (stockage de l'enveloppe) ; responsabilité conjointe possible **[juriste]** |

L'éditeur ne voit jamais l'attestation en clair et ne détient aucune clé (art. 7 règle 2).

### T3 — Consultation de statut par IMEI

| Rubrique | Contenu |
|---|---|
| Finalité | Vérifier qu'un téléphone n'est pas déclaré volé avant achat (mission 4, CU2) |
| Personnes | Demandeurs (acquéreurs) ; propriétaires des téléphones consultés |
| Données | IMEI saisi (en mémoire le temps du calcul) ; HMAC ; statut ; identifiant de jeton présenté et concordance ; adresse IP en mémoire pour la limitation de débit ([0013](../decisions/0013-service-de-consultation.md)) |
| Journal | Horodatage, HMAC, statut, concordance. Ni IMEI, ni IP, ni identifiant de jeton |
| Destinataires | Le demandeur reçoit le statut seul ; l'éditeur (exploitation, sécurité) ; autorités judiciaires sur réquisition |
| Durée | IP : minutes, en mémoire ; journal : 3 ans glissants |
| Lieu | Cloud hors CEDEAO (0016) ; pepper dans un coffre non exportable |
| Responsable / sous-traitants | Éditeur ; hébergeur cloud, fournisseur du coffre |

### T4 — HMAC pour l'émission (revendeurs authentifiés)

| Rubrique | Contenu |
|---|---|
| Finalité | Permettre au seul revendeur autorisé d'inscrire le HMAC d'un téléphone vendu ([0014](../decisions/0014-emission-authentifiee-et-scenario.md)) |
| Personnes | Revendeurs, leurs employés ; propriétaires (IMEI) |
| Données | IMEI (en mémoire) ; HMAC ; empreinte SHA-256 du jeton d'API et adresse du revendeur liée ; journal (horodatage, revendeur, HMAC) |
| Durée | Jeton d'API valable 12 mois, empreinte supprimée à l'expiration ou à la révocation ; journal 3 ans |
| Lieu, responsable | Comme T3 |

### T5 — Comptes des utilisateurs et parrainage des frais

| Rubrique | Contenu |
|---|---|
| Finalité | Créer les comptes et payer leurs frais pour que l'utilisateur ne touche jamais de crypto-actif (art. 7 règle 6) |
| Personnes | Propriétaires, acquéreurs, gardiens proches |
| Données | Adresses des comptes, opérations signées (publiques une fois incluses), adresse IP de l'application auprès du bundler et du relais, compteurs du parrainage par jeton et par période |
| Durée | Opérations : publiques et permanentes (T1) ; IP : non conservée ; compteurs : la période de limitation |
| Lieu | Cloud hors CEDEAO ; bundler public éventuel (sous-traitant) |
| Responsable | Éditeur |

### T6 — Récupération par gardiens

| Rubrique | Contenu |
|---|---|
| Finalité | Rendre au propriétaire qui a perdu son téléphone son compte et sa clé de chiffrement ([0015](../decisions/0015-recuperation-par-gardiens.md)) |
| Personnes | Propriétaires ; gardiens proches |
| Données | Adresse du compte ; part **scellée** de la graine (inexploitable seule) ; éléments de vérification hors chaîne du demandeur (modalités à fixer avec 0008 : numéro de téléphone, facture…) ; journal des confirmations et remises |
| Durée | Tant que le service est gardien du compte ; supprimées 30 jours après son retrait ; journal 3 ans |
| Lieu | Cloud hors CEDEAO ; clé ECDSA du service dans un coffre non exportable |
| Responsable | Éditeur |

Si un **numéro de téléphone** sert à la vérification, le traitement entre à coup sûr dans
l'art. 7 (« numéros de téléphone ») : autorisation préalable.

### T7 — Gestion des revendeurs

| Rubrique | Contenu |
|---|---|
| Finalité | Liste blanche du pilote ([0010](../decisions/0010-regles-du-pilote.md)), contrats, délivrance des jetons d'API |
| Personnes | Gérants et employés habilités des revendeurs |
| Données | Identité et coordonnées des interlocuteurs, RCCM, NCC, adresse du compte et clé publique (publiques, T1) |
| Durée | Durée du contrat + 5 ans (prescription commerciale OHADA, à confirmer **[juriste]**) |
| Responsable | Éditeur |

### T8 — Indexation et alertes

Copie des données publiques de T1 (base d'index, [0008](../decisions/0008-services-et-applications.md))
et alertes sur les événements (récupération lancée, changement de gouvernance). Rien de plus
que T1 ; reconstructible à partir de la chaîne. Durée : celle de T1 (cache).

### T9 — Assistance et exercice des droits

Demandes des utilisateurs (courriel, téléphone) et réponses. Données : coordonnées, objet,
échanges. Durée : 3 ans après la clôture de la demande, alignée sur les journaux.

### Hors des traitements de l'éditeur

- **Preuve de possession et divulgation** (CU1) : d'application à application. L'éditeur
  fournit le logiciel mais ne reçoit ni le défi, ni la signature, ni les champs révélés.
  L'application lit la chaîne par un nœud RPC : si l'éditeur en impose un, c'est un
  sous-traitant (adresses consultées, IP).
- **Transmission aux forces de l'ordre** (CU3) : faite par le propriétaire lui-même, ou par
  le revendeur sur réquisition judiciaire.
- **Données conservées dans l'application** : clés, attestation, graine, sur l'appareil du
  propriétaire.

## 5. Qualification de la blockchain et d'IPFS

### 5.1 Ce qui est publié est-il une donnée personnelle ?

| Donnée publiée | Qualification proposée | Raisonnement |
|---|---|---|
| **Adresse de compte** et historique | **Donnée personnelle** (pseudonyme) | Le revendeur l'a reçue au comptoir avec le nom de l'acheteur ; l'acquéreur la connaît ; l'éditeur la relie à une IP ou à une vérification. Une personne est donc « identifiable indirectement » (art. 1). L'historique public révèle tous les téléphones d'un même compte, les dates de cession et un éventuel statut « volé ». |
| **`HMAC(pepper, IMEI)`** | **Donnée personnelle pseudonymisée** | Identifiant stable du téléphone, rattaché à un compte. Sans le pepper, personne ne remonte à l'IMEI (10⁶ combinaisons par modèle, mais chaque essai passe par le coffre) ; l'éditeur, lui, peut confirmer un IMEI candidat. Conforme à la règle 1 : « non réversible sans clé secrète ». |
| **Statut** « volé » ou « perdu » | Donnée personnelle ; donnée « relative aux infractions » (art. 7, b) **incertain** | Le texte vise les infractions, condamnations et mesures de sûreté, plutôt contre l'auteur. La déclaration de la victime n'est pas une condamnation, mais elle signale une infraction **[juriste]**. Le numéro de plainte, lui, ne va jamais sur la chaîne (règle 1). |
| **Enveloppe chiffrée** (IPFS) et son CID | **Donnée personnelle chiffrée** | Lisible par le propriétaire et le revendeur. L'EDPB (02/2025) tient les données chiffrées pour personnelles et rappelle que le chiffrement d'aujourd'hui peut tomber demain : c'est le risque « stocker maintenant, déchiffrer plus tard » relevé dans 0006. |
| **Adresses des gardiens** | Donnée personnelle **d'un tiers** | Elles révèlent qu'un proche est gardien du compte d'une personne. Le proche doit en être informé et l'accepter. |
| Adresse et clé publique du **revendeur** | Hors champ pour une personne morale ; donnée personnelle pour une entreprise individuelle | La loi ne protège que les personnes physiques. |

**Conclusion proposée** : traiter toutes ces données comme personnelles. La thèse inverse
(« rien de ce qui est publié n'identifie personne sans clé ») dispenserait d'autorisation de
transfert, mais elle est fragile pour les adresses. Elle peut être présentée à l'ARTCI dans
une **demande d'avis** (art. 9 et 47), pas tenue pour acquise.

### 5.2 Publication sur la chaîne et IPFS = transfert hors CEDEAO

- Chaque nœud, dans le monde entier, reçoit une copie : c'est une « communication, copie ou
  déplacement de données » vers des destinataires hors CEDEAO (notice ARTCI). Le séquenceur
  d'Arbitrum One est lui-même opéré hors CEDEAO.
- L'art. 26 exige un pays à protection « supérieure ou équivalente » et une **autorisation
  préalable**. Une chaîne publique n'a pas de pays. Le formulaire prévoit pourtant des
  **dérogations** (rubrique VI), dont : transfert nécessaire « à l'exécution d'un contrat
  entre le responsable du traitement et l'intéressé ». C'est le fondement le plus solide :
  le service demandé est, par nature, un registre public. Ces dérogations figurent au
  formulaire mais **pas dans l'art. 26** tel que lu **[juriste]**.
- Le formulaire demande aussi comment le **consentement au transfert** a été recueilli
  (case non pré-cochée, mention des pays) : d'où l'acceptation expresse retenue en 0016.

### 5.3 Droits des personnes face à l'immuabilité

| Droit | Hors chaîne | Sur la chaîne et IPFS |
|---|---|---|
| Information (art. 28) | Notice à la création du compte et au comptoir | La notice dit ce qui sera public, pour toujours, et dans le monde entier |
| Accès (art. 29), portabilité (art. 38) | Réponse de l'éditeur | Données publiques ; l'éditeur fournit un relevé lisible des événements d'un compte |
| Rectification (art. 31) | Possible | Statut modifiable par le détenteur ; CID fixé à l'émission ; historique non modifiable |
| Effacement (art. 33 à 35) | Possible | Enveloppe : désépinglage et destruction des clés (*crypto-shredding*) ; adresse : le propriétaire peut transférer vers un nouveau compte, l'ancien lien reste ; HMAC : non effaçable, mais rendu **inexploitable par tous** si le pepper est détruit (fin du service) |
| Opposition (art. 30) | Possible | Le propriétaire peut détruire le jeton (`detruire`) ; l'historique reste |

L'art. 33 ouvre l'effacement au **retrait du consentement** : un consentement comme base des
données publiées promettrait un droit impossible à tenir. C'est la raison du choix d'une base
contractuelle en 0016.

## 6. Régime de formalités qui en découle

| Formalité | Fondement | Applicable ? |
|---|---|---|
| Déclaration préalable | Art. 5 | Absorbée par l'autorisation |
| Dispense par désignation d'un correspondant | Art. 6 | **Non** : la dispense ne joue pas en cas de transfert vers un pays tiers |
| Autorisation : transfert vers un pays tiers | Art. 7 (f) et 26 | **Oui, certain** (chaîne, IPFS, cloud hors CEDEAO) |
| Autorisation : identifiant « de même nature » qu'un numéro de téléphone | Art. 7 (c) | IMEI : **incertain** **[juriste]** ; numéro de téléphone de la récupération : oui |
| Autorisation : données relatives aux infractions | Art. 7 (b) | Statut « volé » : **incertain** **[juriste]** |
| Données sensibles (interdiction) | Art. 21 | Aucune collectée |
| Rapport annuel de sécurité | Art. 42 | Oui, chaque année après l'autorisation |

**Délai** : un mois, prorogeable d'un mois ; le **silence vaut rejet** (art. 11). Aucun
traitement réel avant l'autorisation notifiée (notice ARTCI).

## Sources

- Loi n° 2013-450, Journal officiel (PDF image) :
  <http://www.autoritedeprotection.ci/docs/loi_2013_450_journal.pdf> ; texte français non
  officiel par chapitres : <https://loidici.biz/2018/09/20/la-protection-des-donnees-a-caractere-personnel/> ;
  traduction anglaise : <https://ictpolicyafrica.org/en/document/4wo0y6uby6j>.
- ARTCI, textes : <https://www.autoritedeprotection.ci/lois/>,
  <https://www.autoritedeprotection.ci/decrets/>, <https://www.autoritedeprotection.ci/arretes/>.
- ARTCI, notice de la demande de transfert (1er octobre 2015) :
  <https://www.autoritedeprotection.ci/docs/Notice%20explicative%20Comment%20remplir%20la%20demande%20de%20transfert%20de%20donnees%20V.1.2.pdf>.
- ARTCI, formulaires : <https://www.autoritedeprotection.ci/documents/>.
- ARTCI, fichier national des correspondants (6 janvier 2026) :
  <https://www.autoritedeprotection.ci/mise-en-place-du-fichier-national-des-correspondants-a-la-protection-des-donnees/>.
- ARTCI, décision n° 2025-1332 : <https://www.autoritedeprotection.ci/decision-n2025-1332/>.
- CERTINUM : <https://certinumapdp.ci>, <https://certinumapdp.ci/faq>.
- EDPB, Guidelines 02/2025 on processing of personal data through blockchain technologies,
  v2.0 : <https://www.edpb.europa.eu/system/files/2026-07/edpb_guidelines_202502_blockchain_v2_en.pdf>.
- CNIL, recommandation sur la journalisation (délibération n° 2021-122) :
  <https://www.cnil.fr/fr/la-cnil-publie-une-recommandation-relative-aux-mesures-de-journalisation>.
