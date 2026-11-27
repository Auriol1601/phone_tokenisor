#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Opérations de la Safe de l'éditeur, sans service de Safe (décision 0020).

Outil autonome : Python 3 (bibliothèque standard) et `cast` (Foundry). Il ne fait partie
d'aucun périmètre audité ; il ne modifie aucun contrat et ne détient aucune clé.

  preparer   construit une transaction Safe et l'écrit dans un fichier d'opération ;
  verifier   recalcule tout depuis le fichier, décode l'appel, contrôle l'état de la chaîne
             et affiche les condensats à comparer sur l'écran du portefeuille matériel ;
  signer     vérifie, puis fait signer par un portefeuille (cast : --ledger, --trezor, ou
             keystore de test) et ajoute la signature au fichier ;
  executer   assemble les signatures et relaie la transaction (n'importe quelle adresse) ;
  executer-timelock  exécute une opération échue du timelock (n'importe qui) ;
  examiner   examine une opération du timelock (mise à jour programmée) : contenu, échéance,
             implémentation visée et son code vérifié. Utilisable par n'importe qui ;
  autotest   recalcule les vecteurs connus d'Arbitrum Sepolia.

Exemples (depuis contracts/) :
  python -I script/operation_safe.py preparer revoquer-revendeur 0xAbc… --sortie op.json
  python -I script/operation_safe.py preparer alimenter-paymaster complement
  python -I script/operation_safe.py preparer alimenter-relais complement
  python -I script/operation_safe.py verifier op.json
  python -I script/operation_safe.py signer op.json -- --ledger
  python -I script/operation_safe.py executer op.json -- --account relais
  python -I script/operation_safe.py examiner 0x<id de l'opération>

Le nœud : option --rpc, sinon RPC_URL, sinon le nœud public d'Arbitrum Sepolia.
"""

import argparse
import datetime
import json
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request

FORMAT = "phonetok.operation-safe.1"
NOEUD_PAR_DEFAUT = "https://sepolia-rollup.arbitrum.io/rpc"
ZERO = "0x0000000000000000000000000000000000000000"
ZERO32 = "0x" + "00" * 32
SENTINELLE = "0x0000000000000000000000000000000000000001"  # liste chaînée des signataires Safe
EMPLACEMENT_IMPLEMENTATION = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc"
EXPLORATEURS = {421614: "https://sepolia.arbiscan.io", 42161: "https://arbiscan.io"}
CHAINES = {421614: "Arbitrum Sepolia (testnet)", 42161: "Arbitrum One"}

SIG_SCHEDULE = "schedule(address,uint256,bytes,bytes32,bytes32,uint256)"
SIG_EXEC_SAFE = (
    "execTransaction(address,uint256,bytes,uint8,uint256,uint256,uint256,address,address,bytes)"
)
EVT_CALL_SCHEDULED = (
    "CallScheduled(bytes32 indexed id,uint256 indexed index,address target,uint256 value,"
    "bytes data,bytes32 predecessor,uint256 delay)"
)

# Appels connus : signature, contrat attendu (clé du fichier de déploiement), libellé.
APPELS_SAFE = {
    "autoriserRevendeur(address,bytes)": ("registre", "Autoriser un revendeur"),
    "revoquerRevendeur(address)": ("registre", "Révoquer un revendeur"),
    SIG_SCHEDULE: ("timelock", "Programmer une opération dans le timelock"),
    "cancel(bytes32)": ("timelock", "Annuler une opération programmée"),
    # Paymaster en service, ou le précédent après une rotation de la clé de sponsoring (0021).
    "retirer(address,uint256)": (("paymaster", "paymasterPrecedent"), "Retirer des fonds du paymaster"),
    # Seul appel qui envoie de l'ETH depuis la Safe, et seulement au paymaster en service (0022).
    "deposer()": ("paymaster", "Alimenter le dépôt du paymaster"),
    "swapOwner(address,address,address)": ("multisig", "Remplacer un signataire de la Safe"),
    "addOwnerWithThreshold(address,uint256)": ("multisig", "Ajouter un signataire"),
    "removeOwner(address,address,uint256)": ("multisig", "Retirer un signataire"),
    "changeThreshold(uint256)": ("multisig", "Changer le seuil de la Safe"),
}
APPELS_TIMELOCK = {
    "upgradeToAndCall(address,bytes)": ("registre", "MISE À JOUR du code du registre"),
    "grantRole(bytes32,address)": (None, "Attribuer un rôle"),
    "revokeRole(bytes32,address)": (None, "Retirer un rôle"),
    "renounceRole(bytes32,address)": (None, "Renoncer à un rôle (le gel si METTEUR_A_JOUR)"),
    "updateDelay(uint256)": ("timelock", "Changer le délai du timelock"),
}


class Refus(Exception):
    """Contrôle échoué : l'opération ne doit pas être signée ni exécutée."""


# ---------------------------------------------------------------------------
# Outils
# ---------------------------------------------------------------------------

def cast(*args, entree=None):
    exe = os.environ.get("CAST") or shutil.which("cast") or shutil.which(
        os.path.expanduser("~/.foundry/bin/cast"))
    if not exe:
        raise Refus("cast (Foundry) introuvable : installer Foundry ou définir CAST")
    r = subprocess.run([exe, *map(str, args)], capture_output=True, text=True, input=entree,
                       encoding="utf-8")
    if r.returncode != 0:
        raise Refus(f"cast {args[0]} a échoué : {r.stderr.strip() or r.stdout.strip()}")
    return r.stdout.strip()


def keccak(valeur):
    return cast("keccak", valeur)


def encoder(types, *valeurs):
    return cast("abi-encode", f"f({types})", *valeurs)


def adr(a):
    return a.lower()


def selecteur(sig):
    return keccak(sig)[:10]


def lire_json(chemin):
    with open(chemin, encoding="utf-8") as f:
        return json.load(f)


def ecrire_json(chemin, objet):
    with open(chemin, "w", encoding="utf-8", newline="\n") as f:
        json.dump(objet, f, indent=2, ensure_ascii=False)
        f.write("\n")


class Contexte:
    """Nœud et fichier de déploiement du réseau."""

    def __init__(self, args):
        self.rpc = args.rpc or os.environ.get("RPC_URL") or NOEUD_PAR_DEFAUT
        self.chaine = int(cast("chain-id", "--rpc-url", self.rpc))
        chemin = args.deploiement or os.path.join("deployments", f"{self.chaine}.json")
        if not os.path.exists(chemin):
            raise Refus(f"fichier de déploiement absent : {chemin} (option --deploiement)")
        self.dep = lire_json(chemin)
        if int(self.dep["chainId"]) != self.chaine:
            raise Refus(f"{chemin} décrit la chaîne {self.dep['chainId']}, le nœud {self.chaine}")

    def appel(self, cible, sig, *valeurs):
        return cast("call", cible, sig, *valeurs, "--rpc-url", self.rpc)

    def contrat(self, nom):
        return self.dep.get(nom)

    def nom_de(self, adresse):
        for cle in ("registre", "timelock", "paymaster", "paymasterPrecedent", "multisig", "relais"):
            if self.dep.get(cle) and adr(self.dep[cle]) == adr(adresse):
                return cle
        return None

    def lien(self, adresse):
        base = EXPLORATEURS.get(self.chaine)
        return f"{base}/address/{adresse}#code" if base else adresse


# ---------------------------------------------------------------------------
# Condensats (calculés ici, indépendamment de la Safe et de son interface)
# ---------------------------------------------------------------------------

def condensats_safe(op):
    type_domaine = keccak("EIP712Domain(uint256 chainId,address verifyingContract)")
    type_tx = keccak(
        "SafeTx(address to,uint256 value,bytes data,uint8 operation,uint256 safeTxGas,"
        "uint256 baseGas,uint256 gasPrice,address gasToken,address refundReceiver,uint256 nonce)")
    domaine = keccak(encoder("bytes32,uint256,address", type_domaine, op["chainId"], op["safe"]))
    message = keccak(encoder(
        "bytes32,address,uint256,bytes32,uint8,uint256,uint256,uint256,address,address,uint256",
        type_tx, op["cible"], op["valeur"], keccak(op["donnees"]), op["operation"],
        op["safeTxGas"], op["baseGas"], op["gasPrice"], op["gasToken"], op["refundReceiver"],
        op["nonce"]))
    safe_tx = keccak("0x1901" + domaine[2:] + message[2:])
    return {"domaine": domaine, "message": message, "safeTx": safe_tx}


def donnees_typees(op):
    """Transaction Safe au format EIP-712 attendu par `cast wallet sign --data`."""
    return {
        "types": {
            "EIP712Domain": [{"name": "chainId", "type": "uint256"},
                             {"name": "verifyingContract", "type": "address"}],
            "SafeTx": [{"name": n, "type": t} for n, t in (
                ("to", "address"), ("value", "uint256"), ("data", "bytes"),
                ("operation", "uint8"), ("safeTxGas", "uint256"), ("baseGas", "uint256"),
                ("gasPrice", "uint256"), ("gasToken", "address"),
                ("refundReceiver", "address"), ("nonce", "uint256"))],
        },
        "primaryType": "SafeTx",
        "domain": {"chainId": int(op["chainId"]), "verifyingContract": op["safe"]},
        "message": {
            "to": op["cible"], "value": str(op["valeur"]), "data": op["donnees"],
            "operation": int(op["operation"]), "safeTxGas": str(op["safeTxGas"]),
            "baseGas": str(op["baseGas"]), "gasPrice": str(op["gasPrice"]),
            "gasToken": op["gasToken"], "refundReceiver": op["refundReceiver"],
            "nonce": str(op["nonce"]),
        },
    }


def donnees_mise_a_jour(implementation):
    """Identique à `Gouvernance.donneesMiseAJour` (vérifié par `autotest`)."""
    return cast("calldata", "upgradeToAndCall(address,bytes)", implementation, "0x")


def sel_mise_a_jour(implementation):
    """Identique à `Gouvernance.selMiseAJour` (vérifié par `autotest`)."""
    return keccak(encoder("string,address", "phonetok.mise-a-jour", implementation))


def id_operation(cible, valeur, donnees, predecesseur, sel):
    """`TimelockController.hashOperation`."""
    return keccak(encoder("address,uint256,bytes,bytes32,bytes32", cible, valeur, donnees,
                          predecesseur, sel))


# ---------------------------------------------------------------------------
# Décodage et contrôles
# ---------------------------------------------------------------------------

def decoder(donnees, connus):
    for sig in connus:
        if donnees[:10].lower() == selecteur(sig):
            if sig.endswith("()"):  # sans paramètre : rien à décoder, et rien d'autre admis
                return (sig, []) if len(donnees) == 10 else (None, None)
            return sig, json.loads(cast("decode-calldata", sig, donnees, "--json"))
    return None, None


class Rapport:
    def __init__(self):
        self.alertes = []
        self.refus = []

    def ok(self, texte):
        print(f"  [OK]      {texte}")

    def info(self, texte):
        print(f"            {texte}")

    def alerte(self, texte):
        self.alertes.append(texte)
        print(f"  [ALERTE]  {texte}")

    def refuse(self, texte):
        self.refus.append(texte)
        print(f"  [REFUS]   {texte}")


def implementation_actuelle(ctx, proxy):
    mot = cast("storage", proxy, EMPLACEMENT_IMPLEMENTATION, "--rpc-url", ctx.rpc)
    return "0x" + mot[-40:]


def statut_sourcify(chaine, adresse):
    url = f"https://sourcify.dev/server/v2/contract/{chaine}/{adresse}"
    requete = urllib.request.Request(url, headers={"User-Agent": "operation-safe/1",
                                                    "Accept": "application/json"})
    try:
        with urllib.request.urlopen(requete, timeout=20) as r:
            return json.load(r).get("match")
    except urllib.error.HTTPError as e:
        if e.code == 404:  # Sourcify répond 404 pour un contrat non vérifié
            return "non vérifié"
        return f"inconnu (HTTP {e.code})"
    except Exception as e:  # réseau indisponible : signalé, pas masqué
        return f"inconnu ({e.__class__.__name__})"


def statut_etherscan(chaine, adresse):
    cle = os.environ.get("ETHERSCAN_API_KEY")
    if not cle:
        return None
    url = (f"https://api.etherscan.io/v2/api?chainid={chaine}&module=contract"
           f"&action=getsourcecode&address={adresse}&apikey={cle}")
    try:
        with urllib.request.urlopen(url, timeout=20) as r:
            res = json.load(r).get("result") or [{}]
        return "vérifié" if res[0].get("SourceCode") else "NON vérifié"
    except Exception as e:
        return f"inconnu ({e.__class__.__name__})"


def controler_implementation(ctx, rap, implementation):
    """Contrôles d'une implémentation candidate du registre (décision 0005, étape 1)."""
    registre = ctx.contrat("registre")
    actuelle = implementation_actuelle(ctx, registre)
    rap.info(f"implémentation actuelle : {actuelle}")
    rap.info(f"implémentation visée    : {implementation}")
    rap.info(f"code à lire             : {ctx.lien(implementation)}")
    if adr(actuelle) == adr(implementation):
        rap.alerte("l'implémentation visée est déjà l'implémentation actuelle")
    code = cast("code", implementation, "--rpc-url", ctx.rpc)
    if code in ("0x", ""):
        rap.refuse("aucun code à l'adresse de l'implémentation visée")
        return
    rap.ok(f"code présent ({(len(code) - 2) // 2} octets)")
    try:
        uuid = ctx.appel(implementation, "proxiableUUID()(bytes32)")
        if adr(uuid) == adr(EMPLACEMENT_IMPLEMENTATION):
            rap.ok("implémentation UUPS (proxiableUUID conforme à ERC-1967)")
        else:
            rap.refuse(f"proxiableUUID inattendu : {uuid}")
    except Refus:
        rap.refuse("pas de proxiableUUID : la mise à jour bloquerait le registre")
    # Gel irréversible (0005) : getRoleAdmin est du code, lisible sur l'implémentation seule.
    maj = keccak("METTEUR_A_JOUR")
    try:
        admin = ctx.appel(implementation, "getRoleAdmin(bytes32)(bytes32)", maj)
        if adr(admin) == adr(maj):
            rap.ok("METTEUR_A_JOUR reste auto-administré (gel irréversible)")
        else:
            rap.refuse(f"METTEUR_A_JOUR administré par {admin} : le gel ne serait plus irréversible")
    except Refus:
        rap.refuse("getRoleAdmin illisible sur l'implémentation visée")
    precedentes = {adr(ctx.dep[k]) for k in ("implementationPrecedente",) if ctx.dep.get(k)}
    if adr(implementation) in precedentes:
        rap.alerte("retour à une implémentation antérieure du registre")
    s = statut_sourcify(ctx.chaine, implementation)
    if s in ("match", "exact_match"):
        rap.ok(f"code source vérifié sur Sourcify ({s})")
    else:
        rap.alerte(f"code source NON vérifié sur Sourcify (statut : {s})")
    e = statut_etherscan(ctx.chaine, implementation)
    if e is None:
        rap.info("Arbiscan : contrôler à la main que l'onglet « Contract » affiche le code")
    elif e == "vérifié":
        rap.ok("code source vérifié sur Arbiscan")
    else:
        rap.alerte(f"Arbiscan : code {e}")
    rap.info("le proposeur joint au dossier le résultat de CompatibiliteMiseAJour "
             "(disposition du stockage) et la différence de code depuis la version en place")


def controler_appel_timelock(ctx, rap, cible, valeur, donnees):
    sig, val = decoder(donnees, APPELS_TIMELOCK)
    if sig is None:
        rap.refuse(f"appel programmé inconnu ({donnees[:10]}) : ne pas signer")
        return
    attendu, libelle = APPELS_TIMELOCK[sig]
    print(f"\n  Appel programmé : {libelle}")
    rap.info(f"{sig} {val}")
    if int(valeur) != 0:
        rap.refuse("l'opération programmée envoie de l'ETH")
    nom = ctx.nom_de(cible)
    if attendu and nom != attendu:
        rap.refuse(f"cible {cible} : attendu le contrat « {attendu} », trouvé « {nom} »")
    elif nom is None:
        rap.refuse(f"cible inconnue du déploiement : {cible}")
    else:
        rap.ok(f"cible : {nom} ({cible})")
    if sig.startswith("upgradeToAndCall"):
        if val[1] not in ("0x", ""):
            rap.alerte(f"la mise à jour appelle aussi une fonction d'initialisation : {val[1]}")
        controler_implementation(ctx, rap, val[0])
    elif sig.startswith(("grantRole", "revokeRole", "renounceRole")):
        role = val[0]
        noms = {keccak(n): n for n in ("METTEUR_A_JOUR", "GESTIONNAIRE_REVENDEURS", "REVENDEUR")}
        noms[ZERO32] = "DEFAULT_ADMIN_ROLE"
        rap.alerte(f"opération sur les rôles : {noms.get(adr(role), role)} pour {val[1]} "
                   "(le gel et le changement de gestionnaire suivent leur propre procédure)")
    elif sig.startswith("updateDelay"):
        jours = int(val[0]) / 86400
        (rap.alerte if jours < 7 else rap.info)(f"nouveau délai : {jours:g} jours")


def controler_safe(ctx, rap, op, condensats):
    safe = op["safe"]
    if adr(safe) != adr(ctx.contrat("multisig")):
        rap.refuse(f"la Safe du fichier ({safe}) n'est pas celle du déploiement")
        return
    signataires = json.loads(cast("call", safe, "getOwners()(address[])", "--rpc-url", ctx.rpc,
                                  "--json"))[0]
    seuil = int(ctx.appel(safe, "getThreshold()(uint256)"))
    nonce = int(ctx.appel(safe, "nonce()(uint256)"))
    rap.info(f"Safe {safe} : {seuil} sur {len(signataires)}")
    if int(op["nonce"]) == nonce:
        rap.ok(f"nonce {nonce} : prochaine transaction de la Safe")
    elif int(op["nonce"]) < nonce:
        rap.refuse(f"nonce {op['nonce']} déjà consommé (nonce courant {nonce})")
    else:
        rap.alerte(f"nonce {op['nonce']} : {int(op['nonce']) - nonce} transaction(s) avant elle")
    sur_chaine = ctx.appel(safe, "getTransactionHash(address,uint256,bytes,uint8,uint256,uint256,"
                           "uint256,address,address,uint256)(bytes32)", op["cible"], op["valeur"],
                           op["donnees"], op["operation"], op["safeTxGas"], op["baseGas"],
                           op["gasPrice"], op["gasToken"], op["refundReceiver"], op["nonce"])
    if adr(sur_chaine) == adr(condensats["safeTx"]):
        rap.ok("condensat recalculé ici = condensat calculé par la Safe")
    else:
        rap.refuse(f"condensat de la Safe différent : {sur_chaine}")
    return signataires, seuil


def verifier_operation(ctx, op):
    """Contrôle complet d'un fichier d'opération. Renvoie (rapport, condensats, signataires, seuil)."""
    rap = Rapport()
    if op.get("format") != FORMAT:
        raise Refus(f"format de fichier inconnu : {op.get('format')}")
    print(f"Réseau : {CHAINES.get(ctx.chaine, ctx.chaine)} (chainId {ctx.chaine})")
    if int(op["chainId"]) != ctx.chaine:
        rap.refuse(f"le fichier vise la chaîne {op['chainId']}")
    print(f"Opération : {op.get('description', op.get('type'))}\n")
    print("Transaction Safe")
    if int(op["operation"]) != 0:
        rap.refuse("opération DELEGATECALL : jamais signée (scénario Bybit)")
    virement = op["donnees"] in ("0x", "")
    if int(op["valeur"]) != 0 and not virement and decoder(op["donnees"], APPELS_SAFE)[0] != "deposer()":
        rap.refuse("la transaction envoie de l'ETH depuis la Safe (seuls deposer() du paymaster "
                   "et le virement à l'adresse de relais le peuvent)")
    for champ in ("safeTxGas", "baseGas", "gasPrice"):
        if int(op[champ]) != 0:
            rap.refuse(f"{champ} non nul : remboursement de gaz non prévu")
    for champ in ("gasToken", "refundReceiver"):
        if adr(op[champ]) != adr(ZERO):
            rap.refuse(f"{champ} non nul : remboursement non prévu")
    condensats = condensats_safe(op)
    res = controler_safe(ctx, rap, op, condensats)
    signataires, seuil = res if res else ([], 0)

    sig, val = (None, None) if virement else decoder(op["donnees"], APPELS_SAFE)
    if virement:
        # Seul virement sans données permis : l'alimentation de l'adresse de relais (0024 § 5).
        print("\n  Appel : Alimenter l'adresse de relais de la passerelle (virement sans données)")
        if ctx.nom_de(op["cible"]) != "relais":
            rap.refuse(f"virement vers {op['cible']} : seule l'adresse de relais consignée (relais) "
                       "peut recevoir un virement de la Safe")
        else:
            rap.ok(f"cible : adresse de relais ({op['cible']})")
            controler_alimentation_relais(ctx, rap, op["cible"], int(op["valeur"]), signataires)
    elif sig is None:
        rap.refuse(f"appel inconnu ({op['donnees'][:10]}) : ne pas signer")
    else:
        attendu, libelle = APPELS_SAFE[sig]
        nom = ctx.nom_de(op["cible"])
        print(f"\n  Appel : {libelle}")
        rap.info(f"{sig} {val}")
        attendus = attendu if isinstance(attendu, tuple) else (attendu,)
        if nom not in attendus:
            rap.refuse(f"cible {op['cible']} : attendu « {' ou '.join(attendus)} », trouvé « {nom} »")
        else:
            rap.ok(f"cible : {nom} ({op['cible']})")
        controler_appel(ctx, rap, sig, val, signataires, op["cible"], int(op["valeur"]))

    if op.get("condensats") and op["condensats"] != condensats:
        rap.refuse("les condensats inscrits dans le fichier ne correspondent pas à son contenu")
    return rap, condensats, signataires, seuil


def controler_appel(ctx, rap, sig, val, signataires, cible=None, valeur=0):
    registre = ctx.contrat("registre")
    if sig.startswith("autoriserRevendeur"):
        revendeur, cle = val
        rap.info(f"revendeur : {revendeur}")
        rap.info(f"clé publique de signature des attestations : {cle}")
        if not (cle.startswith("0x04") and len(cle) == 2 + 130):
            rap.alerte("clé publique hors format P-256 non compressé (65 octets, 0x04…)")
        role = ctx.appel(registre, "REVENDEUR()(bytes32)")
        if ctx.appel(registre, "hasRole(bytes32,address)(bool)", role, revendeur) == "true":
            rap.alerte("déjà revendeur : l'opération remplace sa clé publique")
        interdits = {adr(ctx.dep.get(k, ZERO))
                     for k in ("deployeur", "paymasterSignataire", "paymasterSignatairePrecedent",
                               "relais")}
        if adr(revendeur) in interdits | {adr(s) for s in signataires}:
            rap.refuse("le revendeur est une adresse de l'éditeur (déploiement, sponsoring, relais, Safe)")
    elif sig.startswith("revoquerRevendeur"):
        role = ctx.appel(registre, "REVENDEUR()(bytes32)")
        if ctx.appel(registre, "hasRole(bytes32,address)(bool)", role, val[0]) != "true":
            rap.alerte(f"{val[0]} n'est pas revendeur : la révocation ne fera rien")
        else:
            rap.ok(f"{val[0]} est revendeur ; ses jetons émis restent valides (art. 7 règle 3)")
    elif sig == SIG_SCHEDULE:
        cible, valeur, donnees, pred, sel, delai = val
        minimum = int(ctx.appel(ctx.contrat("timelock"), "getMinDelay()(uint256)"))
        rap.info(f"délai demandé : {int(delai)} s (minimum du timelock : {minimum} s)")
        if int(delai) != minimum:
            rap.alerte("délai différent du minimum du timelock")
        if adr(pred) != adr(ZERO32):
            rap.alerte(f"l'opération dépend d'une autre : {pred}")
        ident = id_operation(cible, valeur, donnees, pred, sel)
        rap.info(f"identifiant de l'opération : {ident}")
        if ctx.appel(ctx.contrat("timelock"), "isOperation(bytes32)(bool)", ident) == "true":
            rap.refuse("cette opération existe déjà dans le timelock")
        controler_appel_timelock(ctx, rap, cible, valeur, donnees)
    elif sig == "cancel(bytes32)":
        tl = ctx.contrat("timelock")
        if ctx.appel(tl, "isOperationPending(bytes32)(bool)", val[0]) != "true":
            rap.refuse("aucune opération en attente avec cet identifiant")
        else:
            rap.ok("opération en attente : l'annulation la supprime")
            prog = trouver_programmation(ctx, val[0])
            if prog:
                print("\n  --- Opération qui sera annulée (pour information : ses refus et alertes"
                      "\n      ne bloquent pas l'annulation, ils peuvent la justifier) ---")
                controler_appel_timelock(ctx, Rapport(), prog["cible"], prog["valeur"],
                                         prog["donnees"])
                print("  --- fin de l'opération annulée ---")
    elif sig == "retirer(address,uint256)":
        vers, montant = val
        pm = cible or ctx.contrat("paymaster")
        solde = int(ctx.appel(pm, "solde()(uint256)").split()[0])
        rap.info(f"montant : {int(montant) / 1e18:.6f} ETH vers {vers} "
                 f"(dépôt actuel : {solde / 1e18:.6f} ETH)")
        if int(montant) > solde:
            rap.refuse("montant supérieur au dépôt")
        if ctx.nom_de(pm) == "paymasterPrecedent":
            rap.info("ancien paymaster (rotation de la clé de sponsoring, 0021) : son dépôt est rendu")
        elif int(montant) == solde and solde > 0:
            rap.alerte("vide le paymaster en service : le sponsoring s'arrête (mode de repli)")
    elif sig == "deposer()":
        controler_alimentation(ctx, rap, cible or ctx.contrat("paymaster"), valeur)
    elif sig.startswith("swapOwner"):
        precedent, ancien, nouveau = val
        rap.info(f"sortant : {ancien}")
        rap.info(f"entrant : {nouveau}")
        noms = [adr(s) for s in signataires]
        if adr(ancien) not in noms:
            rap.refuse("le signataire sortant n'est pas signataire")
        if adr(nouveau) in noms:
            rap.refuse("le signataire entrant l'est déjà")
        interdits = {adr(ctx.dep.get(k, ZERO))
                     for k in ("deployeur", "paymasterSignataire", "paymasterSignatairePrecedent",
                               "relais")}
        if adr(nouveau) in interdits:
            rap.refuse("le signataire entrant est l'adresse de déploiement, de sponsoring ou de relais "
                       "(0005, 0024)")
        attendu = SENTINELLE if noms and noms[0] == adr(ancien) else (
            noms[noms.index(adr(ancien)) - 1] if adr(ancien) in noms else None)
        if attendu and adr(precedent) != adr(attendu):
            rap.refuse(f"prédécesseur incorrect dans la liste des signataires : attendu {attendu}")
    elif sig.startswith(("addOwner", "removeOwner", "changeThreshold")):
        rap.alerte("modification de la composition de la Safe : procédure du dossier 0020")


def controler_alimentation(ctx, rap, pm, valeur):
    """Réapprovisionnement du paymaster en service par la Safe (0021 § 4, 0022)."""
    solde = int(ctx.appel(pm, "solde()(uint256)").split()[0])
    safe = int(cast("balance", ctx.contrat("multisig"), "--rpc-url", ctx.rpc))
    cible = int(ctx.dep.get("depotCiblePaymaster", 0))
    rap.info(f"montant : {valeur / 1e18:.6f} ETH envoyés par la Safe à deposer() du paymaster {pm}")
    rap.info(f"dépôt : {solde / 1e18:.6f} ETH → {(solde + valeur) / 1e18:.6f} ETH"
             + (f" (dépôt cible : {cible / 1e18:.6f} ETH)" if cible else ""))
    if valeur <= 0:
        rap.refuse("aucun montant envoyé : l'opération ne ferait rien")
    if valeur > safe:
        rap.refuse(f"solde de la Safe insuffisant : {safe / 1e18:.6f} ETH")
    else:
        rap.ok(f"solde de la Safe : {safe / 1e18:.6f} ETH")
    if not cible:
        rap.alerte("dépôt cible absent du fichier de déploiement (depotCiblePaymaster) : montant non contrôlé")
    elif solde + valeur > cible:
        rap.alerte(f"le dépôt dépasserait le dépôt cible de {(solde + valeur - cible) / 1e18:.6f} ETH "
                   "(perte maximale en cas de compromission de la clé : le dépôt, 0021 § 4)")
    else:
        rap.ok("le dépôt reste au plus égal au dépôt cible")


def controler_alimentation_relais(ctx, rap, relais, valeur, signataires):
    """Réapprovisionnement de l'adresse de relais de la passerelle par la Safe (0024 § 5)."""
    solde = int(cast("balance", relais, "--rpc-url", ctx.rpc))
    safe = int(cast("balance", ctx.contrat("multisig"), "--rpc-url", ctx.rpc))
    cible = int(ctx.dep.get("soldeCibleRelais", 0))
    rap.info(f"montant : {valeur / 1e18:.6f} ETH envoyés par la Safe à l'adresse de relais {relais}")
    rap.info(f"solde : {solde / 1e18:.6f} ETH → {(solde + valeur) / 1e18:.6f} ETH"
             + (f" (solde cible : {cible / 1e18:.6f} ETH)" if cible else ""))
    if valeur <= 0:
        rap.refuse("aucun montant envoyé : l'opération ne ferait rien")
    if valeur > safe:
        rap.refuse(f"solde de la Safe insuffisant : {safe / 1e18:.6f} ETH")
    else:
        rap.ok(f"solde de la Safe : {safe / 1e18:.6f} ETH")
    # L'adresse de relais n'a aucun pouvoir (0024 § 5) : ni clé de l'éditeur, ni rôle.
    autres = {adr(ctx.dep.get(k, ZERO)): k for k in ("deployeur", "paymasterSignataire",
                                                      "paymasterSignatairePrecedent", "multisig")}
    if adr(relais) in autres:
        rap.refuse(f"l'adresse de relais est aussi « {autres[adr(relais)]} » : elle doit être distincte")
    if adr(relais) in {adr(s) for s in signataires}:
        rap.refuse("l'adresse de relais est signataire de la Safe")
    registre = ctx.contrat("registre")
    roles = {"REVENDEUR": ctx.appel(registre, "REVENDEUR()(bytes32)"), "administrateur": ZERO32}
    for nom, role in roles.items():
        if ctx.appel(registre, "hasRole(bytes32,address)(bool)", role, relais) == "true":
            rap.refuse(f"l'adresse de relais a le rôle {nom} dans le registre")
    if not cible:
        rap.alerte("solde cible absent du fichier de déploiement (soldeCibleRelais) : montant non contrôlé")
    elif solde + valeur > cible:
        rap.alerte(f"le solde dépasserait le solde cible de {(solde + valeur - cible) / 1e18:.6f} ETH "
                   "(perte maximale si la clé de relais est compromise : son solde)")
    else:
        rap.ok("le solde reste au plus égal au solde cible")


def trouver_programmation(ctx, ident, depuis=None):
    """Retrouve l'événement CallScheduled d'une opération, du plus récent au plus ancien."""
    tl = ctx.contrat("timelock")
    dernier = int(cast("block-number", "--rpc-url", ctx.rpc))
    if depuis is None:
        horo = ctx.dep.get("horodatageGouvernance") or ctx.dep.get("horodatage")
        depuis = int(cast("find-block", horo, "--rpc-url", ctx.rpc)) if horo else 0
    pas = 9_000_000
    fin = dernier
    while fin >= depuis:
        debut = max(depuis, fin - pas + 1)
        sortie = cast("logs", "--from-block", debut, "--to-block", fin, "--address", tl,
                      EVT_CALL_SCHEDULED, ident, "--rpc-url", ctx.rpc, "--json")
        journaux = json.loads(sortie or "[]")
        if journaux:
            j = journaux[-1]
            cible, valeur, donnees, pred, delai = json.loads(cast(
                "decode-abi", "f()(address,uint256,bytes,bytes32,uint256)", j["data"],
                "--json"))
            return {"cible": cible, "valeur": valeur, "donnees": donnees, "predecesseur": pred,
                    "delai": delai, "bloc": int(j["blockNumber"], 16),
                    "transaction": j["transactionHash"]}
        fin = debut - 1
    return None


# ---------------------------------------------------------------------------
# Commandes
# ---------------------------------------------------------------------------

def preparer(args):
    ctx = Contexte(args)
    safe = ctx.contrat("multisig")
    p = args.parametres
    t = args.type
    valeur = 0
    if t == "autoriser-revendeur":
        cible, donnees = ctx.contrat("registre"), cast(
            "calldata", "autoriserRevendeur(address,bytes)", p[0], p[1])
        desc = f"Autoriser le revendeur {p[0]}"
    elif t == "revoquer-revendeur":
        cible, donnees = ctx.contrat("registre"), cast("calldata", "revoquerRevendeur(address)", p[0])
        desc = f"Révoquer le revendeur {p[0]}"
    elif t == "programmer-mise-a-jour":
        tl = ctx.contrat("timelock")
        delai = ctx.appel(tl, "getMinDelay()(uint256)").split()[0]
        cible = tl
        donnees = cast("calldata", SIG_SCHEDULE, ctx.contrat("registre"), 0,
                       donnees_mise_a_jour(p[0]), ZERO32, sel_mise_a_jour(p[0]), delai)
        desc = f"Programmer la mise à jour du registre vers {p[0]}"
    elif t == "annuler":
        cible, donnees = ctx.contrat("timelock"), cast("calldata", "cancel(bytes32)", p[0])
        desc = f"Annuler l'opération {p[0]} du timelock"
    elif t == "retirer-fonds":
        # retirer-fonds <vers> <montant en wei | tout> [paymaster] : par défaut le paymaster
        # en service ; après une rotation (0021), l'ancien, consigné sous paymasterPrecedent.
        cible = p[2] if len(p) > 2 else ctx.contrat("paymaster")
        if ctx.nom_de(cible) not in ("paymaster", "paymasterPrecedent"):
            raise Refus(f"{cible} n'est ni le paymaster ni le paymaster précédent consignés")
        montant = (ctx.appel(cible, "solde()(uint256)").split()[0] if p[1] == "tout" else p[1])
        donnees = cast("calldata", "retirer(address,uint256)", p[0], montant)
        quel = "l'ancien paymaster" if ctx.nom_de(cible) == "paymasterPrecedent" else "le paymaster"
        desc = f"Retirer {int(montant) / 1e18:g} ETH de {quel} ({cible}) vers {p[0]}"
    elif t == "alimenter-paymaster":
        # alimenter-paymaster <montant en wei | complement> : vers le paymaster en service seulement.
        cible = ctx.contrat("paymaster")
        if p[0] == "complement":
            objectif = int(ctx.dep.get("depotCiblePaymaster", 0))
            if not objectif:
                raise Refus("dépôt cible absent du fichier de déploiement (depotCiblePaymaster)")
            solde = int(ctx.appel(cible, "solde()(uint256)").split()[0])
            if solde >= objectif:
                raise Refus(f"dépôt déjà au dépôt cible ({solde / 1e18:g} ETH) : rien à compléter")
            valeur = objectif - solde
        else:
            valeur = int(p[0])
        donnees = cast("calldata", "deposer()")
        desc = f"Alimenter le dépôt du paymaster ({cible}) de {valeur / 1e18:g} ETH"
    elif t == "alimenter-relais":
        # alimenter-relais <montant en wei | complement> : virement sans données vers l'adresse
        # de relais de la passerelle consignée (0024 § 5), seule exception de ce genre.
        cible = ctx.contrat("relais")
        if not cible:
            raise Refus("adresse de relais absente du fichier de déploiement (relais)")
        if p[0] == "complement":
            objectif = int(ctx.dep.get("soldeCibleRelais", 0))
            if not objectif:
                raise Refus("solde cible absent du fichier de déploiement (soldeCibleRelais)")
            solde = int(cast("balance", cible, "--rpc-url", ctx.rpc))
            if solde >= objectif:
                raise Refus(f"solde déjà au solde cible ({solde / 1e18:g} ETH) : rien à compléter")
            valeur = objectif - solde
        else:
            valeur = int(p[0])
        donnees = "0x"
        desc = f"Alimenter l'adresse de relais ({cible}) de {valeur / 1e18:g} ETH"
    elif t == "remplacer-signataire":
        noms = json.loads(cast("call", safe, "getOwners()(address[])", "--rpc-url", ctx.rpc,
                               "--json"))[0]
        bas = [adr(s) for s in noms]
        if adr(p[0]) not in bas:
            raise Refus(f"{p[0]} n'est pas signataire de la Safe")
        i = bas.index(adr(p[0]))
        precedent = SENTINELLE if i == 0 else noms[i - 1]
        cible = safe
        donnees = cast("calldata", "swapOwner(address,address,address)", precedent, p[0], p[1])
        desc = f"Remplacer le signataire {p[0]} par {p[1]}"
    else:
        raise Refus(f"type inconnu : {t}")
    nonce = args.nonce if args.nonce is not None else int(ctx.appel(safe, "nonce()(uint256)"))
    op = {
        "format": FORMAT, "type": t, "description": desc, "parametres": p,
        "chainId": ctx.chaine, "safe": safe, "cible": cible, "valeur": str(valeur), "donnees": donnees,
        "operation": 0, "safeTxGas": "0", "baseGas": "0", "gasPrice": "0", "gasToken": ZERO,
        "refundReceiver": ZERO, "nonce": nonce,
        "preparee": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
    }
    op["condensats"] = condensats_safe(op)
    op["signatures"] = []
    sortie = args.sortie or f"operation-{ctx.chaine}-{nonce}-{t}.json"
    ecrire_json(sortie, op)
    print(f"Opération écrite dans {sortie}")
    print(f"  Safe{{Wallet}} : cible {cible}, valeur {valeur} wei, données {donnees}")
    print(f"  safeTxHash    : {op['condensats']['safeTx']}")
    return 0


def afficher_condensats(c):
    print("\nÀ COMPARER, caractère par caractère (début ET fin), avant de signer :")
    print(f"  Domain hash  (écran du portefeuille) : {c['domaine']}")
    print(f"  Message hash (écran du portefeuille) : {c['message']}")
    print(f"  safeTxHash   (Safe{{Wallet}}, mode message) : {c['safeTx']}")


def verifier(args):
    ctx = Contexte(args)
    op = lire_json(args.fichier)
    rap, cond, _, _ = verifier_operation(ctx, op)
    afficher_condensats(cond)
    return conclure(rap)


def conclure(rap):
    print()
    if rap.refus:
        print(f"RÉSULTAT : NE PAS SIGNER — {len(rap.refus)} refus.")
        return 2
    if rap.alertes:
        print(f"RÉSULTAT : {len(rap.alertes)} alerte(s) à lever par écrit avant de signer.")
        return 1
    print("RÉSULTAT : contrôles passés. Comparer les condensats sur l'écran du portefeuille.")
    return 0


def adresse_du_portefeuille(options):
    return cast("wallet", "address", *options)


def signature_valide(adresse, condensat, signature, mode):
    if mode == "eip712":
        cmd = ("wallet", "verify", "--no-hash", "--address", adresse, condensat, signature)
    else:
        cmd = ("wallet", "verify", "--address", adresse, condensat, signature)
    try:
        cast(*cmd)
        return True
    except Refus:
        return False


def signer(args):
    ctx = Contexte(args)
    op = lire_json(args.fichier)
    rap, cond, signataires, _ = verifier_operation(ctx, op)
    afficher_condensats(cond)
    if conclure(rap) == 2:
        return 2
    if rap.alertes and not args.alertes_levees:
        print("Alertes non levées : relancer avec --alertes-levees une fois chacune justifiée.")
        return 1
    adresse = adresse_du_portefeuille(args.portefeuille)
    if adr(adresse) not in {adr(s) for s in signataires}:
        raise Refus(f"{adresse} n'est pas signataire de la Safe")
    if any(adr(s["signataire"]) == adr(adresse) for s in op["signatures"]):
        raise Refus(f"{adresse} a déjà signé cette opération")
    print(f"\nSignataire : {adresse} ; mode {args.mode}.")
    if not args.oui:
        rep = input("Les condensats affichés par le portefeuille seront comparés. Taper OUI : ")
        if rep.strip() != "OUI":
            print("Abandon.")
            return 1
    if args.mode == "eip712":
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False,
                                         encoding="utf-8") as f:
            json.dump(donnees_typees(op), f)
            chemin = f.name
        try:
            signature = cast("wallet", "sign", "--data", "--from-file", chemin, *args.portefeuille)
        finally:
            os.unlink(chemin)
    else:
        signature = cast("wallet", "sign", cond["safeTx"], *args.portefeuille)
    if not signature_valide(adresse, cond["safeTx"], signature, args.mode):
        raise Refus("la signature obtenue ne correspond pas au condensat recalculé")
    op["signatures"].append({"signataire": adresse, "mode": args.mode, "signature": signature})
    ecrire_json(args.fichier, op)
    print(f"Signature ajoutée ({len(op['signatures'])}) dans {args.fichier}")
    return 0


def assembler(op, cond, signataires, seuil):
    retenues = []
    membres = {adr(s) for s in signataires}
    for s in op["signatures"]:
        if adr(s["signataire"]) not in membres:
            raise Refus(f"{s['signataire']} n'est plus signataire")
        if not signature_valide(s["signataire"], cond["safeTx"], s["signature"], s["mode"]):
            raise Refus(f"signature invalide de {s['signataire']}")
        octets = bytes.fromhex(s["signature"][2:])
        if len(octets) != 65:
            raise Refus(f"signature de {s['signataire']} : 65 octets attendus")
        v = octets[64] + (27 if octets[64] < 27 else 0)
        if s["mode"] == "message":
            v += 4  # Safe : signature eth_sign (v > 30)
        retenues.append((int(s["signataire"], 16), octets[:64] + bytes([v])))
    if len(retenues) < seuil:
        raise Refus(f"{len(retenues)} signature(s) valide(s) pour un seuil de {seuil}")
    retenues.sort()
    return "0x" + b"".join(o for _, o in retenues[:seuil]).hex()


def executer(args):
    ctx = Contexte(args)
    op = lire_json(args.fichier)
    rap, cond, signataires, seuil = verifier_operation(ctx, op)
    if conclure(rap) == 2:
        return 2
    signatures = assembler(op, cond, signataires, seuil)
    print(f"\n{seuil} signatures valides, relais par {adresse_du_portefeuille(args.portefeuille)}.")
    recu = json.loads(cast(
        "send", op["safe"], SIG_EXEC_SAFE, op["cible"], op["valeur"], op["donnees"],
        op["operation"], op["safeTxGas"], op["baseGas"], op["gasPrice"], op["gasToken"],
        op["refundReceiver"], signatures, *args.portefeuille, "--rpc-url", ctx.rpc, "--json"))
    succes = keccak("ExecutionSuccess(bytes32,uint256)")
    ok = recu.get("status") in ("0x1", 1) and any(
        adr(j["topics"][0]) == adr(succes) and adr(j["address"]) == adr(op["safe"])
        for j in recu.get("logs", []))
    op["execution"] = {"transaction": recu["transactionHash"],
                       "bloc": int(recu["blockNumber"], 16), "succes": ok}
    ecrire_json(args.fichier, op)
    base = EXPLORATEURS.get(ctx.chaine, "")
    print(f"Transaction : {base}/tx/{recu['transactionHash']}")
    if not ok:
        print("ÉCHEC : ExecutionSuccess absent.")
        return 2
    print("Exécutée (ExecutionSuccess).")
    if op["type"] == "programmer-mise-a-jour":
        print("Annonce publique à faire dans les 24 h (procédure de signature, § annonce).")
    return 0


def examiner(args):
    ctx = Contexte(args)
    tl = ctx.contrat("timelock")
    ident = args.identifiant
    print(f"Réseau : {CHAINES.get(ctx.chaine, ctx.chaine)} ; timelock {tl}")
    horo = int(ctx.appel(tl, "getTimestamp(bytes32)(uint256)", ident).split()[0])
    rap = Rapport()
    if horo == 0:
        print("Opération inconnue ou annulée.")
        return 2
    if horo == 1:
        print("Opération déjà exécutée.")
    else:
        maintenant = int(cast("block", "latest", "-f", "timestamp", "--rpc-url", ctx.rpc))
        quand = datetime.datetime.fromtimestamp(horo, datetime.timezone.utc)
        reste = horo - maintenant
        etat = (f"exécutable dans {reste // 86400} j {reste % 86400 // 3600} h "
                f"{reste % 3600 // 60} min" if reste > 0
                else "exécutable maintenant par n'importe qui")
        print(f"Échéance : {quand:%Y-%m-%d %H:%M} UTC ({etat})")
    prog = trouver_programmation(ctx, ident, args.depuis_bloc)
    if not prog:
        rap.refuse("événement CallScheduled introuvable (option --depuis-bloc)")
        return conclure(rap)
    print(f"Programmée au bloc {prog['bloc']}, transaction {prog['transaction']}")
    if adr(id_operation(prog["cible"], prog["valeur"], prog["donnees"], prog["predecesseur"],
                        sel_mise_a_jour_ou_zero(prog))) == adr(ident):
        rap.ok("identifiant recalculé depuis le contenu publié (sel de mise à jour du projet)")
    else:
        rap.info("sel hors convention du projet : identifiant non recalculé")
    controler_appel_timelock(ctx, rap, prog["cible"], prog["valeur"], prog["donnees"])
    return conclure(rap)


def sel_mise_a_jour_ou_zero(prog):
    sig, val = decoder(prog["donnees"], {"upgradeToAndCall(address,bytes)": None})
    return sel_mise_a_jour(val[0]) if sig else ZERO32


def executer_timelock(args):
    """Exécute une opération échue du timelock : ouvert à tous, sans signature de la Safe."""
    ctx = Contexte(args)
    tl = ctx.contrat("timelock")
    ident = args.identifiant
    if ctx.appel(tl, "isOperationReady(bytes32)(bool)", ident) != "true":
        raise Refus("opération non exécutable : délai en cours, annulée ou déjà exécutée")
    prog = trouver_programmation(ctx, ident, args.depuis_bloc)
    if not prog:
        raise Refus("événement CallScheduled introuvable (option --depuis-bloc)")
    sel = sel_mise_a_jour_ou_zero(prog)
    if adr(id_operation(prog["cible"], prog["valeur"], prog["donnees"], prog["predecesseur"],
                        sel)) != adr(ident):
        raise Refus("sel hors convention du projet : exécuter avec cast send")
    recu = json.loads(cast(
        "send", tl, "execute(address,uint256,bytes,bytes32,bytes32)", prog["cible"],
        prog["valeur"], prog["donnees"], prog["predecesseur"], sel, *args.portefeuille,
        "--rpc-url", ctx.rpc, "--json"))
    if recu.get("status") not in ("0x1", 1):
        raise Refus(f"transaction échouée : {recu.get('transactionHash')}")
    print(f"Exécutée : {EXPLORATEURS.get(ctx.chaine, '')}/tx/{recu['transactionHash']}")
    sig, val = decoder(prog["donnees"], {"upgradeToAndCall(address,bytes)": None})
    if sig:
        actuelle = implementation_actuelle(ctx, ctx.contrat("registre"))
        if adr(actuelle) != adr(val[0]):
            raise Refus(f"implémentation inattendue après exécution : {actuelle}")
        print(f"Implémentation du registre : {actuelle}")
    return 0


def autotest(args):
    """Vecteurs de la mise à jour du 2026-11-20 sur Arbitrum Sepolia."""
    ctx = Contexte(args)
    v = lire_json(args.vecteur)
    rap = Rapport()
    impl = v["nouvelleImplementation"]
    (rap.ok if adr(donnees_mise_a_jour(impl)) == adr(v["donnees"]) else rap.refuse)(
        "donnees = Gouvernance.donneesMiseAJour")
    (rap.ok if adr(sel_mise_a_jour(impl)) == adr(v["sel"]) else rap.refuse)(
        "sel = Gouvernance.selMiseAJour")
    ident = id_operation(v["registre"], 0, v["donnees"], v["predecesseur"], v["sel"])
    (rap.ok if adr(ident) == adr(v["idOperation"]) else rap.refuse)(
        "idOperation = TimelockController.hashOperation")
    sur_chaine = ctx.appel(v["timelock"], "hashOperation(address,uint256,bytes,bytes32,bytes32)"
                           "(bytes32)", v["registre"], 0, v["donnees"], v["predecesseur"], v["sel"])
    (rap.ok if adr(sur_chaine) == adr(ident) else rap.refuse)("idOperation = timelock sur la chaîne")
    for nonce in (0, 1, 7):
        op = {"chainId": ctx.chaine, "safe": v["multisig"], "cible": v["timelock"], "valeur": 0,
              "donnees": cast("calldata", SIG_SCHEDULE, v["registre"], 0, v["donnees"], ZERO32,
                              v["sel"], v["delai"]),
              "operation": 0, "safeTxGas": 0, "baseGas": 0, "gasPrice": 0, "gasToken": ZERO,
              "refundReceiver": ZERO, "nonce": nonce}
        safe = ctx.appel(op["safe"], "getTransactionHash(address,uint256,bytes,uint8,uint256,"
                         "uint256,uint256,address,address,uint256)(bytes32)", op["cible"], 0,
                         op["donnees"], 0, 0, 0, 0, ZERO, ZERO, nonce)
        (rap.ok if adr(safe) == adr(condensats_safe(op)["safeTx"]) else rap.refuse)(
            f"safeTxHash (nonce {nonce}) = Safe.getTransactionHash")
    prog = trouver_programmation(ctx, v["idOperation"])
    (rap.ok if prog and adr(prog["donnees"]) == adr(v["donnees"]) else rap.refuse)(
        "CallScheduled retrouvé et décodé")
    return 2 if rap.refus else 0


def principal():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    argv = sys.argv[1:]
    portefeuille = []
    if "--" in argv:
        i = argv.index("--")
        argv, portefeuille = argv[:i], argv[i + 1:]
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    aide_rpc = "URL du nœud (défaut : RPC_URL, sinon Arbitrum Sepolia public)"
    aide_dep = "fichier de déploiement (défaut : deployments/<chainId>.json)"
    ap.add_argument("--rpc", help=aide_rpc)
    ap.add_argument("--deploiement", help=aide_dep)
    # Les mêmes options sont acceptées après la sous-commande.
    commun = argparse.ArgumentParser(add_help=False)
    commun.add_argument("--rpc", default=argparse.SUPPRESS, help=aide_rpc)
    commun.add_argument("--deploiement", default=argparse.SUPPRESS, help=aide_dep)
    sp = ap.add_subparsers(dest="commande", required=True)

    def sous(nom, **options):
        return sp.add_parser(nom, parents=[commun], **options)

    p = sous("preparer", help="construire une opération")
    p.add_argument("type", choices=["autoriser-revendeur", "revoquer-revendeur",
                                    "programmer-mise-a-jour", "annuler", "retirer-fonds",
                                    "alimenter-paymaster", "alimenter-relais",
                                    "remplacer-signataire"])
    p.add_argument("parametres", nargs="*")
    p.add_argument("--nonce", type=int, help="nonce Safe (défaut : nonce courant)")
    p.add_argument("--sortie")
    p.set_defaults(f=preparer)
    p = sous("verifier", help="contrôler une opération avant signature")
    p.add_argument("fichier")
    p.set_defaults(f=verifier)
    p = sous("signer", help="vérifier puis signer (options du portefeuille après --)")
    p.add_argument("fichier")
    p.add_argument("--mode", choices=["eip712", "message"], default="eip712")
    p.add_argument("--alertes-levees", action="store_true")
    p.add_argument("--oui", action="store_true", help="sans confirmation (répétition seulement)")
    p.set_defaults(f=signer)
    p = sous("executer", help="relayer la transaction (options du relais après --)")
    p.add_argument("fichier")
    p.set_defaults(f=executer)
    p = sous("examiner", help="examiner une opération programmée du timelock")
    p.add_argument("identifiant")
    p.add_argument("--depuis-bloc", type=int)
    p.set_defaults(f=examiner)
    p = sous("executer-timelock",
                      help="exécuter une opération échue du timelock (options du relais après --)")
    p.add_argument("identifiant")
    p.add_argument("--depuis-bloc", type=int)
    p.set_defaults(f=executer_timelock)
    p = sous("autotest", help="vecteurs connus")
    p.add_argument("--vecteur", default=os.path.join("deployments", "mise-a-jour-421614.json"))
    p.set_defaults(f=autotest)
    args = ap.parse_args(argv)
    args.portefeuille = portefeuille
    if args.commande in ("signer", "executer", "executer-timelock") and not portefeuille:
        ap.error("options du portefeuille attendues après -- (ex. -- --ledger)")
    try:
        return args.f(args)
    except Refus as e:
        print(f"REFUS : {e}")
        return 2


if __name__ == "__main__":
    sys.exit(principal())
