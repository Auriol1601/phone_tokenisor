# Cadre légal — Côte d'Ivoire (pays pilote)

> Note de recherche. Alimente la [constitution](../../constitutions/mission.md) (art. 7,
> règles 5 et 7) et les [dossiers de décision](../decisions/README.md) 0004, 0009, 0010 et 0016.
>
> **Avertissement** : cette note est une analyse technique préparatoire, établie à partir de
> sources publiques consultées en novembre 2026. Elle **doit être validée par un juriste**
> ivoirien avant le lancement du pilote.

## 1. Synthèse

| Domaine | Texte / autorité | Impact sur le projet | Niveau |
|---|---|---|---|
| Données personnelles | Loi n°2013-450, ARTCI | Formalités préalables, autorisation des transferts hors CEDEAO, blockchain publique à justifier | **Bloquant** pour le pilote |
| Facturation | Facture normalisée électronique (FNE), DGI | Le jeton ne remplace pas la facture légale : il s'y **rattache** | **Change la mission** |
| Vol de téléphone | Plainte, blocage IMEI par les opérateurs (base GSMA), ARTCI | Le système complète le blocage existant sans le remplacer | Positionnement |
| Cybercriminalité | Loi n°2013-451, PLCC | Cadre de la coopération CU3 | À formaliser (phase 4) |
| Crypto-actifs | Aucun régime UEMOA en vigueur, travaux BCEAO (comité C-CRYPTO) | Jeton non financier ; seul l'éditeur achète des crypto-actifs (paymaster) | Veille et validation juridique |
| Conservation des pièces | Droit comptable OHADA | Fonde l'obligation du revendeur de conserver ses factures (CU3 sans propriétaire) | Confirme la mission |

## 2. Données personnelles — loi n°2013-450 (ARTCI)

**Données traitées par le système**
- IMEI, numéro de série, identité de l'acheteur dans l'attestation : données personnelles
  dès qu'elles sont rattachées à une personne.
- `HMAC(pepper, IMEI)` et adresses de portefeuille : données **pseudonymisées**. Elles
  restent des données personnelles au sens de la loi, même si on ne peut pas remonter à
  l'IMEI sans le pepper.

**Obligations**
- **Formalités préalables auprès de l'ARTCI** (déclaration ou autorisation selon le
  traitement), avant toute mise en service auprès du public.
- **Correspondant à la protection des données** désigné et inscrit au fichier national
  des correspondants.
- **Transferts hors CEDEAO** : soumis à **autorisation préalable de l'ARTCI**, vers un pays
  offrant une protection au moins équivalente. Des précédents existent : l'ARTCI a autorisé
  en 2025 des transferts vers les États-Unis pour un hébergement AWS.

**Points propres au projet, à soumettre à l'ARTCI**
1. **Blockchain publique et IPFS** : le HMAC, les adresses et les attestations chiffrées
   sont répliqués dans le monde entier, ce qui revient de fait à un transfert hors CEDEAO.
   Arguments : aucune donnée en clair, attestations chiffrées, HMAC inexploitable sans le
   pepper (décision [0001](../decisions/0001-index-imei-hmac.md)).
2. **Droit à l'effacement face à l'immuabilité** :
   - effaçable : les données hors chaîne, et les attestations sur IPFS (désépinglage et
     destruction des clés de chiffrement, appelée *crypto-shredding*) ;
   - non effaçable : le HMAC et l'historique des transferts inscrits sur la chaîne.
   Ce point est à documenter dans l'analyse d'impact et à faire valider.
3. **Hébergement des services centralisés** (service de consultation, KMS du pepper, API) :
   - soit en CEDEAO, sans autorisation de transfert ;
   - soit chez un fournisseur cloud hors CEDEAO, avec autorisation de l'ARTCI, comme pour
     les précédents AWS.

**Consentement et base légale**
- Le consentement est une base légale possible, mais il **ne dispense pas** des autres
  obligations : formalités ARTCI, correspondant, autorisation des transferts.
- Il est **retirable à tout moment**, alors que les données inscrites sur la chaîne ne
  peuvent pas être effacées. C'est une base fragile pour ces données. L'**exécution du
  service demandé par l'utilisateur** est probablement plus solide, le consentement étant
  réservé aux traitements facultatifs (par exemple le numéro de plainte). À trancher par le
  juriste.
- Il ne couvre que la personne qui le donne : le revendeur et l'acquéreur doivent aussi
  être informés de ce qui les concerne.
- Quelle que soit la base retenue, l'utilisateur est informé clairement de ce qui ne
  pourra jamais être effacé.

