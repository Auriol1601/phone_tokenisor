workspace "Système de tokénisation de téléphone reconditionné" "Modèle C4 conforme à la constitution (constitutions/mission.md, art. 3) : contexte, conteneurs (construits en phase 1 ou à construire pour le MVP), composants du registre et vues dynamiques. Décision 0023." {

    !identifiers hierarchical

    model {

        // ---------------------------------------------------------------
        // Personnes : acteurs de l'art. 3
        // ---------------------------------------------------------------
        revendeur = person "Revendeur de téléphone reconditionné" "Relie la facture de vente (FNE) au téléphone, signe l'attestation d'origine et émet le jeton à chaque vente." {
            properties {
                "Point ouvert" "Agrément des revendeurs au-delà du pilote (question ouverte, docs/decisions/README.md) ; au pilote : liste blanche tenue par la Safe de l'éditeur (0010)"
            }
            tags "Point ouvert"
        }
        proprietaire = person "Propriétaire du téléphone reconditionné" "Détient le jeton dans son compte protégé par passkey et la clé de ses données ; prouve sa légitimité, cède le téléphone, déclare un vol."
        acquereur = person "Acquéreur d'occasion" "Vérifie le statut d'un téléphone par son IMEI et la possession du vendeur avant l'achat, puis reçoit le jeton."
        forcesOrdre = person "Forces de l'ordre / PLCC" "Reçoivent les éléments de traçage d'un appareil déclaré volé." {
            properties {
                "Point ouvert" "Validation de la déclaration de vol (dépôt de plainte, PLCC) avant l'affichage du statut « volé » (question ouverte)"
            }
            tags "Point ouvert"
        }

        // Rôles qui ne sont pas de nouveaux acteurs de l'art. 3 (décisions 0015 et 0023).
        gardien = person "Proche gardien" "Utilisateur de l'application désigné par le propriétaire ; confirme une récupération du compte et remet sa part de la clé de chiffrement (0015)." {
            tags "Rôle"
        }
        signataires = person "Signataires de la Safe de l'éditeur (S1, S2, S3)" "Personnes de l'éditeur, qui opère le système de tokénisation. Gouvernent le registre sous timelock, la liste blanche des revendeurs et le paymaster ; publient les avis (0020)." {
            tags "Rôle" "Éditeur"
        }
        exploitant = person "Exploitant des services de l'éditeur" "Personne de l'éditeur : administre les jetons d'API des revendeurs, les blocages du sponsoring et les services ; reçoit les alertes (0021, 0022)." {
            tags "Rôle" "Éditeur"
        }

        // ---------------------------------------------------------------
        // Systèmes externes
        // ---------------------------------------------------------------
        ipfs = softwareSystem "IPFS" "Réseau de stockage adressé par le contenu (CID) ; un second fournisseur d'épinglage indépendant conserve aussi les attestations chiffrées." {
            tags "Système externe"
        }
        blockchainPublique = softwareSystem "Arbitrum One (L2 Ethereum)" "Blockchain publique : unicité, propriété, transferts et statut des jetons. Arbitrum Sepolia en phase 1." {
            tags "Système externe"
        }
        contratsTiers = softwareSystem "Contrats tiers audités" "Déployés une fois pour toutes, mêmes adresses sur toutes les chaînes : Safe v1.4.1 (comptes des utilisateurs et Safe 2 sur 3 de l'éditeur), module Safe 4337, signataire WebAuthn Safe, point d'entrée ERC-4337 v0.7, module de récupération Candide (0007, 0015)." "Solidity (Safe, eth-infinitism, Candide)" {
            tags "Système externe"
        }
        safeWallet = softwareSystem "Safe{Wallet}" "Interface web de Safe : voie courante de signature de la Safe de l'éditeur (0020)." {
            tags "Système externe"
        }
        courriel = softwareSystem "Fournisseur de courriel (SMTP)" "Remplaçable ; à choisir avec l'hébergement (0016, 0022)." {
            tags "Système externe" "À construire"
        }
        depotPublic = softwareSystem "Dépôt public et site de l'éditeur" "Code source (Apache-2.0), avis publics des opérations de gouvernance (docs/annonces), références des déploiements." {
            tags "Système externe"
        }

        // ---------------------------------------------------------------
        // Système étudié et ses conteneurs
        // ---------------------------------------------------------------
        systeme = softwareSystem "Système de tokénisation de téléphone reconditionné" "Émet les jetons, gère les attestations et le registre de statut des appareils." {

            // --- Applications (à construire pour le MVP, décision 0008) ---
            appRevendeur = container "Application revendeur" "Au comptoir : saisit la facture et le téléphone, obtient le HMAC de l'IMEI, établit l'attestation SD-JWT signée (ES256), la chiffre pour le propriétaire et le revendeur, la dépose et émet le jeton." "Web, Next.js (proposé, 0008) ; bibliothèque attestation/" {
                tags "Application" "À construire"
            }
            appProprietaire = container "Application propriétaire et acquéreur" "Compte Safe protégé par passkey (ERC-4337) et clé de chiffrement ; reçoit le jeton, prouve la possession (défi EIP-712), divulgue sélectivement, cède, déclare un vol, gère ses gardiens et sa récupération. Côté acquéreur : consulte l'IMEI et vérifie la preuve (ERC-1271)." "Flutter (proposé, 0008), Android et iOS" {
                tags "Application" "Mobile" "À construire"
            }

            // --- Services de l'éditeur ---
            passerelle = container "Passerelle de l'éditeur" "Seule porte d'entrée publique côté serveur, sans pouvoir sur les jetons : dépose et épingle les attestations chiffrées que signe un revendeur inscrit (le RPC IPFS n'est jamais exposé) ; bundler ERC-4337 standard (handleOps, notre paymaster ou aucun, simulation avant envoi) ; relais d'une liste fermée de transactions de récupération. Ne voit que des données chiffrées ou publiques (0024)." "TypeScript, Node.js, viem" {
                tags "Service" "Construit"
            }
            coffreRelais = container "Coffre de la clé de relais" "Clé secp256k1 non exportable de l'adresse de relais, qui paie le gaz de soumission ; aucun rôle, distincte des clés de sponsoring, du pepper et des signataires (0024)." "SoftHSM2 (PKCS#11) en phase 1 ; AWS KMS en production" {
                tags "Stockage" "Construit"
            }
            serviceRecuperation = container "Service de récupération (gardien de l'éditeur)" "Gardien n° 3 du compte : confirme une récupération après vérification hors chaîne du demandeur ; conserve scellée sa part de la graine de chiffrement et ne la remet qu'au compte récupéré. Seul, il ne peut rien (seuil 2 sur 3)." "TypeScript, Node.js (proposé, 0015, 0023)" {
                tags "Service" "À construire"
            }
            coffreRecuperation = container "Coffre du gardien" "Clé ECDSA non exportable du gardien de l'éditeur, distincte des clés de sponsoring et du pepper (0015)." "KMS ou HSM" {
                tags "Stockage" "À construire"
            }
            serviceConsultation = container "Service de consultation" "Calcule HMAC(pepper, IMEI) dans le coffre, lit le registre et ne renvoie que le statut et la concordance d'un jeton présenté ; délivre le HMAC aux seuls revendeurs authentifiés (jeton d'API et rôle REVENDEUR). Centralisation assumée (0001, 0013, 0014)." "TypeScript, Node.js, viem, PKCS#11" {
                tags "Service" "Construit"
                properties {
                    "Point ouvert" "Accès au service : public et anonyme avec limitation, ou réservé aux comptes vérifiés (question ouverte)"
                }
            }
            coffrePepper = container "Coffre du pepper" "Pepper du HMAC de l'IMEI, non exportable ; ne permet aucun déchiffrement." "PKCS#11 : SoftHSM2 en phase 1 ; production à choisir (0013)" {
                tags "Stockage" "Construit"
            }
            serviceSponsoring = container "Service de sponsoring" "Décide du paiement du gaz par le paymaster : règles, plafonds, quotas, simulation, puis signature par une clé en coffre ; journal d'une ligne par décision, avec le userOpHash (0021)." "TypeScript, Node.js, viem" {
                tags "Service" "Construit"
            }
            coffreSponsoring = container "Coffre de la clé de sponsoring" "Clé secp256k1 non exportable, signataire immuable du paymaster (0021)." "SoftHSM2 (PKCS#11) en phase 1 ; AWS KMS en production" {
                tags "Stockage" "Construit"
            }
            noeudIpfs = container "Nœud IPFS de l'éditeur" "Épingle les attestations chiffrées (blocs bruts, CIDv1) ; ne voit aucune donnée en clair (0006)." "Kubo" {
                tags "Stockage" "Construit"
            }
            veilleur = container "Veilleur" "Lit la chaîne, le journal du sponsoring et les avis ; alerte sur les opérations du timelock non annoncées, les changements de signataires, la dépense hors journal, le dépôt bas et le solde bas de l'adresse de relais. Aucune clé, aucun pouvoir (0022)." "TypeScript, Node.js, viem" {
                tags "Service" "Construit"
            }
            outilSafe = container "Outil autonome de la Safe" "Prépare, vérifie (condensats recalculés, décodage, état de la chaîne), fait signer par portefeuille matériel et relaie les transactions de la Safe de l'éditeur, sans service de Safe ; examine les opérations du timelock (0020)." "Python 3, Foundry (cast) : contracts/script/operation_safe.py" {
                tags "Outil" "Construit"
            }

            // --- Code du projet sur la chaîne ---
            contrats = container "Contrats du registre" "Code du projet déployé sur la blockchain (version candidate à l'audit : registre-audit-rc1)." "Solidity, OpenZeppelin, ERC-721, proxy UUPS" {
                tags "Contrats" "Construit"

                registre = component "Registre des jetons" "ERC-721 : émission par un revendeur autorisé (HMAC de l'IMEI, CID de l'attestation), transferts, statut (actif, volé, perdu), recherche jetonParHmac, clés publiques des revendeurs." "RegistreJetons, proxy UUPS"
                paymaster = component "Paymaster" "Paie le gaz des seuls appels au registre (P1) signés par le service de sponsoring (P2) ; dépôt alimenté et retiré par la Safe." "PaymasterRegistre (PaymasterSigner)"
                timelock = component "Timelock" "Seul à pouvoir mettre à jour le registre, après 7 jours ; proposeur et annulateur : la Safe de l'éditeur ; gel irréversible en phase 4 (0005)." "TimelockController d'OpenZeppelin"
            }
        }

        // ---------------------------------------------------------------
        // Relations — niveau contexte (art. 3)
        // ---------------------------------------------------------------
        revendeur -> systeme "Relie la facture au téléphone, signe l'attestation d'origine et émet le jeton"
        proprietaire -> systeme "Détient le jeton, prouve sa légitimité, cède le téléphone, déclare un vol"
        acquereur -> systeme "Consulte le statut par l'IMEI, vérifie la possession et reçoit le jeton"
        systeme -> forcesOrdre "Fournit, à l'initiative du propriétaire, les éléments de traçage d'un appareil volé (divulgation sélective)"
        systeme -> ipfs "Stocke les attestations chiffrées"
        systeme -> blockchainPublique "Émet, transfère les jetons et en tient le statut"
        forcesOrdre -> blockchainPublique "Identifie le revendeur émetteur désigné par le jeton, si l'enquête se fait sans le propriétaire"
        forcesOrdre -> revendeur "Requiert les informations de l'attestation par la voie judiciaire normale, sans le propriétaire"
        contratsTiers -> blockchainPublique "Sont déployés sur"

        // ---------------------------------------------------------------
        // Relations — niveau conteneurs
        // ---------------------------------------------------------------
        // Personnes
        revendeur -> systeme.appRevendeur "Saisit la vente et signe l'attestation"
        proprietaire -> systeme.appProprietaire "Prouve sa légitimité, cède, déclare un vol, récupère son compte"
        acquereur -> systeme.appProprietaire "Consulte l'IMEI, présente un défi, vérifie la preuve et reçoit le jeton"
        gardien -> systeme.appProprietaire "Confirme une récupération et remet sa part de la clé"
        signataires -> systeme.outilSafe "Préparent, vérifient et signent (portefeuilles matériels)"
        signataires -> safeWallet "Proposent et signent (voie courante)"
        signataires -> depotPublic "Publient les avis sous 24 h"
        exploitant -> systeme.serviceConsultation "Crée et révoque les jetons d'API des revendeurs"
        exploitant -> systeme.serviceSponsoring "Bloque et débloque les comptes"
        exploitant -> systeme.serviceRecuperation "Vérifie hors chaîne l'identité du demandeur"

        // Application revendeur
        systeme.appProprietaire -> systeme.appRevendeur "Communique l'adresse du compte et la clé publique de chiffrement (QR code)"
        systeme.appRevendeur -> systeme.serviceConsultation "Obtient HMAC(pepper, IMEI) avec son jeton d'API" "HTTPS"
        systeme.appRevendeur -> systeme.serviceSponsoring "Fait sponsoriser l'émission" "HTTPS"
        systeme.appRevendeur -> systeme.passerelle "Dépose l'attestation chiffrée (dépôt signé ES256) et soumet l'émission" "HTTPS, JSON-RPC bundler"

        // Application propriétaire et acquéreur
        systeme.appProprietaire -> systeme.serviceConsultation "Consulte le statut et la concordance du jeton par l'IMEI" "HTTPS"
        systeme.appProprietaire -> systeme.serviceSponsoring "Fait sponsoriser ses opérations (cession, statut)" "HTTPS"
        systeme.appProprietaire -> systeme.passerelle "Soumet ses opérations ERC-4337 et ses transactions de récupération" "HTTPS"
        systeme.appProprietaire -> systeme.serviceRecuperation "Demande la confirmation du gardien de l'éditeur ; récupère la part de la clé" "HTTPS"
        systeme.appProprietaire -> ipfs "Lit l'attestation chiffrée par son CID (toute passerelle ; octets contrôlés contre le CID)" "HTTPS"
        systeme.appProprietaire -> systeme.contrats "Lit le jeton, son statut et la clé du revendeur" "JSON-RPC"
        systeme.appProprietaire -> contratsTiers "Contrôle son compte Safe par passkey ; vérifie une preuve de possession (ERC-1271)" "JSON-RPC"
        systeme.appProprietaire -> systeme.appProprietaire "Échange défi, preuve et présentation entre vendeur et acquéreur (QR code)"
        systeme.appProprietaire -> forcesOrdre "Transmet par divulgation sélective IMEI, numéro de série, modèle et revendeur"

        // Services
        systeme.passerelle -> systeme.noeudIpfs "Dépose et épingle" "API RPC Kubo"
        systeme.noeudIpfs -> ipfs "Publie ; le second fournisseur épingle aussi" "IPFS, Pinning Service API"
        systeme.passerelle -> contratsTiers "Simule puis soumet les opérations (handleOps) et les transactions relayées" "JSON-RPC"
        systeme.passerelle -> systeme.coffreRelais "Signe ses transactions" "PKCS#11 ou API KMS"
        systeme.passerelle -> systeme.contrats "Lit la clé ES256 du revendeur et le paymaster" "JSON-RPC"
        systeme.serviceRecuperation -> systeme.coffreRecuperation "Signe sa confirmation"
        systeme.serviceRecuperation -> systeme.passerelle "Fait relayer sa confirmation" "HTTPS"
        systeme.serviceConsultation -> systeme.coffrePepper "Calcule le HMAC de l'IMEI" "PKCS#11"
        systeme.serviceConsultation -> systeme.contrats "Lit jetonParHmac, le statut et le rôle REVENDEUR" "JSON-RPC"
        systeme.serviceSponsoring -> systeme.coffreSponsoring "Signe le condensat EIP-712" "PKCS#11 ou API KMS"
        systeme.serviceSponsoring -> systeme.contrats "Lit le paymaster ; simule l'appel au registre depuis le compte" "JSON-RPC"
        systeme.veilleur -> systeme.contrats "Lit événements et état : timelock, registre, paymaster" "JSON-RPC"
        systeme.veilleur -> contratsTiers "Lit la Safe de l'éditeur, les dépenses au point d'entrée et le solde de l'adresse de relais" "JSON-RPC"
        systeme.veilleur -> systeme.serviceSponsoring "Lit le journal (lecture seule) et la santé"
        systeme.veilleur -> depotPublic "Cherche l'identifiant de l'opération dans les avis"
        systeme.veilleur -> courriel "Envoie alertes et bilan quotidien" "SMTP, TLS"
        courriel -> signataires "Remet les alertes de gouvernance et le bilan"
        courriel -> exploitant "Remet toutes les alertes et le bilan"
        systeme.outilSafe -> contratsTiers "Fait exécuter les transactions de la Safe de l'éditeur ; alimente le dépôt du paymaster et l'adresse de relais" "JSON-RPC"
        safeWallet -> contratsTiers "Fait exécuter les transactions de la Safe de l'éditeur"

        // Sur la chaîne
        contratsTiers -> systeme.contrats "Le compte appelle le registre ; le point d'entrée fait payer le paymaster ; la Safe de l'éditeur gouverne"
        systeme.contrats -> blockchainPublique "Est déployé sur"

        // Composants du registre
        contratsTiers -> systeme.contrats.registre "Le compte du propriétaire ou du revendeur appelle"
        contratsTiers -> systeme.contrats.paymaster "Le point d'entrée valide et fait payer ; la Safe alimente et retire le dépôt"
        contratsTiers -> systeme.contrats.timelock "La Safe de l'éditeur programme et annule"
        systeme.contrats.timelock -> systeme.contrats.registre "Met à jour le code après le délai"
        systeme.contrats.paymaster -> systeme.contrats.registre "Vérifie que l'appel vise le registre et réussirait"
        systeme.serviceSponsoring -> systeme.contrats.paymaster "Signe l'autorisation de paiement (hors chaîne)"
        systeme.serviceConsultation -> systeme.contrats.registre "Lit"
        systeme.veilleur -> systeme.contrats.timelock "Lit CallScheduled, Cancelled, CallExecuted"
        systeme.veilleur -> systeme.contrats.paymaster "Lit le dépôt"
        systeme.appProprietaire -> systeme.contrats.registre "Lit le jeton et la clé du revendeur"
    }

    views {

        systemContext systeme "Contexte" "Vue contexte : acteurs de l'art. 3 et systèmes externes." {
            include *
            exclude gardien signataires exploitant safeWallet courriel depotPublic contratsTiers
            autoLayout
        }

        container systeme "Conteneurs" "Tous les conteneurs. Trait plein : construit en phase 1 (Arbitrum Sepolia) ; tirets : à construire pour le MVP (0023)." {
            include *
            autoLayout lr
        }

        container systeme "MVP_Utilisateurs" "Ce que voient les utilisateurs : applications, services qu'elles appellent, chaîne et IPFS." {
            include revendeur proprietaire acquereur gardien forcesOrdre
            include systeme.appRevendeur systeme.appProprietaire systeme.passerelle systeme.serviceRecuperation systeme.serviceConsultation systeme.serviceSponsoring systeme.noeudIpfs systeme.contrats
            include ipfs contratsTiers
            autoLayout lr
        }

        container systeme "Gouvernance_Exploitation" "Gouvernance et surveillance de l'éditeur (0020, 0021, 0022)." {
            include signataires exploitant
            include systeme.outilSafe systeme.veilleur systeme.serviceSponsoring systeme.coffreSponsoring systeme.serviceConsultation systeme.passerelle systeme.coffreRelais systeme.contrats
            include safeWallet courriel depotPublic contratsTiers
            autoLayout lr
        }

        component systeme.contrats "Composants_Contrats" "Contrats du registre (registre-audit-rc1) et contrats tiers qui les appellent." {
            include *
            autoLayout lr
        }

        dynamic systeme "Emission" "Émission du jeton lors d'une vente (0006, 0014). Le chiffrement se fait dans l'application revendeur : le système ne voit jamais l'attestation en clair." {
            proprietaire -> systeme.appProprietaire "Ouvre son compte et affiche son QR code"
            systeme.appProprietaire -> systeme.appRevendeur "Adresse du compte et clé publique de chiffrement"
            revendeur -> systeme.appRevendeur "Saisit la facture FNE et le téléphone (IMEI, série, modèle)"
            systeme.appRevendeur -> systeme.serviceConsultation "Demande HMAC(pepper, IMEI) avec son jeton d'API"
            systeme.serviceConsultation -> systeme.coffrePepper "Calcule le HMAC dans le coffre"
            systeme.appRevendeur -> systeme.passerelle "Signe l'attestation (SD-JWT, ES256), la chiffre (AES-256-GCM, HPKE) et la dépose, dépôt signé par sa clé ES256 inscrite"
            systeme.passerelle -> systeme.noeudIpfs "Dépose et épingle ; obtient le CID"
            systeme.appRevendeur -> systeme.serviceSponsoring "Fait sponsoriser emettre(compte, HMAC, CID)"
            systeme.appRevendeur -> systeme.passerelle "Soumet l'opération signée"
            systeme.passerelle -> contratsTiers "handleOps au point d'entrée"
            contratsTiers -> systeme.contrats "Le paymaster paie ; le registre émet le jeton vers le compte du propriétaire"
            autoLayout lr
        }

        dynamic systeme "CU1_PreuveLegitimite" "CU1 — Prouver sa légitimité (0006, 0012). La vérification se fait dans l'application de l'acquéreur." {
            acquereur -> systeme.appProprietaire "Présente un défi EIP-712 aléatoire (QR code)"
            proprietaire -> systeme.appProprietaire "Accepte, signe avec sa passkey et choisit les champs à révéler"
            systeme.appProprietaire -> ipfs "Lit l'attestation chiffrée par son CID et la déchiffre localement"
            systeme.appProprietaire -> systeme.appProprietaire "Remet la preuve et la présentation sélective liée à la preuve"
            systeme.appProprietaire -> contratsTiers "(Acquéreur) Vérifie la signature du compte (ERC-1271)"
            systeme.appProprietaire -> systeme.contrats "(Acquéreur) Vérifie que le compte détient le jeton et la clé du revendeur"
            autoLayout lr
        }

        dynamic systeme "CU2_Cession" "CU2 — Céder un téléphone sans facture." {
            acquereur -> systeme.appProprietaire "Saisit l'IMEI et le numéro du jeton présenté"
            systeme.appProprietaire -> systeme.serviceConsultation "Demande le statut et la concordance"
            systeme.serviceConsultation -> systeme.contrats "Lit jetonParHmac et le statut"
            proprietaire -> systeme.appProprietaire "Prouve sa possession (CU1)"
            systeme.appProprietaire -> systeme.serviceSponsoring "Fait sponsoriser le transfert vers le compte de l'acquéreur"
            systeme.appProprietaire -> systeme.passerelle "Soumet l'opération signée par passkey"
            systeme.passerelle -> contratsTiers "handleOps"
            contratsTiers -> systeme.contrats "Transfert enregistré : l'acquéreur hérite de l'historique"
            autoLayout lr
        }

        dynamic systeme "CU3_DeclarationVol" "CU3 — Déclarer un vol, avec le propriétaire. La déclaration est toujours sponsorisée (0021)." {
            proprietaire -> systeme.appProprietaire "Déclare le vol"
            systeme.appProprietaire -> systeme.serviceSponsoring "Fait sponsoriser modifierStatut(volé)"
            systeme.appProprietaire -> systeme.passerelle "Soumet l'opération"
            systeme.passerelle -> contratsTiers "handleOps"
            contratsTiers -> systeme.contrats "Statut « volé » enregistré"
            acquereur -> systeme.appProprietaire "Consulte plus tard l'IMEI"
            systeme.appProprietaire -> systeme.serviceConsultation "Demande le statut"
            systeme.serviceConsultation -> systeme.contrats "Lit le statut « volé »"
            systeme.appProprietaire -> forcesOrdre "Transmet IMEI, série, modèle et revendeur par divulgation sélective"
            autoLayout lr
        }

        dynamic systeme "CU3_SansProprietaire" "CU3 — Enquête sans le propriétaire : passage par le revendeur émetteur." {
            forcesOrdre -> blockchainPublique "Identifie le revendeur émetteur désigné par le jeton"
            forcesOrdre -> revendeur "Requiert les informations par la voie judiciaire normale"
            autoLayout lr
        }

        dynamic systeme "Recuperation" "Récupération du compte par les gardiens (0015) : deux gardiens sur trois, délai de garde, annulation possible par le propriétaire." {
            proprietaire -> systeme.appProprietaire "Sur un nouveau téléphone, crée une passkey et demande la récupération"
            gardien -> systeme.appProprietaire "Le proche confirme"
            systeme.appProprietaire -> systeme.serviceRecuperation "Demande la confirmation du gardien de l'éditeur"
            exploitant -> systeme.serviceRecuperation "Vérifie hors chaîne l'identité du demandeur"
            systeme.serviceRecuperation -> systeme.coffreRecuperation "Signe la confirmation"
            systeme.serviceRecuperation -> systeme.passerelle "Fait relayer les confirmations"
            systeme.passerelle -> contratsTiers "Lance le délai de garde (Candide), puis finalise : la nouvelle passkey devient propriétaire"
            systeme.appProprietaire -> systeme.serviceRecuperation "Récupère la part scellée du service"
            gardien -> systeme.appProprietaire "Le proche remet sa part : la clé de chiffrement est reconstituée"
            autoLayout lr
        }

        dynamic systeme "MiseAJourGouvernee" "Mise à jour du registre (0005, 0020, 0022) : programmée par la Safe, annoncée sous 24 h, surveillée, exécutable après 7 jours." {
            signataires -> systeme.outilSafe "Préparent et vérifient la programmation ; deux signatures"
            systeme.outilSafe -> contratsTiers "La Safe de l'éditeur programme l'opération"
            contratsTiers -> systeme.contrats "Le timelock enregistre (CallScheduled)"
            systeme.veilleur -> systeme.contrats "Détecte la programmation"
            systeme.veilleur -> depotPublic "Cherche l'avis sous 24 h"
            signataires -> depotPublic "Publient l'avis"
            systeme.veilleur -> courriel "Alerte si l'avis manque : l'opération est annulée"
            autoLayout lr
        }

        styles {
            element "Person" {
                shape Person
                background #08427b
                color #ffffff
            }
            element "Rôle" {
                background #3b6a99
            }
            element "Software System" {
                background #1168bd
                color #ffffff
            }
            element "Container" {
                background #438dd5
                color #ffffff
            }
            element "Component" {
                background #85bbf0
                color #000000
            }
            element "Stockage" {
                shape Cylinder
            }
            element "Mobile" {
                shape MobileDevicePortrait
            }
            element "Application" {
                shape WebBrowser
            }
            element "Système externe" {
                background #999999
                color #ffffff
            }
            element "À construire" {
                border dashed
                opacity 80
            }
            element "Point ouvert" {
                stroke #d9822b
                strokeWidth 5
            }
        }
    }
}
