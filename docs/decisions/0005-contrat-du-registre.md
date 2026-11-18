# 0005 — Contrat du registre et évolutivité

- **Statut** : Proposé — **à accepter avant le premier déploiement réel** (irréversible ensuite)
- **Date** : 2026-11-09
- **Constitution** : art. 4 (mission 6)

## Contexte

Le contrat porte l'unicité, la propriété, les transferts et le statut des jetons. Un contrat
évolutif permet de corriger des bugs, mais donne à l'éditeur un pouvoir sur le registre,
ce qui contredit la mission 6.

## Décision proposée

**Conception**
- **Solidity** avec les contrats audités **OpenZeppelin** : `ERC721` et `AccessControl`.
- Données par jeton : CID IPFS de l'attestation chiffrée, `HMAC(pepper, IMEI)`, adresse du
  revendeur émetteur, statut (`actif`, `volé`, `perdu`).
- **Unicité** : un seul jeton actif par HMAC. Le contrat refuse une seconde émission.
- **Rôle `REVENDEUR`** : seules les adresses autorisées peuvent émettre. Le rôle enregistre
  aussi la clé publique de signature des attestations du revendeur.
- **Statut** : modifiable par le **détenteur du jeton** uniquement.
- **Événements** (`Emis`, `Transfere`, `StatutModifie`) : ils alimentent l'indexeur.
- Outillage : **Foundry** (tests, fuzzing, déploiement). Audit externe avant la production.

**Évolutivité**
- **Proxy UUPS**, mises à jour soumises à un **timelock** (7 jours minimum) et à une
  **multisignature** de l'éditeur : les détenteurs voient toute mise à jour à l'avance.
- **Gel** des mises à jour (renonciation au droit de mise à jour) une fois le contrat audité
  et stabilisé, au plus tard en phase 4.

## Précisions de la phase 1 (2026-11-18)

Arbitrages faits lors de l'écriture de la preuve de concept
([contracts/](../../contracts/README.md)). Ils restent proposés jusqu'à l'acceptation du
dossier.

**Statut et transferts**
- Un jeton **volé ou perdu ne peut être ni transféré ni détruit**, y compris par un
  opérateur approuvé. Le détenteur doit d'abord le repasser « actif ». Raison : un
  acquéreur ne doit jamais recevoir un jeton marqué volé, et le statut ne doit pas pouvoir
  être effacé par une destruction.
- **Toutes les transitions** entre actif, volé et perdu sont permises, par le **seul
  détenteur** (`ownerOf`, pas les opérateurs approuvés). Une transition vers le statut
  courant est refusée. Raison : seul le détenteur déclare (décision
  [0010](0010-regles-du-pilote.md)), il doit pouvoir corriger une erreur ou signaler qu'il
  a retrouvé son téléphone. Le cas d'une clé compromise n'est pas traité par le contrat.
- Le statut est conservé lors d'un transfert (qui n'est de toute façon possible qu'à
  l'état actif).

**Destruction et HMAC**
- Le détenteur peut **détruire** un jeton **actif**. Le HMAC est alors **libéré** : une
  réémission est possible, sous un nouvel identifiant.
- Raisons : corriger une émission erronée, ou retirer un téléphone détruit, sans bloquer à
  jamais l'IMEI. Le blanchiment d'un téléphone volé est empêché car un jeton volé ne peut
  pas être détruit. L'historique reste lié par le HMAC, présent dans les événements `Emis`
  et `Detruit`.
- Prix accepté : un détenteur peut rompre volontairement la chaîne d'historique en
  détruisant puis en faisant réémettre son jeton. L'indexeur doit relier les jetons
  successifs d'un même HMAC.

**Revendeurs**
- Rôle `REVENDEUR` attribué **uniquement** par `autoriserRevendeur(adresse, clé publique)` ;
  `grantRole` est refusé pour ce rôle. La perte du rôle (révocation ou renonciation) efface
  la clé. Les jetons déjà émis restent valides et désignent toujours leur revendeur.
- La clé publique est stockée en `bytes`, sans format imposé : le format dépend de la
  décision [0006](0006-attestation.md). Seule la clé courante est stockée ; l'historique
  des clés se lit dans les événements `RevendeurAutorise`.
- La liste blanche est gérée par un rôle distinct, `GESTIONNAIRE_REVENDEURS`, administrateur
  du rôle `REVENDEUR`.

**Émission**
- Unicité : un seul jeton **vivant** par HMAC, quel que soit le revendeur. HMAC nul et CID
  vide refusés.
- Identifiants séquentiels à partir de 1 ; `jetonParHmac(hmac)` donne l'identifiant
  (0 si aucun), ce qui permet au service de consultation de lire le statut directement sur
  la chaîne.
- `_mint` et non `_safeMint` : les comptes intelligents ERC-4337 n'implémentent pas tous
  `onERC721Received`.
- Convention de normalisation : le HMAC porte sur les **15 chiffres de l'IMEI en ASCII**,
  sans séparateur. `tokenURI` renvoie `ipfs://<CID>`.

**Événements** : `Emis`, `Transfere` (en plus du `Transfer` standard), `StatutModifie`,
`Detruit`, `RevendeurAutorise`, `RevendeurRevoque`.

**Évolutivité**
- La mise à jour est réservée au rôle `METTEUR_A_JOUR`, distinct de l'administration des
  rôles. Le stockage propre suit ERC-7201. Le gel (phase 4) consiste à renoncer à ce rôle.
