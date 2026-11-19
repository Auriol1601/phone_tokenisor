workspace "Système de tokénisation de téléphone reconditionné" "Modèle C4 conforme à la constitution (constitutions/mission.md, art. 3) : contexte, conteneurs et vues dynamiques (Émission, CU1, CU2, CU3)." {

    model {

        // ---------------------------------------------------------------
        // Personnes
        // ---------------------------------------------------------------
        revendeur = person "Revendeur de téléphone reconditionné" "Établit le lien entre la facture de vente et les informations du téléphone, et signe l'attestation d'origine à chaque vente." {
            properties {
                "Point ouvert" "Revendeurs agréés : qui autorise un revendeur à émettre des jetons ? (question ouverte, docs/decisions/README.md)"
            }
            tags "Point ouvert"
        }
        proprietaire = person "Propriétaire du téléphone reconditionné" "Déclare son appareil, détient le jeton et la clé de ses données, et prouve sa légitimité."
        acquereur = person "Acquéreur d'occasion" "Vérifie le statut d'un téléphone avant achat et reçoit le jeton lors de la cession."
        forcesOrdre = person "Forces de l'ordre / PLCC" "Reçoivent les éléments de traçage d'un appareil déclaré volé." {
            properties {
                "Point ouvert" "Déclaration de vol : validation (dépôt de plainte, PLCC) avant d'afficher le statut « volé » ? (question ouverte, docs/decisions/README.md)"
            }
            tags "Point ouvert"
        }

        // ---------------------------------------------------------------
        // Systèmes externes
        // ---------------------------------------------------------------
        ipfs = softwareSystem "IPFS" "Stocke les attestations chiffrées, adressées par leur contenu (CID)." {
            tags "Système externe"
        }
        blockchainPublique = softwareSystem "Arbitrum One (L2 Ethereum)" "Registre des jetons : unicité, propriété et transferts. Chaque jeton référence le CID IPFS de l'attestation chiffrée." {
            tags "Système externe"
        }

        // ---------------------------------------------------------------
        // Système étudié et ses conteneurs
        // ---------------------------------------------------------------
        systemeTokenisation = softwareSystem "Système de tokénisation de téléphone reconditionné" "Émet les jetons, gère les attestations et le registre de statut des appareils." {

            appRevendeur = container "Application revendeur" "Utilisée par le revendeur pour émettre l'attestation d'achat signée et le jeton lors d'une vente. Chiffre l'attestation côté navigateur." "Web, Next.js (proposé)" {
                tags "Proposition"
            }
            appProprietaire = container "Application / portefeuille propriétaire" "Détient la clé du portefeuille du jeton et la clé de chiffrement des données ; signe les défis, divulgue sélectivement les champs de l'attestation, transfère le jeton, déclare le vol. Compte intelligent ERC-4337 signé par passkey." "Flutter (proposé), compte Safe ERC-4337 protégé par passkey" {
                tags "Proposition"
            }
            apiBackend = container "API backend" "Interface serveur du système utilisée par les applications. Le périmètre exact de ses responsabilités reste à définir. Elle ne peut jamais déchiffrer seule les attestations. Indexe les événements du contrat et applique les règles de sponsoring du paymaster." "TypeScript, Node.js, viem (proposé)" {
                tags "Proposition"
            }
            serviceConsultation = container "Service de consultation IMEI" "Calcule HMAC(pepper, IMEI), interroge le registre et ne renvoie que le statut (non tokénisé, actif, volé). Point de centralisation assumé (décision 0001) : limitation de débit, journal d'audit, rotation du pepper." "HMAC-SHA-256 (proposé)" {
                properties {
                    "Point ouvert" "Accès au service : public et anonyme avec limitation, ou réservé aux comptes vérifiés ? (question ouverte, docs/decisions/README.md)"
                }
                tags "Proposition" "Point ouvert"
            }
            hsm = container "HSM / coffre-fort de clés" "Stocke le pepper utilisé pour calculer le HMAC de l'IMEI. Le pepper ne permet aucun déchiffrement." "KMS cloud ou HSM, clé non exportable (proposé)" {
                tags "Proposition" "Stockage"
            }
            smartContracts = container "Smart contracts du registre de jetons" "Code du projet déployé sur la blockchain publique : unicité, propriété, transferts et statut des jetons. Inclut le paymaster ERC-4337 qui sponsorise les frais (décision 0004)." "Solidity, ERC-721, OpenZeppelin, proxy UUPS + timelock (proposé)" {
                tags "Proposition"
            }
            baseIndex = container "Base d'index" "Cache HMAC(pepper, IMEI) → identifiant du jeton → statut, alimenté par les événements du contrat. La blockchain reste la source de vérité : l'index est reconstructible." "PostgreSQL (proposé)" {
                tags "Proposition" "Stockage"
            }
        }

        // ---------------------------------------------------------------
        // Relations — niveau contexte
        // ---------------------------------------------------------------
        revendeur -> systemeTokenisation "Établit un lien entre la facture de vente et les informations du téléphone, et signe l'attestation d'origine"
        proprietaire -> systemeTokenisation "Déclare son appareil et conserve les informations nécessaires à sa réclamation"
        acquereur -> systemeTokenisation "Consulte le statut d'un téléphone via son IMEI et reçoit le jeton lors de la cession"
        systemeTokenisation -> forcesOrdre "Fournit, à l'initiative du propriétaire, les éléments de traçage d'un appareil déclaré volé (divulgation sélective)"
        systemeTokenisation -> ipfs "Stocke les attestations chiffrées"
        systemeTokenisation -> blockchainPublique "Émet et transfère les jetons"
        forcesOrdre -> blockchainPublique "Identifie le revendeur émetteur désigné par le jeton, lorsque l'enquête se fait sans le propriétaire"
        forcesOrdre -> revendeur "Requiert les informations de l'attestation par la voie judiciaire normale, lorsque l'enquête se fait sans le propriétaire"

        // ---------------------------------------------------------------
        // Relations — niveau conteneurs
        // ---------------------------------------------------------------
        revendeur -> appRevendeur "Utilise pour signer l'attestation d'origine"
        proprietaire -> appProprietaire "Utilise pour prouver sa légitimité, céder le téléphone et déclarer un vol"
        acquereur -> appProprietaire "Vérifie la possession du jeton (défi) et reçoit le jeton lors de la cession"
        acquereur -> serviceConsultation "Saisit l'IMEI pour consulter le statut"

        appProprietaire -> appRevendeur "Communique l'adresse du portefeuille et la clé publique de chiffrement du propriétaire (ex. QR code)"
        appProprietaire -> acquereur "Renvoie la signature du défi et les champs divulgués de l'attestation"
        appRevendeur -> serviceConsultation "Fait calculer HMAC(pepper, IMEI) lors de l'émission"
        appRevendeur -> apiBackend "Soumet l'attestation signée"
        appRevendeur -> smartContracts "Émet le jeton"
        appProprietaire -> smartContracts "Transfère le jeton et met à jour son statut"
        appProprietaire -> apiBackend "Dépose et récupère les attestations chiffrées"
        appProprietaire -> forcesOrdre "Transmet par divulgation sélective les éléments de traçage (IMEI, numéro de série, modèle, revendeur)"

        apiBackend -> ipfs "Stocke les attestations chiffrées"
        apiBackend -> baseIndex "Alimente l'index"
        serviceConsultation -> hsm "Utilise le pepper pour calculer le HMAC de l'IMEI"
        serviceConsultation -> baseIndex "Recherche le jeton par HMAC"
        serviceConsultation -> smartContracts "Lit le statut du jeton"
        smartContracts -> blockchainPublique "Est déployé sur"
    }

    views {

        systemContext systemeTokenisation "SystemContext" "Vue contexte du système de tokénisation." {
            include *
            autoLayout
        }

        container systemeTokenisation "Conteneurs" "Conteneurs proposés du système de tokénisation. Technologies acceptées : constitutions/piletechnologique.md ; technologies proposées : docs/decisions/." {
            include *
            autoLayout
        }

        dynamic systemeTokenisation "Emission" "Émission du jeton lors d'une vente par le revendeur. Proposition : le chiffrement est fait côté application revendeur, pour le propriétaire et le revendeur (décision 0002), afin que le système ne voie jamais l'attestation en clair." {
            proprietaire -> appProprietaire "1. Ouvre son portefeuille"
            appProprietaire -> appRevendeur "2. Communique l'adresse du portefeuille et la clé publique de chiffrement"
            revendeur -> appRevendeur "3. Saisit la facture et les informations du téléphone (IMEI, numéro de série, modèle), puis signe l'attestation"
            appRevendeur -> serviceConsultation "4. Fait calculer HMAC(pepper, IMEI)"
            serviceConsultation -> hsm "5. Utilise le pepper"
            appRevendeur -> apiBackend "6. Soumet l'attestation signée, chiffrée pour le propriétaire et le revendeur"
            apiBackend -> ipfs "7. Stocke l'attestation chiffrée et obtient son CID"
            appRevendeur -> smartContracts "8. Émet le jeton (CID, HMAC) vers le portefeuille du propriétaire"
            smartContracts -> blockchainPublique "9. Enregistre le jeton"
            appRevendeur -> apiBackend "10. Signale l'émission (identifiant du jeton, HMAC)"
            apiBackend -> baseIndex "11. Indexe HMAC → identifiant du jeton"
            autoLayout
        }

        dynamic systemeTokenisation "CU1_PreuveLegitimite" "CU1 — Prouver sa légitimité. Côté vérificateur (acquéreur), le contrôle est fait par sa propre application portefeuille." {
            acquereur -> appProprietaire "1. Présente un défi aléatoire (ex. QR code)"
            proprietaire -> appProprietaire "2. Accepte de signer le défi et choisit les champs à révéler (modèle, date, revendeur)"
            appProprietaire -> apiBackend "3. Récupère l'attestation chiffrée"
            apiBackend -> ipfs "4. Lit l'attestation par son CID"
            appProprietaire -> acquereur "5. Renvoie la signature du défi et les champs divulgués, avec la signature du revendeur"
            appProprietaire -> smartContracts "6. (Côté vérificateur) Vérifie que l'adresse signataire détient le jeton"
            autoLayout
        }

        dynamic systemeTokenisation "CU2_Cession" "CU2 — Céder un téléphone sans facture." {
            acquereur -> serviceConsultation "1. Saisit l'IMEI du téléphone"
            serviceConsultation -> hsm "2. Calcule HMAC(pepper, IMEI)"
            serviceConsultation -> baseIndex "3. Recherche le jeton par HMAC"
            serviceConsultation -> smartContracts "4. Lit le statut du jeton"
            proprietaire -> appProprietaire "5. Prouve sa possession en signant un défi aléatoire (CU1)"
            appProprietaire -> smartContracts "6. Transfère le jeton à l'acquéreur"
            smartContracts -> blockchainPublique "7. Enregistre le transfert"
            acquereur -> appProprietaire "8. Reçoit le jeton et hérite de l'historique"
            autoLayout
        }

        dynamic systemeTokenisation "CU3_DeclarationVol" "CU3 — Déclarer un vol, avec le propriétaire." {
            proprietaire -> appProprietaire "1. Déclare le vol"
            appProprietaire -> smartContracts "2. Passe le statut du jeton à « volé »"
            smartContracts -> blockchainPublique "3. Enregistre le statut"
            acquereur -> serviceConsultation "4. Consulte le statut via l'IMEI"
            serviceConsultation -> smartContracts "5. Lit le statut « volé »"
            appProprietaire -> forcesOrdre "6. Transmet IMEI, numéro de série, modèle et revendeur par divulgation sélective"
            autoLayout
        }

        dynamic systemeTokenisation "CU3_SansProprietaire" "CU3 — Enquête sans le propriétaire : passage par le revendeur émetteur." {
            forcesOrdre -> blockchainPublique "1. Identifie le revendeur émetteur désigné par le jeton"
            forcesOrdre -> revendeur "2. Requiert les informations par la voie judiciaire normale"
            autoLayout
        }

        styles {
            element "Person" {
                shape Person
                background #08427b
                color #ffffff
            }
            element "Software System" {
                background #1168bd
                color #ffffff
            }
            element "Container" {
                background #438dd5
                color #ffffff
            }
            element "Stockage" {
                shape Cylinder
            }
            element "Système externe" {
                background #999999
                color #ffffff
            }
            element "Point ouvert" {
                stroke #d9822b
                strokeWidth 5
            }
            element "Proposition" {
                border dashed
            }
        }
    }
}
