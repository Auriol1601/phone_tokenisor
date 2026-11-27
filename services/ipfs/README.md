# Nœud IPFS de l'éditeur (phase 1)

Décision [0006](../../docs/decisions/0006-attestation.md). Un nœud **Kubo 0.43.1** en Docker
épingle les attestations chiffrées. Phase 1 : testnet, données fictives, un seul fournisseur
d'épinglage (le second, indépendant, est requis au pilote).

```sh
cd services/ipfs
docker compose up -d
curl -X POST http://127.0.0.1:5001/api/v0/version
```

| Accès | Adresse | Usage |
|---|---|---|
| API RPC | `127.0.0.1:5001` | dépôt (`/api/v0/add`), épinglage (`/api/v0/pin/ls`) ; jamais exposée |
| Passerelle | `127.0.0.1:8081` | lecture d'un bloc brut : `/ipfs/<cid>?format=raw` |

- Profil `server` (pas de découverte sur le réseau local) ; dépôt du nœud dans le volume `ipfs`.
- Le contenu est **chiffré** avant d'arriver ici : le nœud ne voit ni l'attestation en clair
  ni aucune clé (art. 7 règles 1 et 2). Les CID sont de toute façon publics, inscrits dans le
  registre.
- Une attestation tient dans un **bloc brut** (CIDv1 `raw`, SHA-256) : un lecteur contrôle les
  octets reçus contre le CID, sans faire confiance à la passerelle
  ([attestation/src/cid.ts](../../attestation/src/cid.ts)).
- L'API RPC reste derrière la **passerelle de l'éditeur** ([services/passerelle](../passerelle/README.md),
  décision 0024), qui joint le nœud par le réseau Docker `ipfs_default` : dépôts signés par
  un revendeur inscrit, lecture des seuls blocs épinglés. Au pilote, un second fournisseur
  indépendant épingle aussi, par l'API standard *IPFS Pinning Service* (configuré dans la
  passerelle).
