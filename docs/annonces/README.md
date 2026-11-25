# Annonces publiques

Avis de l'éditeur sur la gouvernance du registre des jetons (décision
[0020](../decisions/0020-signature-safe-editeur.md), § 6). Ils couvrent :
- toute **mise à jour programmée** dans le timelock ;
- toute **annulation** ;
- tout **changement de signataire** de la Safe ;
- et, en phase 4, le **gel** des mises à jour, annoncé au moins 30 jours avant
  ([0005](../decisions/0005-contrat-du-registre.md)).

Règles :
- un avis par événement : `AAAA-MM-JJ-<réseau>-<objet>.md` ;
- publié dans ce dossier **et** sur le site de l'éditeur, dans les **24 h** qui suivent la
  programmation ;
- rédigé par le proposeur, relu par un autre signataire ;
- les revendeurs pilotes sont prévenus directement.

Une mise à jour programmée sans avis dans les 24 h est réputée suspecte : les signataires
l'annulent. Le [veilleur](../../services/veilleur/README.md) de l'éditeur cherche
l'**identifiant de l'opération** dans ces avis (décision
[0022](../decisions/0022-veilleur-et-alertes.md)) : chaque avis cite donc l'identifiant
complet.

## Avis

| Date | Réseau | Objet | Avis |
|---|---|---|---|
| 2026-11-25 | Arbitrum Sepolia (testnet) | Répétition : mise à jour du registre vers `0x49FD…15a9`, et annulation d'une mise à jour suspecte | [2026-11-25-sepolia-mise-a-jour-registre.md](2026-11-25-sepolia-mise-a-jour-registre.md) |
| 2026-11-25 | Arbitrum Sepolia (testnet) | Exercice du veilleur : annulation d'une mise à jour non annoncée (`0x7f0c…a88c`) | [2026-11-25-sepolia-annulation-exercice-veilleur.md](2026-11-25-sepolia-annulation-exercice-veilleur.md) |

## Modèle : mise à jour programmée

```markdown
# Mise à jour programmée du registre — <réseau>, <date>

Le <date> à <heure> UTC, la Safe de l'éditeur a programmé une mise à jour du registre des
jetons. Elle sera exécutable à partir du **<échéance> UTC**. Jusque-là, elle peut être
annulée, et chacun peut la vérifier.

| Élément | Valeur |
|---|---|
| Réseau | <Arbitrum One / Arbitrum Sepolia> (chainId <id>) |
| Registre (proxy) | <adresse> |
| Timelock | <adresse> |
| Identifiant de l'opération | <0x…> |
| Programmée par la transaction | <lien vers l'explorateur> |
| Exécutable à partir de | <AAAA-MM-JJ HH:MM> UTC |
| Implémentation actuelle | <adresse> (code : <lien>) |
| Implémentation visée | <adresse> (code vérifié : <lien Sourcify>, <lien Arbiscan>) |
| Version du code | étiquette git <étiquette>, commit <hash> |

**Pourquoi** : <raison en langage courant. Pour un correctif de sécurité : « correctif de
sécurité ; détails publiés après l'exécution »>.

**Ce qui change** : <résumé> ; différence de code : <lien>.
**Ce qui ne change pas** : les jetons, leurs détenteurs, leur historique et leur statut.
La disposition du stockage est contrôlée par `CompatibiliteMiseAJour`.

**Audit** : <rapport, ou revue de la différence, ou « non audité : testnet »>.

**Vérifier soi-même**, avec Foundry et Python, depuis `contracts/` du dépôt public :

    python -I script/operation_safe.py --rpc <nœud> examiner <identifiant>

**Signaler un problème** : <contact d'alerte>. Une alerte fondée conduit à l'annulation.
```

## Modèle : annulation, changement de signataire

Mêmes éléments, en bref :
- l'identifiant de l'opération annulée, ou les adresses sortante et entrante, désignées par
  leur rôle (S1, S2, S3) ;
- la transaction ;
- la raison.
