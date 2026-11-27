#!/bin/sh
# Crée le jeton PKCS#11 de SoftHSM2 (JETON_PKCS11, « phonetok-sponsoring » par défaut ;
# « phonetok-relais » pour la passerelle, décision 0024) et ses PIN aléatoires, une seule
# fois. Les PIN restent dans le volume /var/lib/softhsm (hors dépôt, hors image).
set -eu

JETON="${JETON_PKCS11:-phonetok-sponsoring}"
DOSSIER=/var/lib/softhsm
mkdir -p "$DOSSIER/tokens"
if softhsm2-util --show-slots | grep -q "Label:.*$JETON"; then
  echo "jeton « $JETON » déjà présent"
  exit 0
fi

umask 077
head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$DOSSIER/pin-responsable"
head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$DOSSIER/pin-utilisateur"
softhsm2-util --init-token --free --label "$JETON" \
  --so-pin "$(cat "$DOSSIER/pin-responsable")" --pin "$(cat "$DOSSIER/pin-utilisateur")"
echo "jeton « $JETON » créé ; PIN dans le volume $DOSSIER"
