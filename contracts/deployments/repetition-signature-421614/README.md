# Répétition de la procédure de signature — Arbitrum Sepolia, 2026-11-25

Décision [0020](../../../docs/decisions/0020-signature-safe-editeur.md), § 10. Ce sont des
fichiers d'opération de [operation_safe.py](../../script/operation_safe.py), tels qu'ils
étaient après leur exécution : données publiques (appel, condensats, signatures,
transaction).

Les signataires sont des keystores de test hors dépôt (`phonetok-signataire-1` à `-4`), à
la place des portefeuilles matériels. Le relais est `phonetok-sepolia`, qui n'a aucun rôle.
Aucun service de Safe n'a été utilisé.

| Fichier | Nonce Safe | Opération | Modes de signature |
|---|--:|---|---|
| [1-programmer-mise-a-jour.json](1-programmer-mise-a-jour.json) | 5 | programmation de `upgradeToAndCall(0x49FD…15a9)` | EIP-712, message |
| [2-exercice-mise-a-jour-suspecte.json](2-exercice-mise-a-jour-suspecte.json) | 6 | exercice : retour à `0xeF87…0D28` (gel réversible) | EIP-712, EIP-712 |
| [3-annuler-mise-a-jour-suspecte.json](3-annuler-mise-a-jour-suspecte.json) | 7 | annulation de l'opération `0x2565…d19e` | EIP-712, EIP-712 |
| [4-autoriser-revendeur.json](4-autoriser-revendeur.json) | 8 | autorisation du revendeur fictif `0xc13D…e854` | EIP-712, EIP-712 |
| [5-revoquer-revendeur.json](5-revoquer-revendeur.json) | 9 | révocation du même revendeur | message, EIP-712 |
| [6-retirer-fonds.json](6-retirer-fonds.json) | 10 | retrait de 0,0001 ETH du paymaster | EIP-712, EIP-712 |
| [7-remplacer-signataire-3.json](7-remplacer-signataire-3.json) | 11 | S3 `0xc6b6…c5a9` remplacé par S4 `0x555A…9d88` | EIP-712, EIP-712 |
| [8-retablir-signataire-3.json](8-retablir-signataire-3.json) | 12 | S3 rétabli, signé par S4 et S1 | EIP-712, message |

La mise à jour programmée au nonce 5 (opération `0x67aa…1b33`) a été exécutée après le
délai de 5 minutes par `executer-timelock`, transaction `0x6398…257f`. Annonce :
[docs/annonces/2026-11-25-sepolia-mise-a-jour-registre.md](../../../docs/annonces/2026-11-25-sepolia-mise-a-jour-registre.md).

Pour relire une opération :

```sh
python -I script/operation_safe.py examiner 0x67aa248e394ec1003a620e4c6d1f370c30ee0882d8931cfecfe304b452071b33
python -I script/operation_safe.py verifier deployments/repetition-signature-421614/4-autoriser-revendeur.json
```

`verifier` refuse un fichier déjà exécuté (« nonce déjà consommé ») : c'est le
comportement attendu.

État final : la Safe a ses trois signataires d'origine, et le revendeur fictif est révoqué.
Le registre pointe vers `0x49FD…15a9`, le code de `registre-audit-rc1`.
