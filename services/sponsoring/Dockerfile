# Service de sponsoring + SoftHSM2 (HSM logiciel, phase 1, décision 0021). La bibliothèque
# PKCS#11 est chargée dans le processus du service : ils vivent dans le même conteneur.
# Jeton distinct de celui du pepper (service de consultation) : coffres séparés.
FROM node:22.22.0-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends softhsm2 python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
COPY test ./test
COPY docker ./docker

# Jeton SoftHSM2 et PIN : volume, jamais dans l'image ni dans le dépôt.
ENV COFFRE=pkcs11 \
    PKCS11_LIB=/usr/lib/softhsm/libsofthsm2.so \
    JETON_PKCS11=phonetok-sponsoring \
    FICHIER_PIN=/var/lib/softhsm/pin-utilisateur \
    FICHIER_ETAT=/var/lib/sponsoring/etat.json \
    JOURNAL=/var/log/sponsoring/journal.jsonl \
    PORT=8090
VOLUME ["/var/lib/softhsm", "/var/lib/sponsoring", "/var/log/sponsoring"]
RUN mkdir -p /var/log/sponsoring /var/lib/sponsoring

EXPOSE 8090
CMD ["node", "src/serveur.ts"]
