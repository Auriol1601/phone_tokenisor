#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Publie le code source d'un contrat déployé sur Sourcify (API v2), sans clé d'API.

Étape 1 de la procédure de mise à jour (décisions 0005 et 0020) : le code de la nouvelle
implémentation est vérifiable par tous avant toute proposition. `forge verify-contract
--verifier sourcify` interroge Etherscan avec Foundry 1.5.1 et échoue sans clé : ce script
soumet directement l'entrée JSON standard du compilateur. Sourcify transmet aussi la
vérification à Etherscan (Arbiscan).

  python -I script/publier_sourcify.py <adresse> <src/Fichier.sol:Contrat> <hash de la tx de création>
         [--chaine 421614]

Lancé depuis contracts/, avec `forge` (Foundry) dans le PATH. Code de sortie 0 si le contrat
est vérifié (`match` ou `exact_match`).
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request

API = "https://sourcify.dev/server"
ENTETES = {"Content-Type": "application/json", "User-Agent": "publier-sourcify/1"}


def forge(*args):
    exe = shutil.which("forge") or os.path.expanduser("~/.foundry/bin/forge")
    env = dict(os.environ, ETHERSCAN_API_KEY=os.environ.get("ETHERSCAN_API_KEY", "inutilise"))
    r = subprocess.run([exe, *args], capture_output=True, text=True, encoding="utf-8", env=env)
    if r.returncode != 0:
        sys.exit(f"forge {args[0]} a échoué : {r.stderr.strip()}")
    return r.stdout


def requete(url, corps=None):
    donnees = json.dumps(corps).encode() if corps is not None else None
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=donnees, headers=ENTETES),
                                    timeout=60) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        return json.loads(e.read().decode() or "{}") | {"http": e.code}


def principal():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    ap.add_argument("adresse")
    ap.add_argument("contrat", help="src/Fichier.sol:Contrat")
    ap.add_argument("creation", help="hash de la transaction de création")
    ap.add_argument("--chaine", type=int, default=421614)
    a = ap.parse_args()

    deja = requete(f"{API}/v2/contract/{a.chaine}/{a.adresse}")
    if deja.get("match"):
        print(f"Déjà vérifié sur Sourcify : {deja['match']}")
        return 0
    entree = json.loads(forge("verify-contract", a.adresse, a.contrat,
                              "--show-standard-json-input"))
    metadonnees = json.loads(forge("inspect", a.contrat, "metadata"))
    corps = {"stdJsonInput": entree, "compilerVersion": metadonnees["compiler"]["version"],
             "contractIdentifier": a.contrat, "creationTransactionHash": a.creation}
    rep = requete(f"{API}/v2/verify/{a.chaine}/{a.adresse}", corps)
    if "verificationId" not in rep:
        sys.exit(f"Refus de Sourcify : {rep}")
    for _ in range(30):
        time.sleep(4)
        tache = requete(f"{API}/v2/verify/{rep['verificationId']}")
        if tache.get("isJobCompleted"):
            break
    statut = requete(f"{API}/v2/contract/{a.chaine}/{a.adresse}").get("match")
    print(f"Sourcify : {statut or 'NON vérifié'} — {API}/v2/contract/{a.chaine}/{a.adresse}")
    if tache.get("error"):
        print(f"Erreur : {tache['error']}")
    return 0 if statut in ("match", "exact_match") else 2


if __name__ == "__main__":
    sys.exit(principal())
