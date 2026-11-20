# Déploiements

Un fichier par réseau, nommé d'après son identifiant de chaîne, écrit par
[script/Deployer.s.sol](../script/Deployer.s.sol) lors d'une diffusion réelle. Les
transactions détaillées sont dans `broadcast/Deployer.s.sol/<chainId>/`.

| Réseau | chainId | Registre (proxy) | Implémentation | Fichier |
|---|---|---|---|---|
| Arbitrum Sepolia | 421614 | [`0x43bb930C544036027269B5Fb706b0088389D3524`](https://sepolia.arbiscan.io/address/0x43bb930C544036027269B5Fb706b0088389D3524) | [`0xeF8735f2121d9C8f84F09Ee60161Fa87f4c90D28`](https://sepolia.arbiscan.io/address/0xeF8735f2121d9C8f84F09Ee60161Fa87f4c90D28#code) | [421614.json](421614.json) |

**Paymaster** ([script/DeployerPaymaster.s.sol](../script/DeployerPaymaster.s.sol), décision
0007) : [`0xFFE024B2823915B163f141e2EE8114E61C426085`](https://sepolia.arbiscan.io/address/0xFFE024B2823915B163f141e2EE8114E61C426085#code)
sur Arbitrum Sepolia, pour le point d'entrée v0.7 `0x0000000071727De22E5E9d8BAf0edAc6f37da032`.
Signataire du sponsoring et propriétaire : l'adresse de testnet ci-dessous. Code vérifié
sur Arbiscan et Sourcify. Clés `paymaster`, `paymasterSignataire` et `entryPoint` du
fichier JSON.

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

Rôles sur Arbitrum Sepolia : `DEFAULT_ADMIN_ROLE`, `GESTIONNAIRE_REVENDEURS` et
`METTEUR_A_JOUR` sont détenus par une seule adresse de testnet,
`0x267341DB1EE209465dC285e894a13BF847274391` (keystore Foundry `phonetok-sepolia`, hors
dépôt). Code vérifié sur Arbiscan et Sourcify.

## Déploiement abandonné

Proxy `0x8C6A8034F1AfcC362173dDbac0919d4bCE7B13FA` (implémentation
`0xb69DA7338b9e18d97CF481Dcb68F343162c4730b`), Arbitrum Sepolia, 2026-11-18 : déployé
sans `--sender`, ses rôles ont été attribués à l'expéditeur fictif de Foundry
(`0x1804c8AB1F12E6bbf3894d4083f33e07309d1f38`), que personne ne contrôle. Inutilisable,
à ignorer. Le script refuse désormais ce cas. Trace : `broadcast/Deployer.s.sol/421614/run-1795018175841.json`.

**Attention** : le fichier `<chainId>.json` est écrit pendant l'exécution du script,
avant l'envoi des transactions. Ne le commiter qu'après le message
`ONCHAIN EXECUTION COMPLETE & SUCCESSFUL`.
