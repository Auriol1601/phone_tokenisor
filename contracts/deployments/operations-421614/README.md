# Opérations de la Safe de l'éditeur — Arbitrum Sepolia

Fichiers d'opération de [operation_safe.py](../../script/operation_safe.py), tels qu'ils
étaient après leur exécution (règle de la décision
[0020](../../../docs/decisions/0020-signature-safe-editeur.md) § 9) : données publiques
seulement (appel, condensats, signatures, transaction). Ceux de la répétition du
2026-11-25 sont dans [repetition-signature-421614/](../repetition-signature-421614/README.md).

Signataires : keystores de test hors dépôt, à la place des portefeuilles matériels. Relais :
`phonetok-sepolia`, sans rôle.

| Fichier | Nonce Safe | Opération | Transaction |
|---|--:|---|---|
| [2026-11-25-retirer-fonds-ancien-paymaster.json](2026-11-25-retirer-fonds-ancien-paymaster.json) | 15 | rotation de la clé de sponsoring ([0021](../../../docs/decisions/0021-cle-de-sponsoring-en-coffre.md)) : retrait de tout le dépôt de l'ancien paymaster `0xFFE0…6085`, 0,00276 ETH, vers l'adresse de testnet ; signé par S1 et S2 en EIP-712 | [`0xb031…e62a`](https://sepolia.arbiscan.io/tx/0xb031d06fee9fa7e9cb980ec5c1929cfd11bb310d269d5af15fbdfe4303dde62a) |
| [2026-11-25-16-retirer-fonds-exercice-veilleur.json](2026-11-25-16-retirer-fonds-exercice-veilleur.json) | 16 | exercice du veilleur ([0022](../../../docs/decisions/0022-veilleur-et-alertes.md)) : retrait de 0,0023 ETH du dépôt vers la Safe ; dépôt sous 25 % ; S1, S2 (EIP-712) | [`0x1c6d…2776`](https://sepolia.arbiscan.io/tx/0x1c6d38dc316dfb0be4223404984f9653cf114c04fe8234f85492b28814e22776) |
| [2026-11-25-17-alimenter-paymaster.json](2026-11-25-17-alimenter-paymaster.json) | 17 | **réapprovisionnement** (`alimenter-paymaster complement`) : 0,00231931 ETH, dépôt ramené à 0,003 ETH ; S2 (message), S3 (EIP-712) | [`0x246a…5cf5`](https://sepolia.arbiscan.io/tx/0x246a2c57725881c26cb9276bebefd36640526f6d6f702a5c8802b31d72e85cf5) |
| [2026-11-25-18-programmer-mise-a-jour-non-annoncee.json](2026-11-25-18-programmer-mise-a-jour-non-annoncee.json) | 18 | exercice : mise à jour vers un leurre `0x5853…2130`, **sans avis** ; S1 (EIP-712), S3 (message) | [`0x8a07…a1c9`](https://sepolia.arbiscan.io/tx/0x8a0733df68e356f1c13ef300502afbe11626578a67543fdfb2f0cf5d4913a1c9) |
| [2026-11-25-19-annuler-mise-a-jour-non-annoncee.json](2026-11-25-19-annuler-mise-a-jour-non-annoncee.json) | 19 | annulation sur alerte du veilleur, avant l'échéance ([avis](../../../docs/annonces/2026-11-25-sepolia-annulation-exercice-veilleur.md)) ; S2, S3 (EIP-712) | [`0xf5f9…ece2`](https://sepolia.arbiscan.io/tx/0xf5f9cd82d4f7f77e49c4077b67b69d4b901736383713d089be1a923a498fece2) |
| [2026-11-25-20-remplacer-s3-par-s4.json](2026-11-25-20-remplacer-s3-par-s4.json) | 20 | exercice : remplacement de S3 par S4 ; S1 (EIP-712), S2 (message) | [`0xaab8…9ec1`](https://sepolia.arbiscan.io/tx/0xaab8f01fc8c0579e97dde01984fe95d62a95276df54e8be77264ba6515ed9ec1) |
| [2026-11-25-21-retablir-s3.json](2026-11-25-21-retablir-s3.json) | 21 | rétablissement de S3 ; S4 (EIP-712), S1 (message) | [`0x41e1…bbcc`](https://sepolia.arbiscan.io/tx/0x41e1ac5768471a8739905992c00ba36bee8835a37e7346912b01dab20ea1bbcc) |
| [2026-11-27-24-alimenter-relais.json](2026-11-27-24-alimenter-relais.json) | 24 | **alimentation de l'adresse de relais** de la passerelle ([0024](../../../docs/decisions/0024-passerelle-de-l-editeur.md)) : `alimenter-relais complement`, 0,002 ETH vers `0x7f23…6362`, virement sans données ; S1 (EIP-712), S2 (message) | [`0x85b3…4995`](https://sepolia.arbiscan.io/tx/0x85b3c6bfebf362f673e80bd0ebb9b00317f0dde08e5bfc3067040004fc694995) |
