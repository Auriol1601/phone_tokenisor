# 0018 — Licence du code : Apache-2.0, documentation sous CC BY 4.0

- **Statut** : **Accepté** le 2026-11-24
- **Date** : 2026-11-24
- **Constitution** : art. 4 (mission 6), art. 7 règle 3 ; aucun amendement

## Contexte

- **Question ouverte** de l'index des décisions. C'est aussi la **condition 5** du premier
  déploiement sur Arbitrum One
  ([0005](0005-contrat-du-registre.md#conditions-du-premier-déploiement-sur-arbitrum-one)).
- Tous les fichiers portaient l'en-tête `SPDX-License-Identifier: UNLICENSED`, c'est-à-dire
  « tous droits réservés ». Le code vérifié sur Arbiscan et Sourcify se lisait, mais nul ne
  pouvait le réutiliser, le modifier ou le redéployer sans l'accord de l'éditeur.
- C'est contraire à la **mission 6** : si l'éditeur disparaît, un successeur doit pouvoir
  reprendre légalement le code. Ce successeur peut être un autre opérateur, une
  association de revendeurs ou une autorité. Il doit pouvoir redéployer les services,
  écrire un vérificateur ou proposer une nouvelle implémentation. C'est aussi contraire à
  l'**art. 7 règle 3** : un tiers doit pouvoir vérifier une preuve avec ses propres outils,
  qui reprendront souvent notre code.
- L'en-tête SPDX entre dans les **métadonnées** compilées. Le changer change donc le code
  octet : la licence devait être fixée **avant** de figer la version candidate à l'audit.

**Ce que le code incorpore ou appelle** (relevé du 2026-11-24)

| Composant | Licence | Relation avec notre code |
|---|---|---|
| OpenZeppelin Contracts 5.7 (et Upgradeable) | MIT | **incorporé** par héritage dans le registre et le paymaster |
| forge-std 1.17 | MIT ou Apache-2.0 | tests et scripts seulement |
| Safe v1.4.1, module 4337, signataire WebAuthn | LGPL-3.0 | **appelé** sur la chaîne ; interfaces redéclarées dans notre code |
| Module de récupération de Candide | GPL-3.0 | **appelé** sur la chaîne ; interface redéclarée ([0015](0015-recuperation-par-gardiens.md)) |
| Dépendances npm (`attestation`, `scenario`, `services/consultation`) | MIT (56 paquets), Apache-2.0 (6 : `@sd-jwt/*`, `shamir-secret-sharing`…) | bibliothèques, non copiées dans le dépôt |

Aucun code tiers n'est copié hors des sous-modules `contracts/lib/` et de `node_modules/`,
qui est ignoré par git.

## Options

| Licence | Pour | Contre |
|---|---|---|
| **MIT** | La plus simple et la plus répandue en Solidity (OpenZeppelin) ; compatible avec tout | **Aucune licence de brevet** explicite, alors que le code fait de la cryptographie appliquée |
| **Apache-2.0** | Permissive ; **licence de brevet** explicite, résiliée si le bénéficiaire attaque en contrefaçon ; compatible avec MIT, LGPL-3.0 et GPL-3.0 ; admise sur l'App Store et Google Play | Texte plus long ; gestion d'un fichier `NOTICE` si l'on en crée un |
| **LGPL-3.0** (comme Safe) | Une version modifiée du contrat doit rester libre | Gain faible : le code déployé et vérifié est public de toute façon. Exigence de remplacement de la bibliothèque mal adaptée à un contrat |
| **GPL-3.0** | Copyleft fort : pas de version fermée | **Incompatible avec l'App Store** (application Flutter, [0008](0008-services-et-applications.md)). Freine l'intégration du vérificateur par des tiers (place de marché, forces de l'ordre) |
| **AGPL-3.0** | Oblige tout opérateur d'un service modifié (consultation, sponsoring) à publier ses modifications | Mêmes défauts que la GPL. Dissuade les revendeurs et intégrateurs. N'apporte rien aux contrats |
| **Mixte** : Apache-2.0, et AGPL-3.0 pour les services | Protège les services contre une reprise fermée | Deux régimes à suivre. Le service de consultation détient un pepper : son opérateur doit de toute façon être de confiance, et la licence ne règle pas ce point |
| **BUSL** ou « source disponible » | Garde le contrôle commercial | **N'est pas libre** : contraire à la mission 6 |

## Décision

1. **Tout le code** du dépôt est sous **Apache-2.0**. Cela couvre les contrats, scripts,
   tests, services, bibliothèques, le scénario et les applications à venir. Le texte
   officiel est dans [LICENSE](../../LICENSE), à la racine. C'est le fichier
   `LICENSE-2.0.txt` d'apache.org, d'empreinte SHA-256 `cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30`.
2. **En-tête SPDX** `Apache-2.0` obligatoire dans chaque fichier Solidity : il entre dans
   les métadonnées vérifiées. Ailleurs, font foi le champ `license` du manifeste
   (`package.json`, plus tard `pubspec.yaml`) et le fichier `LICENSE`. Un en-tête SPDX est
   recommandé dans les nouveaux fichiers.
3. La **documentation** est sous **CC BY 4.0** : constitution, décisions, recherche,
   sessions, README et modèle d'architecture. Le partage des licences est décrit dans
   [LICENSE-docs.md](../../LICENSE-docs.md).
4. **Code tiers** : il garde sa licence. Aucun code LGPL ou GPL n'est copié dans le
   dépôt : Safe et Candide restent appelés sur la chaîne, par interfaces. Toute nouvelle
   dépendance doit être **compatible avec Apache-2.0**, ce que l'on vérifie à son ajout :
   - MIT, BSD, ISC ou Apache-2.0 sans restriction ;
   - LGPL ou GPL seulement par appel à un contrat déployé ou à un processus séparé.
5. **Contributions** : « entrée = sortie » (Apache-2.0, section 5). Toute contribution
   est sous la licence de la partie modifiée. Pas d'accord de cession (CLA).
6. **Pas de fichier `NOTICE`** pour l'instant : le dépôt n'incorpore aucun code Apache-2.0
   tiers qui en exige un. Les applications distribuées reprendront les avis de leurs
   dépendances.
7. **Titulaire des droits** : l'éditeur. Pour concéder la licence, il doit détenir les
   droits patrimoniaux sur le code écrit par ses salariés et prestataires. **Le juriste le
   confirme** lors de sa consultation sur [0016](0016-donnees-personnelles-du-pilote.md). La
   licence s'applique dès maintenant aux versions publiées. Le code des contrats est publié
   au plus tard à sa vérification sur Arbitrum One.

**Mise en œuvre (2026-11-24)** : `LICENSE` et `LICENSE-docs.md` à la racine. Les 29 fichiers
Solidity passent de `UNLICENSED` à `Apache-2.0`. Le champ `"license": "Apache-2.0"` est
ajouté aux trois `package.json`.

## Conséquences

- La **condition 5** du premier déploiement sur Arbitrum One (0005) est remplie.
- Tout successeur peut reprendre, déployer et exploiter le code sans demander l'accord de
  l'éditeur (mission 6). Tout tiers peut intégrer le vérificateur (art. 7 règle 3).
- La licence de brevet d'Apache-2.0 protège les utilisateurs contre une revendication
  d'un contributeur sur sa propre contribution.
- **Changement du code octet** : l'implémentation déployée sur Arbitrum Sepolia reste
  `UNLICENSED`. Elle diffère de la version candidate par ses métadonnées. La prochaine
  mise à jour sur Sepolia apportera la licence.

**Prix accepté**
- Un tiers peut faire une **version fermée** des services ou des applications. Le registre
  reste la seule source de vérité, et un dérivé ne peut ni modifier les jetons ni le
  contrat déployé. Ce risque est accepté pour ne pas freiner les intégrateurs.
- La licence est **irrévocable** pour les versions publiées. Un changement ultérieur ne
  vaudrait que pour les versions suivantes, et exigerait l'accord des contributeurs
  extérieurs.

## Sources

- Licence Apache 2.0 : <https://www.apache.org/licenses/LICENSE-2.0> (texte téléchargé le
  2026-11-24, empreinte ci-dessus).
- Compatibilité des licences (FSF) : <https://www.gnu.org/licenses/license-list.html>.
- GPL et App Store (FSF, 2010) : <https://www.fsf.org/news/2010-05-app-store-compliance>.
- Identifiant SPDX dans Solidity, intégré aux métadonnées :
  <https://docs.soliditylang.org/en/v0.8.28/layout-of-source-files.html>.
- Licences des dépendances : `contracts/lib/*/LICENSE` ; Safe :
  <https://github.com/safe-global/safe-smart-account/blob/main/LICENSE> ; Candide : dossier
  [0015](0015-recuperation-par-gardiens.md) ; npm : champ `license` des manifestes installés
  (relevé du 2026-11-24).
- CC BY 4.0, texte officiel en français : <https://creativecommons.org/licenses/by/4.0/legalcode.fr>.
