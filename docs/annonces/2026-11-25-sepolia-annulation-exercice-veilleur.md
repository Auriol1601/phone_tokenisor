# Annulation d'une mise à jour non annoncée — Arbitrum Sepolia, 2026-11-25

> **Exercice sur le testnet** (décision [0022](../decisions/0022-veilleur-et-alertes.md)).
> Délai du timelock : 5 minutes. Délai d'annonce réduit à 60 secondes pour l'exercice, au
> lieu de 24 h. Signataires : keystores de test. Données fictives.

Le 2026-11-25 à 13:51 UTC, la Safe de l'éditeur a programmé une mise à jour du registre
**sans la faire précéder d'un avis**. L'opération simulait une programmation par deux
signataires compromis.

Le veilleur de l'éditeur l'a signalée à tous les signataires dès sa programmation, puis l'a
déclarée **non annoncée, donc suspecte**, une fois le délai d'annonce dépassé. Les
signataires ont appliqué la fiche réflexe « Mise à jour suspecte » : la Safe a **annulé**
l'opération à 13:53 UTC, deux minutes avant son échéance.

| Élément | Valeur |
|---|---|
| Réseau | Arbitrum Sepolia (chainId 421614) |
| Registre (proxy) | `0x43bb930C544036027269B5Fb706b0088389D3524` |
| Timelock | `0xedA9C667028f2eCda763e4e6CcFb7D5b49390465` |
| Identifiant de l'opération annulée | `0x7f0cd638c4c19ccac9ca8d68b33fd26f3941ff305795282a2abcedc11cb0a88c` |
| Implémentation visée | `0x5853478b584DcE895BA7B59f21e721f760472130`, une implémentation leurre (même code que `registre-audit-rc1`, non publiée sur Sourcify) |
| Programmée par la transaction | [`0x8a07…a1c9`](https://sepolia.arbiscan.io/tx/0x8a0733df68e356f1c13ef300502afbe11626578a67543fdfb2f0cf5d4913a1c9) (nonce 18 de la Safe) |
| Annulée par la transaction | [`0xf5f9…ece2`](https://sepolia.arbiscan.io/tx/0xf5f9cd82d4f7f77e49c4077b67b69d4b901736383713d089be1a923a498fece2) (nonce 19) |

**Ce qui ne change pas** : le registre, son implémentation `0x49FD…15a9`, les jetons et
leurs détenteurs. L'opération annulée n'existe plus dans le timelock.

**Vérifier soi-même** : `getTimestamp(<identifiant>)` vaut 0 sur le timelock (opération
inconnue ou annulée).

    cast call 0xedA9C667028f2eCda763e4e6CcFb7D5b49390465 "getTimestamp(bytes32)(uint256)" 0x7f0cd638c4c19ccac9ca8d68b33fd26f3941ff305795282a2abcedc11cb0a88c --rpc-url https://sepolia-rollup.arbitrum.io/rpc
