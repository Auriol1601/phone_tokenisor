# Service de consultation + SoftHSM2 (HSM logiciel, phase 1). La bibliothèque PKCS#11 est
# chargée dans le processus du service : ils vivent dans le même conteneur.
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

# Jetons SoftHSM2 et PIN : volume, jamais dans l'image ni dans le dépôt.
ENV PKCS11_LIB=/usr/lib/softhsm/libsofthsm2.so \
    JETON_PKCS11=phonetok \
    FICHIER_PIN=/var/lib/softhsm/pin-utilisateur \
    JOURNAL_AUDIT=/var/log/consultation/audit.jsonl \
    FICHIER_JETONS=/var/lib/consultation/jetons-api.json \
    PORT=8080
# Jetons d'API des revendeurs (empreintes seulement) : volume également.
VOLUME ["/var/lib/softhsm", "/var/lib/consultation", "/var/log/consultation"]
RUN mkdir -p /var/log/consultation /var/lib/consultation

EXPOSE 8080
CMD ["node", "src/serveur.ts"]