**Instruction du dossier (2026-11-23)** : inventaire des traitements et qualification de la
blockchain et d'IPFS dans [donnees-personnelles-ci.md](donnees-personnelles-ci.md) ; trame du
dossier, pièces, analyse d'impact et questions au juriste dans [dossier-artci.md](dossier-artci.md) ;
base légale, hébergement, durées et correspondant proposés en
[0016](../decisions/0016-donnees-personnelles-du-pilote.md). Constats nouveaux : la
publication sur la chaîne relève de l'**autorisation** (transfert vers un pays tiers, art. 7
et 26), que le correspondant ne dispense pas (art. 6) ; le silence de l'ARTCI vaut rejet
(art. 11) ; le dépôt se fait sur la plateforme **CERTINUM** depuis juillet 2026.

**Données de la preuve de concept**
- La phase 1 n'utilise que des **données fictives** : IMEI générés avec un chiffre de
  contrôle valide, factures et identités inventées, pepper de test. Aucune donnée n'étant
  personnelle, la loi ne s'applique pas.
- Les vrais IMEI de l'équipe ne sont pas utilisés, même avec son accord : un testnet est
  public et permanent.
- Cette règle est inscrite dans la constitution (art. 7, règle 7).

## 3. Facturation — facture normalisée électronique (FNE)

**Constat.** La DGI impose désormais la FNE, émise via sa plateforme, aux opérateurs
économiques installés en Côte d'Ivoire. Le reçu normalisé électronique (RNE) couvre la
vente au détail. Des contrôles automatisés sont annoncés à partir de septembre 2026. Les
dates exactes d'entrée en vigueur varient selon les sources, et des commerçants contestent
le calendrier.

**Conséquence pour la mission.** La facture légale d'une vente est la FNE ou le RNE. Le jeton
**ne remplace pas** cette facture. Il remplace la **copie papier remise à l'acheteur** et
la rend :
- **portable** : elle suit le téléphone de main en main ;
- **vérifiable** : elle est signée par le revendeur et ancrée sur la blockchain ;
- **sélective** : le propriétaire ne révèle que les champs qu'il choisit.

**Conséquence technique.** L'attestation inclut la **référence de la FNE ou du RNE** (numéro
et empreinte), comme champ divulgable sélectivement. Une intégration avec la plateforme FNE
pour préremplir l'attestation est une piste à étudier, selon les API disponibles.

**Opportunité.** La FNE renforce le CU3 « sans propriétaire » : la facture existe aussi chez
la DGI, en plus de chez le revendeur.

## 4. Vol de téléphone et forces de l'ordre

**Dispositif existant**
- Procédure de la victime : **dépôt de plainte** en indiquant l'IMEI, puis demande de
  **blocage** auprès de son opérateur, qui exige la plainte. Recours possible auprès de
  l'ARTCI.
- Les opérateurs (MTN, Orange, Moov), l'ARTCI et la GSMA collaborent autour de la **base
  IMEI de la GSMA** pour bloquer les terminaux volés. L'état actuel du dispositif est à
  vérifier.
- Cadre pénal : loi n°2013-451 relative à la lutte contre la cybercriminalité. La PLCC est
  l'interlocuteur cité par la mission pour CU3.

**Positionnement du système**
- Il **complète** le blocage par les opérateurs sans le remplacer. Le blocage empêche
  l'usage du téléphone sur le réseau ; notre statut « volé » dissuade sa revente et
  facilite le traçage de son origine.
- Il ne bloque rien sur le réseau, et ne doit pas le laisser croire à l'utilisateur.

**Conséquences**
- **Déclaration de vol** : la déclaration immédiate par le détenteur est conservée, et le
  **numéro de plainte** devient un champ facultatif qui renforce le statut affiché (voir
  décision [0010](../decisions/0010-regles-du-pilote.md)).
- Le parcours de déclaration de vol renvoie la victime vers la plainte et le blocage
  opérateur.
- **Piste de partenariat (phase 4)** : croiser la consultation de statut avec la liste
  noire GSMA, via l'ARTCI ou un service de type GSMA Device Check.

## 5. Crypto-actifs (UEMOA)

**Constat**
- Aucun régime dédié aux crypto-actifs n'est en vigueur dans l'UEMOA.
- La BCEAO prépare un cadre régional (comité C-CRYPTO), sans calendrier public, et exclut
  les crypto-actifs de son bac à sable d'innovation.
- La loi uniforme de lutte contre le blanchiment et le financement du terrorisme vise les
  prestataires de services sur actifs virtuels (PSAV).

**Position du projet** (à faire valider)
- Le jeton est un **jeton de registre non financier** : il ne représente aucune valeur
  monétaire, n'est ni vendu ni échangé par l'éditeur, et ne sert à aucun paiement.
- L'éditeur n'est **pas dépositaire** des jetons : les comptes Safe sont détenus par les
  utilisateurs eux-mêmes. Il n'opère pas d'échange.
