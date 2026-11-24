# Licences du dépôt

Décision : [0018](docs/decisions/0018-licence-du-code.md).

| Contenu | Licence |
|---|---|
| **Code** : contrats, scripts et tests (`contracts/`, hors `contracts/lib/`), services, bibliothèques, scénario, applications | **Apache-2.0** : texte dans [LICENSE](LICENSE) |
| **Documentation** : constitution, dossiers de décision, recherche, sessions, README, modèle d'architecture | **CC BY 4.0** : <https://creativecommons.org/licenses/by/4.0/legalcode.fr> |
| **Code tiers** : sous-modules `contracts/lib/` (OpenZeppelin, forge-std), dépendances npm | sa propre licence, dans son répertoire |

Les contrats Safe (LGPL-3.0) et le module de récupération de Candide (GPL-3.0) ne sont pas
dans le dépôt : ils sont appelés sur la chaîne, par des interfaces redéclarées.

Toute contribution est faite sous la licence de la partie du dépôt qu'elle modifie
(Apache-2.0, section 5, pour le code).
