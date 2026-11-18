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

## Options écartées

- **Contrat non évolutif dès le départ** : plus sûr pour la mission 6, mais une faille
  découverte pendant le pilote imposerait une migration de tous les jetons.
- **Proxy sans timelock** : pouvoir immédiat de l'éditeur, contraire à la mission 6.

## Conséquences

- Jusqu'au gel, l'éditeur conserve un pouvoir de modification, encadré et visible.
- Le gel est un engagement de la roadmap (phase 4).
