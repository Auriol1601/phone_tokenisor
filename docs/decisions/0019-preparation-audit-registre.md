# 0019 — Préparation de l'audit externe du registre : version candidate, analyse statique, calendrier

- **Statut** : **Accepté** le 2026-11-24
- **Date** : 2026-11-24
- **Constitution** : roadmap (jalon 2 → 3 : audit sans point critique ouvert) ; pile
  technologique, règle de choix n° 2 ; aucun amendement

## Contexte

La décision [0005](0005-contrat-du-registre.md#audit-externe-avant-arbitrum-one) exige un
audit externe **avant le premier déploiement sur Arbitrum One**. Le périmètre est le
registre, le paymaster et la configuration de gouvernance. Le critère : aucun point
critique ouvert, rapport publié. Restaient à fixer :
- la version soumise ;
- les outils passés avant l'audit et le traitement de leurs résultats ;
- le calendrier par rapport aux formalités légales ;
- le cadre proposé aux cabinets.

**État constaté le 2026-11-24**, avant cette décision :
- 129 tests passent ;
- couverture : registre 98,8 % des lignes, paymaster 82,5 %, `Gouvernance.sol` 100 % des
  lignes mais 58,7 % des branches. Restaient non testés :
  - l'initialisation avec une adresse nulle ;
  - la mise en jeu du paymaster ;
  - les refus de `Gouvernance.verifier` ;
- **Aderyn**, l'un des deux outils envisagés, **a été retiré par Cyfrin**. Son installateur
  officiel refuse d'installer, et les archives ne sont plus téléchargeables ;
- avec `core.autocrlf`, une extraction Windows passe les sources en CRLF. Les empreintes
  SHA-256 des fichiers changent alors d'une plateforme à l'autre. Foundry normalise les
  fins de ligne avant de compiler, ce qui a été vérifié : le code octet ne change pas. Mais
  une compilation directe par solc dépend de l'empreinte exacte des sources, qui entre dans
  les métadonnées.

## Options

**Analyse statique**
- **Slither seul** : un seul angle de détection.
- **Slither et Aderyn** : choix initial. Aderyn est abandonné : il ne doit pas fonder une
  règle durable, et le construire depuis ses sources reviendrait à exécuter un outil
  qui n'est plus maintenu.
- **Slither et Wake** : Wake, d'Ackee Blockchain, est maintenu, s'installe par `uv` et a
  ses propres détecteurs. Ackee a audité le module Candide utilisé par le projet.
- Les mêmes outils, plus une intégration continue : demande de pousser sur GitHub et de
  configurer une CI. C'est un sujet à part.

**Calendrier**
- **Audit tout de suite** : plus rapide. Mais un changement imposé par le juriste coûterait
  un nouvel audit du correctif.
- **Audit en parallèle des formalités, après l'avis du juriste** sur
  [0016](0016-donnees-personnelles-du-pilote.md) : c'est la seule étape restante qui
  pourrait toucher le contrat.
- **Audit après l'autorisation de l'ARTCI** : aucun risque de réaudit, mais plusieurs mois
  de retard pour le passage sur Arbitrum One.

## Décision

Choix de l'utilisateur : toutes les recommandations. Le remplacement d'Aderyn par Wake
découle du retrait d'Aderyn.

1. **Version candidate** : étiquette git annotée **`registre-audit-rc1`**.
   - Ses empreintes sont consignées dans le
     [dossier pour l'auditeur](../audit/registre/dossier-auditeur.md#1-version-à-auditer) :
     SHA-256 des fichiers du périmètre, keccak du code octet, réglages du compilateur.
   - Les fichiers `.sol` sont extraits en **LF** sur toutes les plateformes
     (`.gitattributes`). Ainsi, les empreintes des fichiers sont les mêmes partout, et la
     compilation hors Foundry est reproductible. La reconstruction depuis l'étiquette, dans
     un répertoire neuf, a donné les mêmes empreintes et le même code octet.
   - Toute modification du périmètre après l'étiquette donne une nouvelle étiquette
     (`rc2`…), revue par l'auditeur sur la différence.
2. **Tests et couverture** :
   - le registre, le paymaster et `Gouvernance.sol` sont couverts à **100 %** : lignes,
     instructions, branches, fonctions. Sept tests ont été ajoutés (136 au total) ;
   - la couverture ne régresse pas d'une version candidate à la suivante ;
   - `DeployerGouverne` et `MiseAJourGouvernee` restent hors tests unitaires. Leur logique
     est dans `Gouvernance.sol`, et ils sont démontrés sur Arbitrum Sepolia.
3. **Analyse statique** :
   - **Slither** et **Wake** passent à chaque version candidate, et avant toute
     proposition de mise à jour sur Arbitrum One ;
   - chaque résultat qui touche le périmètre est trié : corrigé, faux positif justifié, ou
     accepté avec sa raison. Aucun résultat haut ou moyen n'est laissé sans
     justification ;
   - les résultats des scripts de testnet sont seulement décomptés ;
   - le tri est dans [analyse-statique.md](../audit/registre/analyse-statique.md). Pour
     `rc1` : 0 résultat réel sur 201.
4. **Calendrier** :
   - la consultation des cabinets commence sur **accord de l'utilisateur**. Aucune
     démarche n'est faite sans lui ;
   - l'audit commence après l'**avis du juriste sur 0016** ;
   - il n'attend pas l'autorisation de l'ARTCI ;
   - le déploiement sur Arbitrum One attend l'audit **et** les formalités.
5. **Cahier des charges** : [cahier-des-charges.md](../audit/registre/cahier-des-charges.md).
   Il fixe :
   - le périmètre, soit 692 lignes de code ;
   - les prestations, dont deux auditeurs au moins et la revue des correctifs comprise ;
   - les livrables, dont un rapport final publiable portant sur le commit déployé ;
   - une vérification après déploiement, en option ;
   - les critères de choix du cabinet ; au moins trois offres sont recommandées.
6. **Traitement des constats**, qui complète le critère de 0005 :
   - aucun constat critique ouvert ;
   - un constat élevé est corrigé, ou son risque est accepté par un **dossier de décision
     motivé**, cité dans le rapport ;
   - un constat moyen ou faible reçoit une réponse écrite : corrigé, ou accepté avec sa
     raison.

## Conséquences

- La condition « audit externe » de 0005 est **prête à être lancée**. Elle attend
  l'accord de l'utilisateur pour consulter, puis l'avis du juriste.
- Le retrait du refus d'Arbitrum One dans les scripts, après l'audit et les formalités,
  sera une différence revue par l'auditeur, comme tout correctif.
- L'audit des bibliothèques d'attestation reste à décider avec
  [0017](0017-chiffrement-post-quantique.md). Il conditionne les données réelles, pas le
  déploiement du contrat.

**Prix accepté**
- Un changement de 0016 qui toucherait le contrat après le démarrage reste possible, mais
  peu probable. Il coûterait une revue de différence.
- Wake et Slither se recoupent en partie. Aucun des deux ne remplace la revue manuelle.

## Sources

- Slither : <https://github.com/crytic/slither> (0.11.6).
- Wake : <https://github.com/Ackee-Blockchain/wake> (5.0.0).
- Aderyn : <https://github.com/Cyfrin/aderyn>. Installateur de la version 0.6.8, relevé
  le 2026-11-24 : « Aderyn has been retired and is no longer maintained. Official CLI
  installation and update downloads have been withdrawn. »
- Métadonnées et empreinte des sources dans le code octet :
  <https://docs.soliditylang.org/en/v0.8.28/metadata.html>.
- Couverture : `forge coverage` (Foundry 1.5.1), 2026-11-24.
