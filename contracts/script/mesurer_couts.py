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

Opérations des comptes intelligents (ERC-4337) : une transaction `handleOps` du point
d'entrée v0.7 est décodée (opération du registre, déploiement du compte, paymaster ou non)
et son événement `UserOperationEvent` est lu : succès de l'opération (un échec n'annule pas
la transaction) et gaz facturé au payeur (paymaster ou compte).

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
HANDLE_OPS = "765e827f"  # handleOps((address,uint256,bytes,bytes,bytes32,uint256,bytes32,bytes,bytes)[],address)
USER_OPERATION_EVENT = "0x49628fd1471006c1482da88028e9ce4dbb080b815c9b0344d39e5a8e6ec1419f"
FONCTIONS_REGISTRE = {
    "9c7aa49e": "Statut",
    "23b872dd": "Transfert",
    "26d417ee": "Destruction",
    "903436e0": "Émission",
}
ETIQUETTES = {
    "autoriserRevendeur(address,bytes)": "Autorisation d'un revendeur",
    "emettre(address,bytes32,string)": "Émission",
    "transferFrom(address,address,uint256)": "Transfert",
    "detruire(uint256)": "Destruction",
    "revoquerRevendeur(address)": "Révocation d'un revendeur",
    "createProxyWithNonce(address,bytes,uint256)": "Déploiement d'un compte Safe (fabrique)",
    # Récupération par gardiens (décision 0015) : transactions relayées.
    "multiConfirmRecovery(address,address[],uint256,uint256,(address,bytes)[],bool)":
        "Récupération : confirmations de 2 gardiens + lancement du délai",
    "finalizeRecovery(address)": "Récupération : finalisation (nouvelle passkey propriétaire)",
    "createSigner(uint256,uint256,uint176)": "Déploiement du signataire WebAuthn d'une passkey",
    # Gouvernance du registre (décision 0005).
    "grantRole(bytes32,address)": "Attribution d'un rôle du registre",
    "renounceRole(bytes32,address)": "Renonciation à un rôle du registre",
    "transferOwnership(address)": "Transfert de propriété du paymaster",
    "execute(address,uint256,bytes,bytes32,bytes32)": "Exécution d'une opération du timelock (mise à jour)",
    "execTransaction→autoriserRevendeur(address,bytes)": "Autorisation d'un revendeur (Safe 2 sur 3)",
    "execTransaction→revoquerRevendeur(address)": "Révocation d'un revendeur (Safe 2 sur 3)",
}
SELECTEURS = {
    "2f2ff15d": "Attribution d'un rôle du registre",
    "36568abe": "Renonciation à un rôle du registre",
    "f2fde38b": "Transfert de propriété du paymaster",
}
EXEC_TRANSACTION = "6a761202"  # execTransaction de Safe v1.4.1
# Appel interne d'une transaction Safe relayée, selon son sélecteur.
APPELS_SAFE = {
    "0ba234d6": "Annulation d'une récupération (transaction Safe relayée)",
    "4aa2342e": "Autorisation d'un revendeur (Safe 2 sur 3)",
    "741f95d9": "Révocation d'un revendeur (Safe 2 sur 3)",
    "01d5062a": "Programmation d'une mise à jour dans le timelock (Safe 2 sur 3)",
    "c4d252f5": "Annulation d'une opération du timelock (Safe 2 sur 3)",
    "3ecf08cc": "Retrait des fonds du paymaster (Safe 2 sur 3)",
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


def _mot(octets, position):
    return int.from_bytes(octets[position:position + 32], "big")


def _octets_dynamiques(octets, base, champ):
    debut = base + _mot(octets, base + champ)
    longueur = _mot(octets, debut)
    return octets[debut + 32:debut + 32 + longueur]


def decoder_handle_ops(donnees):
    """Première opération d'un appel `handleOps` : expéditeur, déploiement, paymaster, appel."""
    octets = bytes.fromhex(donnees[10:])
    tableau = _mot(octets, 0)
    base = tableau + 32 + _mot(octets, tableau + 32)
    init_code = _octets_dynamiques(octets, base, 2 * 32)
    call_data = _octets_dynamiques(octets, base, 3 * 32)
    paymaster = _octets_dynamiques(octets, base, 7 * 32)
    signature = _octets_dynamiques(octets, base, 8 * 32)
    # callData = executeUserOp(to, value, data, operation) du module Safe 4337.
    appel = call_data[4:]
    interne = _octets_dynamiques(appel, 0, 2 * 32)
    selecteur = interne[:4].hex()
    operation = FONCTIONS_REGISTRE.get(selecteur, selecteur)
    if operation == "Statut":
        nouveau = _mot(interne, 4 + 32)
        operation = f"Statut → {STATUTS.get(nouveau, nouveau)}"
    return {
        "nombre": _mot(octets, tableau), "operation": operation, "deploiement": len(init_code) > 0,
        "sponsorise": len(paymaster) > 0, "octets_signature": len(signature),
    }


def evenement_user_op(recu):
    for journal in recu["logs"]:
        if journal["topics"] and journal["topics"][0] == USER_OPERATION_EVENT:
            donnees = bytes.fromhex(journal["data"][2:])
            return {"succes": _mot(donnees, 32) == 1, "cout": _mot(donnees, 64), "gaz": _mot(donnees, 96)}
    return None


def etiquette(tx):
    donnees = tx["transaction"].get("input") or "0x"
    if donnees[2:10] == HANDLE_OPS:
        op = decoder_handle_ops(donnees)
        libelle = f"Compte 4337 : {op['operation']}"
        if op["deploiement"]:
            libelle += " + déploiement du compte"
        return libelle + (" (sponsorisé)" if op["sponsorise"] else " (payé par le compte)")
    if donnees[2:10] == EXEC_TRANSACTION:
        interne = _octets_dynamiques(bytes.fromhex(donnees[10:]), 0, 2 * 32)[:4].hex()
        return APPELS_SAFE.get(interne, f"Transaction Safe relayée ({interne})")
    fonction = tx.get("function")
    if tx.get("transactionType") == "CREATE":
        return f"Déploiement {tx.get('contractName')}"
    if fonction is None and len(donnees) > 2:
        # Appel sans nom consigné (fait par une bibliothèque du script) : par sélecteur.
        selecteur = donnees[2:10]
        return SELECTEURS.get(selecteur, f"Appel {selecteur}")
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
        user_op = None
        if donnees[2:10] == HANDLE_OPS:
            user_op = evenement_user_op(recu)
            if user_op is None or not user_op["succes"]:
                sys.exit(f"Opération ERC-4337 absente ou échouée : {tx['hash']}")
        lignes.append({
            "operation": etiquette(tx), "hash": tx["hash"], "gaz": gaz, "gaz_l1": gaz_l1,
            "cout_test": gaz * prix_gaz, "gaz_l1_one": gaz_l1_one, "base_one": base_one,
            "cout_one": cout_one, "user_op": user_op,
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
    operations = [l for l in lignes if l["user_op"]]
    if operations:
        print("\nOpérations ERC-4337 : gaz que le point d'entrée facture au payeur (paymaster ou "
              "compte), préVérification et pénalité de gaz réservé incluses.\n")
        print("| Opération | Gaz de la transaction | Gaz facturé au payeur | Payé sur le testnet (ETH) |")
        print("|---|--:|--:|--:|")
        for l in operations:
            print(f"| {l['operation']} | {l['gaz']:,} | {l['user_op']['gaz']:,} "
                  f"| {l['user_op']['cout'] / 1e18:.9f} |")
    print("\nTransactions :")
    for l in lignes:
        print(f"- {l['operation']} : {l['hash']}")


if __name__ == "__main__":
    main()
