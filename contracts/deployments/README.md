# Déploiements

Un fichier par réseau, nommé d'après son identifiant de chaîne, écrit par
[script/Deployer.s.sol](../script/Deployer.s.sol) lors d'une diffusion réelle. Les
transactions détaillées sont dans `broadcast/Deployer.s.sol/<chainId>/`.

| Réseau | chainId | Registre (proxy) | Implémentation | Fichier |
|---|---|---|---|---|
| Arbitrum Sepolia | 421614 | [`0x43bb930C544036027269B5Fb706b0088389D3524`](https://sepolia.arbiscan.io/address/0x43bb930C544036027269B5Fb706b0088389D3524) | [`0x49FD205e2aB2B3D24892C6dc74C9B206774915a9`](https://sepolia.arbiscan.io/address/0x49FD205e2aB2B3D24892C6dc74C9B206774915a9#code) (depuis le 2026-11-25, code de `registre-audit-rc1` ; précédentes : [`0x90Da…10Ec`](https://sepolia.arbiscan.io/address/0x90Da6B5e6F868b4129c67996faBBbEe37d5510Ec#code), [`0xeF87…0D28`](https://sepolia.arbiscan.io/address/0xeF8735f2121d9C8f84F09Ee60161Fa87f4c90D28#code)) | [421614.json](421614.json) |

**Paymaster** ([script/DeployerPaymaster.s.sol](../script/DeployerPaymaster.s.sol), décisions
0007 et [0021](../../docs/decisions/0021-cle-de-sponsoring-en-coffre.md)) :
[`0x2de295354D80E7045b5BCbbc96D4622Aff8DDcC2`](https://sepolia.arbiscan.io/address/0x2de295354D80E7045b5BCbbc96D4622Aff8DDcC2#code)
sur Arbitrum Sepolia depuis le 2026-11-25, pour le point d'entrée v0.7
`0x0000000071727De22E5E9d8BAf0edAc6f37da032`. Code de `registre-audit-rc1`, vérifié sur
Sourcify (`exact_match`) et Arbiscan.
- Clé de sponsoring : `0x4c2cEe6F89DcEb3177B0e464a3b3916aC2566b65`, générée dans le coffre
  SoftHSM2 du [service de sponsoring](../../services/sponsoring/README.md), dont elle ne
  sort pas.
- Propriétaire : la Safe de l'éditeur, dès le déploiement.
- Clés du fichier JSON : `paymaster`, `paymasterSignataire`, `proprietairePaymaster` et
  `entryPoint`.
- **Dépôt cible** : `depotCiblePaymaster`, en wei (0,003 ETH sur Sepolia, décision
  [0021](../../docs/decisions/0021-cle-de-sponsoring-en-coffre.md) § 4). Il sert à
  `operation_safe.py preparer alimenter-paymaster complement` et aux seuils du
  [veilleur](../../services/veilleur/README.md) (50 % et 25 %).

Ce fichier est aussi la **référence du veilleur** (décision
[0022](../../docs/decisions/0022-veilleur-et-alertes.md)) : un écart entre la chaîne et ce
fichier (signataires, seuil, délai, implémentation, paymaster) reste en alerte jusqu'au
commit qui le met à jour.

**Paymaster précédent** : [`0xFFE024B2823915B163f141e2EE8114E61C426085`](https://sepolia.arbiscan.io/address/0xFFE024B2823915B163f141e2EE8114E61C426085)
(2026-11-18 au 2026-11-25). Sa clé était le keystore de l'adresse de testnet ; il appartient
à la Safe depuis le 2026-11-20. Son dépôt a été entièrement retiré par la Safe le
2026-11-25 ([opération](operations-421614/README.md)) : il est inerte. Clés
`paymasterPrecedent` et `paymasterSignatairePrecedent`.

[sponsoring-coffre-421614.json](sponsoring-coffre-421614.json) : vecteur d'une signature
du coffre, vérifié par `test/SponsoringCoffre.t.sol`.

Les contrats Safe (compte, module 4337, passkey) ne sont pas déployés par le projet : ils
existent déjà, aux mêmes adresses sur toutes les chaînes. Voir
[test/utils/CompteSafePasskey.sol](../test/utils/CompteSafePasskey.sol).

**Preuve de possession** ([script/PreuvePossession.s.sol](../script/PreuvePossession.s.sol),
décision 0012) : [preuve-possession-421614.json](preuve-possession-421614.json), vecteur
public — jeton n° 4 détenu par le compte Safe `0x668ff11cA68a180C24ed46c826623Ef0956696C9`,
défi EIP-712 et signature ERC-1271 de sa passkey simulée (non conservée), plus une signature
d'une autre passkey qui doit être refusée. Vérification : `sh script/verifier_preuve.sh`.

**Consultation par IMEI** ([script/JeuConsultation.s.sol](../script/JeuConsultation.s.sol),
décision 0013) : [consultation-421614.json](consultation-421614.json) — IMEI fictifs connus
des jetons n° 5 (actif), 6 (volé) et 7 (perdu), et un IMEI non tokénisé. HMAC par le pepper
de test public. Service : [services/consultation/](../../services/consultation/README.md).

## Gouvernance (décision 0005)

Depuis le 2026-11-20, sur Arbitrum Sepolia :

| Rôle | Détenteur |
|---|---|
| `DEFAULT_ADMIN_ROLE`, `METTEUR_A_JOUR` (registre) | timelock [`0xedA9C667028f2eCda763e4e6CcFb7D5b49390465`](https://sepolia.arbiscan.io/address/0xedA9C667028f2eCda763e4e6CcFb7D5b49390465#code) (`TimelockController` d'OpenZeppelin, **délai de 5 minutes** sur le testnet, 7 jours hors testnet), code vérifié sur Arbiscan et Sourcify |
| `GESTIONNAIRE_REVENDEURS` (registre), propriété du paymaster, proposeur et annulateur du timelock | Safe 2 sur 3 [`0x9c562DFD8dA2D5A10cbf454c2eBC4Ad2F9dFB00a`](https://sepolia.arbiscan.io/address/0x9c562DFD8dA2D5A10cbf454c2eBC4Ad2F9dFB00a) (Safe v1.4.1) |
| Exécution des opérations du timelock | tout le monde, après le délai |

Signataires de la Safe : trois keystores de test hors dépôt (`phonetok-signataire-1` à
`-3`), en tenant lieu des portefeuilles matériels de production. L'adresse de testnet
`0x267341DB1EE209465dC285e894a13BF847274391` (keystore `phonetok-sepolia`) n'a **plus aucun
rôle** : elle relaie et sert de bundler. Elle a signé le sponsoring jusqu'au 2026-11-25.
Clés `multisig`, `timelock`, `delaiTimelock`, `signataires`, `seuil` du fichier JSON.

**Mise à jour du 2026-11-20** : [mise-a-jour-421614.json](mise-a-jour-421614.json). La Safe
a programmé `upgradeToAndCall(0x90Da…10Ec)` ; l'exécution anticipée a été refusée ; un tiers
l'a exécutée après le délai. La nouvelle implémentation rend `METTEUR_A_JOUR`
auto-administré (gel irréversible).

**Mise à jour du 2026-11-25** (répétition de la procédure de signature, décision 0020) :
la Safe a programmé `upgradeToAndCall(0x49FD…15a9)` par l'outil autonome
[operation_safe.py](../script/operation_safe.py), sans service de Safe ; un tiers l'a
exécutée après le délai. Une mise à jour suspecte a été programmée puis annulée au cours du
même exercice. Fichiers : [repetition-signature-421614/](repetition-signature-421614/README.md).

**État de vérification du code relevé le 2026-11-25 sur Sourcify** (API v2) :
- vérifiés : le proxy, le timelock et `0x49FD…15a9` (`exact_match`) ;
- **non trouvés** : `0x90Da…10Ec`, `0xeF87…0D28` et le paymaster `0xFFE0…6085`, que ce
  dossier disait vérifiés. Le code reste lisible sur Arbiscan. Leur republication est
  reportée.

Avant le 2026-11-20, les trois rôles et la propriété du paymaster étaient détenus par
l'adresse de testnet.

## Déploiement abandonné

Proxy `0x8C6A8034F1AfcC362173dDbac0919d4bCE7B13FA` (implémentation
`0xb69DA7338b9e18d97CF481Dcb68F343162c4730b`), Arbitrum Sepolia, 2026-11-18 : déployé
sans `--sender`, ses rôles ont été attribués à l'expéditeur fictif de Foundry
(`0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38`), que personne ne contrôle. Inutilisable,
à ignorer. Le script refuse désormais ce cas. Trace : `broadcast/Deployer.s.sol/421614/run-1795018175841.json`.

**Attention** : le fichier `<chainId>.json` est écrit pendant l'exécution du script,
avant l'envoi des transactions. Ne le commiter qu'après le message
`ONCHAIN EXECUTION COMPLETE & SUCCESSFUL`.
