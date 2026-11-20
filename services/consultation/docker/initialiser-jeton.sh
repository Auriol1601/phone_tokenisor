#!/bin/sh
# Crée le jeton PKCS#11 « phonetok » de SoftHSM2 et ses PIN aléatoires, une seule fois.
# Les PIN restent dans le volume /var/lib/softhsm (hors dépôt, hors image).
set -eu

DOSSIER=/var/lib/softhsm
mkdir -p "$DOSSIER/tokens"
if softhsm2-util --show-slots | grep -q "Label:.*phonetok"; then
  echo "jeton « phonetok » déjà présent"
  exit 0
fi

umask 077
head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$DOSSIER/pin-responsable"
head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$DOSSIER/pin-utilisateur"
softhsm2-util --init-token --free --label phonetok \
  --so-pin "$(cat "$DOSSIER/pin-responsable")" --pin "$(cat "$DOSSIER/pin-utilisateur")"
echo "jeton « phonetok » créé ; PIN dans le volume $DOSSIER"
