# Veilleur de l'éditeur (décision 0022) : lecture seule, aucune clé.
# Dépendance unique : viem (JavaScript pur). node_modules est copié du poste, sans npm.
FROM node:22.22.0-bookworm-slim

WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
COPY node_modules ./node_modules
COPY src ./src
COPY test ./test

ENV REFERENCE=/reference/421614.json \
    ANNONCES=/annonces \
    JOURNAL_SPONSORING=/journal/journal.jsonl \
    FICHIER_ETAT=/var/lib/veilleur/etat.json \
    DOSSIER_ALERTES=/var/log/veilleur
RUN mkdir -p /var/lib/veilleur /var/log/veilleur && chown node:node /var/lib/veilleur /var/log/veilleur
VOLUME ["/var/lib/veilleur", "/var/log/veilleur"]
USER node
CMD ["node", "src/veilleur.ts"]
