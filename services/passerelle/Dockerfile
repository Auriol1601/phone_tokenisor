# Passerelle de l'éditeur + SoftHSM2 (phase 1, décisions 0023 et 0024). Contexte de
# construction : la racine du dépôt (compose.yaml), car la passerelle réutilise le coffre du
# service de sponsoring (services/sponsoring/src) et le calcul du CID (attestation/src).
# Jeton PKCS#11 distinct, « phonetok-relais » : la clé de relais n'est ni celle du
# sponsoring, ni celle du pepper.
FROM node:22.22.0-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends softhsm2 python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

# Dépendances à la racine de /app : les modules de services/sponsoring/src les trouvent aussi.
WORKDIR /app
COPY services/passerelle/package.json services/passerelle/package-lock.json ./
RUN npm ci
COPY attestation/src/cid.ts attestation/src/ipfs.ts ./attestation/src/
COPY services/sponsoring/src ./services/sponsoring/src
COPY services/sponsoring/docker/initialiser-jeton.sh ./services/passerelle/docker/
COPY services/passerelle/tsconfig.json ./services/passerelle/
COPY services/passerelle/src ./services/passerelle/src
COPY services/passerelle/test ./services/passerelle/test

# Jeton SoftHSM2 et PIN : volume, jamais dans l'image ni dans le dépôt.
ENV COFFRE=pkcs11 \
    PKCS11_LIB=/usr/lib/softhsm/libsofthsm2.so \
    JETON_PKCS11=phonetok-relais \
    LIBELLE_CLE=relais-v1 \
    FICHIER_PIN=/var/lib/softhsm/pin-utilisateur \
    FICHIER_ETAT=/var/lib/passerelle/etat.json \
    JOURNAL=/var/log/passerelle/journal.jsonl \
    PORT=8070
VOLUME ["/var/lib/softhsm", "/var/lib/passerelle", "/var/log/passerelle"]
RUN mkdir -p /var/log/passerelle /var/lib/passerelle

WORKDIR /app/services/passerelle
EXPOSE 8070
CMD ["node", "src/serveur.ts"]