- Les utilisateurs **ne détiennent ni n'achètent jamais** de crypto-actifs (décision [0004](../decisions/0004-frais-sponsorises.md)).
- **Seul l'éditeur** acquiert de l'ETH pour alimenter le paymaster. C'est son principal
  point d'exposition, à vérifier : réglementation des changes de l'UEMOA, traitement
  comptable et fiscal.

**Veille** : publication du cadre C-CRYPTO, susceptible de modifier cette analyse.

## 6. Conservation des factures

Le droit comptable OHADA impose de conserver les pièces justificatives, dont les factures,
pendant **10 ans**. Cela fonde le scénario CU3 « sans propriétaire » : la réquisition
judiciaire passe par le revendeur émetteur, désigné par le jeton. Durée et article exacts
à confirmer par le juriste.

## 7. Actions à mener

- [ ] Faire valider cette note par un **juriste ivoirien** (données personnelles,
  crypto-actifs, statut de l'attestation).
- [x] Préparer la trame du **dossier ARTCI** : inventaire, qualification de la blockchain et
  d'IPFS, régime, pièces, analyse d'impact, questions au juriste
  ([dossier-artci.md](dossier-artci.md), 2026-11-23).
- [x] Proposer la **base légale**, l'**hébergement**, les **durées** et le **correspondant**
  ([0016](../decisions/0016-donnees-personnelles-du-pilote.md), Proposé).
- [ ] Fixer le statut de l'éditeur en Côte d'Ivoire (personne morale ou représentant,
  signataire de nationalité ivoirienne).
- [ ] Mandater le juriste ivoirien sur les questions de [dossier-artci.md](dossier-artci.md) § 5.
- [ ] Désigner le **correspondant** externe et l'inscrire au fichier national.
- [ ] Déposer une **demande d'avis** à l'ARTCI sur la blockchain et IPFS.
- [ ] Choisir le fournisseur cloud, la région et le coffre ; contrats de sous-traitance.
- [ ] Rédiger CGU, notice, case d'acceptation, procédure des droits, contrat revendeur.
- [ ] Déposer le dossier sur CERTINUM (mise en conformité et transfert hors CEDEAO) ;
  attendre l'autorisation avant toute donnée réelle.
- [ ] Vérifier les **API de la plateforme FNE** (§3).
- [ ] Vérifier les modalités d'**achat d'ETH par l'éditeur** dans l'UEMOA (§5).

## Sources

- ARTCI, protection des données : <https://artci.ci/en/data-protection/>
- Autorité de protection, notice sur le transfert de données à l'étranger :
  <https://www.autoritedeprotection.ci/docs/Notice%20explicative%20Comment%20remplir%20la%20demande%20de%20transfert%20de%20donnees%20V.1.2.pdf>
- Autorité de protection, articles et décisions : <https://www.autoritedeprotection.ci/articles/>
- Synthèse loi n°2013-450 : <https://bntic.com/normes/pays/cote-d-ivoire/>
- African Legal Factory, données personnelles en Côte d'Ivoire :
  <https://africanlegalfactory.com/2024/01/30/understanding-personal-data-protection-in-cote-divoire/?lang=en>
- FNE, guide Sage : <https://www.sage.com/fr-ma/blog/la-fne-en-cote-divoire-guide-complet-sage-cote-divoire/>
- FNE, LookupTax : <https://www.lookuptax.com/docs/einvoicing/fne-einvoicing-cote-divoire>
- FNE, calendrier contesté (Capmad) :
  <https://www.capmad.com/article/facturation-electronique-en-cote-divoire-la-dgi-maintient-le-calendrier-les-commercants-se-rebellent>
- Blocage IMEI, protocole GSMA / opérateurs / ARTCI :
  <https://www.agenceecofin.com/securite/1604-65422-cote-d-ivoire-gsma-mtn-orange-moov-unetel-et-l-artci-s-unissent-pour-combattre-l-utilisation-frauduleuse-de-mobiles-voles>
- Téléphone volé, démarches : <https://kabomal.com/guide/telephone-vole-bloquer-imei-cote-divoire/>
- Orange CI, vol de mobile : <https://www.orange.ci/fr/mobile-vole-carte-sim-perdu.html>
- Crypto-actifs UEMOA, comité C-CRYPTO :
  <https://www.capmad.com/article/bceao-vers-un-cadre-uemoa-sur-les-cryptoactifs-apres-la-mise-en-place-du-comite-ccrypto>
- Crypto-actifs, bac à sable BCEAO :
  <https://www.socialnetlink.org/2026/11/02/crypto-actifs-bceao-bac-a-sable-abcc-2026/>
- Crypto-actifs, état de la régulation UEMOA :
  <https://www.wetrust.media/2026/07/regulation-crypto-uemoa-bceao-3-mois-apres-dakar.html>