- **Timelock et multisignature hors du périmètre de la phase 1** : ils relèvent de la
  configuration du déploiement, pas du code du contrat. Au déploiement sur Arbitrum One,
  `METTEUR_A_JOUR` et `DEFAULT_ADMIN_ROLE` seront confiés à un `TimelockController`
  (7 jours) piloté par une multisignature. Le script de déploiement refuse Arbitrum One
  tant que ce dossier n'est pas accepté.

**Coût mesuré (gaz d'exécution L2, tests Foundry)** : émission ≈ 210 000, transfert
≈ 43 000, changement de statut ≈ 10 000, destruction ≈ 49 000. Coût réel : voir
ci-dessous.

## Déploiement sur Arbitrum Sepolia (2026-11-18)

**Adresses** : registre (proxy) `0x43bb930C544036027269B5Fb706b0088389D3524`,
implémentation `0xeF8735f2121d9C8f84F09Ee60161Fa87f4c90D28`, code vérifié sur Arbiscan
et Sourcify. Consignées dans
[contracts/deployments/](../../contracts/deployments/README.md).

**Choix du testnet**
- Adresses déployées : **un fichier JSON par réseau**, `contracts/deployments/<chainId>.json`,
  écrit par le script de déploiement et lisible par les futurs services et l'indexeur.
- Rôles : **une seule adresse de testnet** détient `DEFAULT_ADMIN_ROLE`,
  `GESTIONNAIRE_REVENDEURS` et `METTEUR_A_JOUR`. Les acteurs du scénario (revendeur,
  propriétaires) sont des **comptes jetables** créés à chaque exécution. La séparation
  des rôles relève du déploiement réel (timelock et multisignature).
- Clés : keystore chiffré de Foundry, mot de passe dans un fichier hors dépôt.
- Le script de déploiement **refuse de s'exécuter sans `--sender`**. Raison : un premier
  déploiement a attribué les rôles à l'expéditeur fictif de Foundry, une adresse que
  personne ne contrôle ; sur Arbitrum One, l'erreur aurait rendu le contrat
  inadministrable et non évolutif. Ce proxy (`0x8C6A…13FA`) est abandonné.

**Scénario de bout en bout** ([Scenario.s.sol](../../contracts/script/Scenario.s.sol)) :
autorisation d'un revendeur → émission → transfert → vol → retour actif → destruction →
révocation, IMEI fictif, passé sur Arbitrum Sepolia. La preuve de possession et la
consultation par IMEI, également exigées au jalon 1 → 2, ne sont pas couvertes : elles
dépendent de l'attestation (0006) et du service de consultation (0008).

**Coût réel** (mesure du 2026-11-18 16:15 UTC, [mesurer_couts.py](../../contracts/script/mesurer_couts.py)) :
gaz lu dans les reçus d'Arbitrum Sepolia, projeté sur Arbitrum One au prix de base du
moment (0,020 gwei) avec la part L1 estimée par le NodeInterface d'Arbitrum One ;
ETH = 1 762 $.

| Opération | Gaz total | dont part L1 sur One | Coût sur One | Pour 10 000 |
|---|--:|--:|--:|--:|
| Émission | 237 988 + 2 856 | 2 856 | 0,0085 $ | 85 $ |
| Transfert | 64 748 + 2 037 | 2 037 | 0,0024 $ | 24 $ |
| Changement de statut (vol, retour actif) | 36 238 + 1 770 | 1 770 | 0,0013 $ | 13 $ |
| Destruction | 59 897 + 1 495 | 1 495 | 0,0022 $ | 22 $ |
| Autorisation d'un revendeur | 79 348 + 2 307 | 2 307 | 0,0029 $ | — |
| Révocation d'un revendeur | 34 622 + 1 493 | 1 493 | 0,0013 $ | — |
| Déploiement (implémentation + proxy) | 2 804 667 + 61 646 | 61 646 | 0,10 $ | — |

Lecture :
- Le coût est dominé par l'**exécution L2** ; la part L1 représente 1 à 5 % (elle était
  environ trois fois plus élevée le matin du même jour, sans changer l'ordre de
  grandeur).
- Sur Arbitrum Sepolia, le prix L1 est nul : le testnet ne facture pas la part L1, seule
  la projection sur Arbitrum One la donne.
- Limites : transactions envoyées par des comptes classiques. Le passage par un compte
  ERC-4337 et un paymaster (décision 0004) ajoutera un surcoût par opération, à mesurer
  avec le paymaster. Le coût varie avec le prix de base d'Arbitrum One (congestion) et
  le cours de l'ETH.

**Données de test** : IMEI fictifs préfixés `00` (identifiant d'organisme réservé aux IMEI
de test, à confirmer auprès de la GSMA), chiffre de Luhn valide, pepper de test public.
Limite connue de Luhn : la transposition `09` ↔ `90` n'est pas détectée.

## Options écartées

- **Contrat non évolutif dès le départ** : plus sûr pour la mission 6, mais une faille
  découverte pendant le pilote imposerait une migration de tous les jetons.
- **Proxy sans timelock** : pouvoir immédiat de l'éditeur, contraire à la mission 6.
- **Jeton volé transférable** (le statut suivant le jeton) : un acquéreur pourrait recevoir
  un jeton volé ; rien ne justifie de céder un téléphone qu'on déclare volé.
- **Retour « volé → actif » interdit** : empêcherait la victime de corriger une erreur ou
  de signaler un téléphone retrouvé.
- **HMAC réservé à jamais après destruction** : une faute de saisie bloquerait
  définitivement l'IMEI d'un autre téléphone.
- **Pas de destruction du tout** : aucun moyen de corriger une émission erronée.

## Conséquences

- Jusqu'au gel, l'éditeur conserve un pouvoir de modification, encadré et visible.
- Le gel est un engagement de la roadmap (phase 4).
