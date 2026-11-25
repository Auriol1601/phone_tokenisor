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
