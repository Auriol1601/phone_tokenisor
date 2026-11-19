#!/usr/bin/env sh
# Vérification d'une preuve de possession (CU1, décision 0012) par un tiers, sans l'éditeur :
# uniquement `cast` (Foundry) et un nœud public, en lecture seule (eth_call).
#
#   sh script/verifier_preuve.sh deployments/preuve-possession-421614.json [url du nœud]
#
# 1. recalcule le condensat EIP-712 du défi à partir de ses champs ;
# 2. vérifie l'échéance, ownerOf(idJeton) == detenteur, le statut du jeton ;
# 3. appelle isValidSignature (ERC-1271) du compte détenteur.
# Le contrôle du nonce (à usage unique, tiré par le vérificateur) reste au vérificateur.
set -eu

FICHIER=$1
RPC=${2:-${ARBITRUM_SEPOLIA_RPC_URL:-https://sepolia-rollup.arbitrum.io/rpc}}

champ() { python -I -c "import json,sys; print(json.load(open(sys.argv[1]))[sys.argv[2]])" "$FICHIER" "$1"; }

CHAINE=$(champ chainId); REGISTRE=$(champ registre); ID=$(champ idJeton); DETENTEUR=$(champ detenteur)
NONCE=$(champ nonce); ECHEANCE=$(champ echeance); VERIFICATEUR=$(champ verificateur)
DIVULGATION=$(champ divulgation); SIGNATURE=$(champ signature)

[ "$(cast chain-id --rpc-url "$RPC")" = "$CHAINE" ] || { echo "REFUS : mauvaise chaîne"; exit 1; }

TYPE_DOMAINE=$(cast keccak "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)")
TYPE_DEFI=$(cast keccak "PreuveDePossession(uint256 idJeton,address detenteur,bytes32 nonce,uint64 echeance,string verificateur,bytes32 divulgation)")
DOMAINE=$(cast keccak "$(cast abi-encode "f(bytes32,bytes32,bytes32,uint256,address)" \
  "$TYPE_DOMAINE" "$(cast keccak PhoneTok)" "$(cast keccak 1)" "$CHAINE" "$REGISTRE")")
STRUCTURE=$(cast keccak "$(cast abi-encode "f(bytes32,uint256,address,bytes32,uint64,bytes32,bytes32)" \
  "$TYPE_DEFI" "$ID" "$DETENTEUR" "$NONCE" "$ECHEANCE" "$(cast keccak "$VERIFICATEUR")" "$DIVULGATION")")
CONDENSAT=$(cast keccak "0x1901${DOMAINE#0x}${STRUCTURE#0x}")
echo "Condensat EIP-712 : $CONDENSAT"

MAINTENANT=$(cast block latest -f timestamp --rpc-url "$RPC")
[ "$MAINTENANT" -le "$ECHEANCE" ] || echo "ATTENTION : défi expiré ($MAINTENANT > $ECHEANCE), refusé en usage réel"

DETENU_PAR=$(cast call "$REGISTRE" "ownerOf(uint256)(address)" "$ID" --rpc-url "$RPC")
[ "$(echo "$DETENU_PAR" | tr 'A-F' 'a-f')" = "$(echo "$DETENTEUR" | tr 'A-F' 'a-f')" ] \
  || { echo "REFUS : le jeton $ID est détenu par $DETENU_PAR"; exit 1; }

# ERC-1271 : la valeur magique 0x1626ba7e, sinon refus (le Safe rejette par GS024).
REPONSE=$(cast call "$DETENTEUR" "isValidSignature(bytes32,bytes)(bytes4)" "$CONDENSAT" "$SIGNATURE" \
  --rpc-url "$RPC" 2>/dev/null || echo "rejet")
[ "$REPONSE" = "0x1626ba7e" ] || { echo "REFUS : signature invalide ($REPONSE)"; exit 1; }

STATUT=$(cast call "$REGISTRE" "jeton(uint256)((bytes32,address,uint8,string))" "$ID" --rpc-url "$RPC" \
  | cut -d, -f3 | tr -d ' ')
case "$STATUT" in
  0) echo "VALIDE : $DETENTEUR détient le jeton $ID et a signé le défi" ;;
  1) echo "ALERTE : signature valide, mais le jeton $ID est déclaré VOLÉ"; exit 2 ;;
  2) echo "ALERTE : signature valide, mais le jeton $ID est déclaré PERDU"; exit 2 ;;
  *) echo "REFUS : statut inconnu ($STATUT)"; exit 1 ;;
esac
