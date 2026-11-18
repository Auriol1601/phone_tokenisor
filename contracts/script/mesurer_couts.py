"""Mesure le coût réel des transactions d'une exécution `forge script` sur Arbitrum.

Usage (depuis contracts/) :
    python -I script/mesurer_couts.py broadcast/Scenario.s.sol/421614/run-latest.json

Pour chaque transaction, lit le reçu sur le réseau de test et donne :
- le gaz total facturé, décomposé en exécution L2 et part L1 (`gasUsedForL1`, données
  publiées sur Ethereum, exprimées en unités de gaz L2). Sur Arbitrum Sepolia, le prix L1
  est nul (novembre 2026) : la part L1 n'y est pas facturée, seule la projection la donne ;
- le coût payé sur le testnet ;
- une projection sur Arbitrum One : même gaz d'exécution, part L1 estimée par le
  NodeInterface d'Arbitrum One pour les mêmes données d'appel (`gasEstimateL1Component`,
  appel en lecture seule, rien n'est déployé), au prix de base courant d'Arbitrum One ;
- l'équivalent en dollars au cours de l'ETH du moment.

Variables d'environnement :
- ARBITRUM_SEPOLIA_RPC_URL : RPC du réseau de test (obligatoire) ;
- ARBITRUM_ONE_RPC_URL : RPC d'Arbitrum One (défaut : RPC public) ;
- PRIX_ETH_USD : cours de l'ETH en dollars (défaut : lu sur CoinGecko).

Bibliothèque standard uniquement.
"""

import datetime
import json
import os
import sys
import time
import urllib.request

NODE_INTERFACE = "0x00000000000000000000000000000000000000c8"
SELECTEUR_L1 = "77d488a2"  # gasEstimateL1Component(address,bool,bytes)
STATUTS = {0: "actif", 1: "volé", 2: "perdu"}
ETIQUETTES = {
    "autoriserRevendeur(address,bytes)": "Autorisation d'un revendeur",
    "emettre(address,bytes32,string)": "Émission",
    "transferFrom(address,address,uint256)": "Transfert",
    "detruire(uint256)": "Destruction",
    "revoquerRevendeur(address)": "Révocation d'un revendeur",
}


def rpc(url, methode, params, essais=5):
    corps = json.dumps({"jsonrpc": "2.0", "id": 1, "method": methode, "params": params}).encode()
    requete = urllib.request.Request(url, corps, {"Content-Type": "application/json", "User-Agent": "mesure-couts"})
    for essai in range(essais):
        try:
            with urllib.request.urlopen(requete, timeout=30) as reponse:
                resultat = json.load(reponse)
            break
        except OSError:
            if essai == essais - 1:
                raise
            time.sleep(2 * (essai + 1))
    if "error" in resultat:
        raise RuntimeError(f"{methode} : {resultat['error']}")
    return resultat["result"]


def prix_eth_usd():
    if os.environ.get("PRIX_ETH_USD"):
        return float(os.environ["PRIX_ETH_USD"]), "PRIX_ETH_USD"
    url = "https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd"
    requete = urllib.request.Request(url, headers={"User-Agent": "mesure-couts"})
    with urllib.request.urlopen(requete, timeout=30) as reponse:
        return float(json.load(reponse)["ethereum"]["usd"]), "CoinGecko"


def mot(hex_sans_prefixe):
    return hex_sans_prefixe.rjust(64, "0")


def estimation_l1_one(url_one, destination, creation, donnees):
    """Part L1 (en gaz L2) et prix de base sur Arbitrum One pour ces données d'appel."""
    octets = donnees[2:] if donnees.startswith("0x") else donnees
    longueur = len(octets) // 2
    rembourrage = "0" * ((64 - len(octets) % 64) % 64)
    appel = (
        "0x" + SELECTEUR_L1
        + mot((destination or "0x0")[2:].lower())
        + mot("1" if creation else "0")
        + mot("60")  # position des données dynamiques
        + mot(format(longueur, "x"))
        + octets + rembourrage
    )
    retour = rpc(url_one, "eth_call", [{"to": NODE_INTERFACE, "data": appel}, "latest"])[2:]
    return int(retour[0:64], 16), int(retour[64:128], 16)


def etiquette(tx):
    fonction = tx.get("function")
    if tx.get("transactionType") == "CREATE":
        return f"Déploiement {tx.get('contractName')}"
    if fonction is None:
        return "Approvisionnement d'un compte jetable"
    if fonction == "modifierStatut(uint256,uint8)":
        nouveau = int(tx["transaction"]["input"][-64:], 16)
        return f"Statut → {STATUTS.get(nouveau, nouveau)}"
    return ETIQUETTES.get(fonction, fonction)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    execution = json.load(open(sys.argv[1], encoding="utf-8"))
    url_test = os.environ.get("ARBITRUM_SEPOLIA_RPC_URL") or sys.exit("ARBITRUM_SEPOLIA_RPC_URL manquant")
    url_one = os.environ.get("ARBITRUM_ONE_RPC_URL", "https://arb1.arbitrum.io/rpc")
    prix, source_prix = prix_eth_usd()
    chaine = int(rpc(url_test, "eth_chainId", []), 16)

    lignes = []
    for tx in execution["transactions"]:
        recu = rpc(url_test, "eth_getTransactionReceipt", [tx["hash"]])
        if recu is None or recu["status"] != "0x1":
            sys.exit(f"Transaction absente ou échouée : {tx['hash']}")
        gaz = int(recu["gasUsed"], 16)
        gaz_l1 = int(recu.get("gasUsedForL1", "0x0"), 16)
        prix_gaz = int(recu["effectiveGasPrice"], 16)
        donnees = tx["transaction"].get("input") or "0x"
        creation = tx.get("transactionType") == "CREATE"
        gaz_l1_one, base_one = estimation_l1_one(url_one, tx["transaction"].get("to"), creation, donnees)
        cout_one = (gaz - gaz_l1 + gaz_l1_one) * base_one
        lignes.append({
            "operation": etiquette(tx), "hash": tx["hash"], "gaz": gaz, "gaz_l1": gaz_l1,
            "cout_test": gaz * prix_gaz, "gaz_l1_one": gaz_l1_one, "base_one": base_one,
            "cout_one": cout_one,
        })

    maintenant = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    print(f"Mesure du {maintenant} — chaîne {chaine} — ETH = {prix:,.2f} $ ({source_prix})")
    print(f"Prix de base Arbitrum One : {lignes[0]['base_one'] / 1e9:.4f} gwei\n")
    print("| Opération | Gaz total | Exécution L2 | Part L1 | Coût testnet (ETH) "
          "| Part L1 sur One | Coût One (ETH) | Coût One ($) |")
    print("|---|--:|--:|--:|--:|--:|--:|--:|")
    for l in lignes:
        print(f"| {l['operation']} | {l['gaz']:,} | {l['gaz'] - l['gaz_l1']:,} | {l['gaz_l1']:,} "
              f"| {l['cout_test'] / 1e18:.9f} | {l['gaz_l1_one']:,} | {l['cout_one'] / 1e18:.9f} "
              f"| {l['cout_one'] / 1e18 * prix:.5f} |")
    print("\nTransactions :")
    for l in lignes:
        print(f"- {l['operation']} : {l['hash']}")


if __name__ == "__main__":
    main()
