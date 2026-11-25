# Mise à jour programmée du registre — Arbitrum Sepolia, 2026-11-25

> **Répétition sur le testnet** (décision [0020](../decisions/0020-signature-safe-editeur.md),
> § 10). Délai du timelock : 5 minutes au lieu de 7 jours. Signataires : keystores de test.
> Données fictives.

Le 2026-11-25 à 10:10 UTC, la Safe de l'éditeur a programmé une mise à jour du registre
des jetons. Elle est devenue exécutable le **2026-11-25 à 10:15 UTC**, et elle a été
exécutée à 10:16 UTC par une adresse sans aucun rôle.

| Élément | Valeur |
|---|---|
| Réseau | Arbitrum Sepolia (chainId 421614) |
| Registre (proxy) | `0x43bb930C544036027269B5Fb706b0088389D3524` |
| Timelock | `0xedA9C667028f2eCda763e4e6CcFb7D5b49390465` |
| Identifiant de l'opération | `0x67aa248e394ec1003a620e4c6d1f370c30ee0882d8931cfecfe304b452071b33` |
| Programmée par la transaction | [`0x4dab…b222`](https://sepolia.arbiscan.io/tx/0x4dab48851545894154846594ce88f8c4a89bb19efd84f6e817a53bb36274b222) |
| Exécutée par la transaction | [`0x6398…257f`](https://sepolia.arbiscan.io/tx/0x639895109ff1ed3f61d399433d696daf341f83c1fea0240d7dc01b8c61fd257f) |
| Implémentation précédente | [`0x90Da6B5e6F868b4129c67996faBBbEe37d5510Ec`](https://sepolia.arbiscan.io/address/0x90Da6B5e6F868b4129c67996faBBbEe37d5510Ec#code) |
| Implémentation visée | `0x49FD205e2aB2B3D24892C6dc74C9B206774915a9` (code vérifié : [Sourcify](https://sourcify.dev/server/v2/contract/421614/0x49FD205e2aB2B3D24892C6dc74C9B206774915a9), `exact_match` ; [Arbiscan](https://sepolia.arbiscan.io/address/0x49FD205e2aB2B3D24892C6dc74C9B206774915a9#code), vérification transmise par Sourcify, non relevée) |
| Version du code | étiquette git `registre-audit-rc1` |

**Pourquoi** : mettre le registre de Sepolia au niveau de la version candidate à l'audit,
et répéter la procédure de signature de 0020. Dans le dépôt, la source du registre ne
diffère de celle du commit `5bdac4a` (gouvernance, implémentation précédente) que par
l'en-tête de licence Apache-2.0 ([0018](../decisions/0018-licence-du-code.md)). Cet en-tête
entre dans les métadonnées compilées.

**Ce qui ne change pas** : les jetons, leurs détenteurs, leur historique et leur statut.
`CompatibiliteMiseAJour` est passé contre cette implémentation : 2 tests, sur une copie de
la chaîne.

**Audit** : non audité (testnet). La version `registre-audit-rc1` est celle soumise à
l'audit externe ([0019](../decisions/0019-preparation-audit-registre.md)).

**Vérifier soi-même** :

    python -I script/operation_safe.py --rpc https://sepolia-rollup.arbitrum.io/rpc examiner 0x67aa248e394ec1003a620e4c6d1f370c30ee0882d8931cfecfe304b452071b33

## Annulation d'une mise à jour suspecte (exercice)

Pendant la même répétition, une seconde opération a été programmée volontairement :
`0x256515456fd754af7f4c7c0f4354f2e86ff08d205154ebaad68a43e85a2bd19e`, un retour à
l'implémentation antérieure `0xeF87…0D28`. Elle simulait l'action de deux signataires
compromis.

L'examen public l'a **refusée** : `METTEUR_A_JOUR` n'y est pas auto-administré, donc le
gel serait redevenu réversible. Elle a aussi levé deux alertes : implémentation antérieure,
et code non vérifié sur Sourcify.

La Safe l'a **annulée** par la transaction
[`0x9baa…be18`](https://sepolia.arbiscan.io/tx/0x9baadc8cbe4db39dd05d845509325d0190697f0d638c169c31a326f851b1be18),
trois minutes avant son échéance.
