# Architecture C4

Modèle C4 du système, conforme à l'article 3 de la [constitution](../constitutions/mission.md).
Source : [workspace.dsl](workspace.dsl) (Structurizr DSL). [workspace.json](workspace.json) et
les vues Mermaid de [vues/](vues/) en sont **générés** : on ne les modifie pas à la main.
Décision : [0023](../docs/decisions/0023-modele-c4-et-mvp.md).

## Conteneurs : construits et à construire (au 2026-11-27, passerelle comprise)

| Conteneur | État | Technologie |
|---|---|---|
| Contrats du registre (registre, paymaster, timelock) | **Construit**, déployé sur Arbitrum Sepolia, prêt pour l'audit | Solidity, OpenZeppelin, UUPS |
| Service de consultation et coffre du pepper | **Construit** | TypeScript, PKCS#11 (SoftHSM2) |
| Service de sponsoring et coffre de sa clé | **Construit** | TypeScript, PKCS#11 ; AWS KMS en production |
| Nœud IPFS de l'éditeur | **Construit** | Kubo |
| Veilleur | **Construit** | TypeScript |
| Outil autonome de la Safe | **Construit** | Python, Foundry |
| Passerelle de l'éditeur (dépôt IPFS, bundler, relais de la récupération) et coffre de la clé de relais | **Construit** ([0024](../docs/decisions/0024-passerelle-de-l-editeur.md)) | TypeScript, PKCS#11 ; AWS KMS en production |
| Service de récupération (gardien de l'éditeur) et son coffre | **À construire** (MVP) | TypeScript (proposé), KMS ou HSM |
| Application revendeur | **À construire** (MVP) | Next.js (proposé, 0008) |
| Application propriétaire et acquéreur | **À construire** (MVP) | Flutter (proposé, 0008) |

Hors du système : contrats tiers audités (Safe, ERC-4337, Candide), Arbitrum, IPFS,
Safe{Wallet}, fournisseur de courriel (à choisir), dépôt public et site de l'éditeur.

## Valider et régénérer

Avec Docker ([Structurizr](https://docs.structurizr.com/commands), image
`structurizr/structurizr`, v2026.10.26 ; l'ancienne image `structurizr/cli` ne fait plus
rien) :

```sh
cd architechtures
docker run --rm -v "$PWD:/w" structurizr/structurizr validate -w /w/workspace.dsl
docker run --rm -v "$PWD:/w" structurizr/structurizr export -w /w/workspace.dsl -f json -o /w
docker run --rm -v "$PWD:/w" structurizr/structurizr export -w /w/workspace.dsl -f mermaid -o /w/vues
docker run --rm -v "$PWD:/w" structurizr/structurizr export -w /w/workspace.dsl -f static -o /tmp/site   # visionneuse
```

Les fichiers Mermaid exportés s'appellent `structurizr-<vue>.mmd` : on retire le préfixe.

## Vues

### Contexte

Vue contexte : les acteurs de l'art. 3 et les systèmes externes.

```mermaid
graph LR
  linkStyle default fill:#ffffff

  subgraph diagram ["System Context View: Système de tokénisation de téléphone reconditionné"]
    style diagram fill:#ffffff,stroke:#ffffff

    1["<div style='font-weight: bold'>Revendeur de téléphone reconditionné</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Relie la facture de vente<br />(FNE) au téléphone, signe<br />l'attestation d'origine et<br />émet le jeton à chaque vente.</div>"]
    style 1 fill:#08427b,stroke:#d9822b,color:#ffffff
    14["<div style='font-weight: bold'>Système de tokénisation de téléphone reconditionné</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Émet les jetons, gère les<br />attestations et le registre<br />de statut des appareils.</div>"]
    style 14 fill:#1168bd,stroke:#0b4884,color:#ffffff
    2["<div style='font-weight: bold'>Propriétaire du téléphone reconditionné</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Détient le jeton dans son<br />compte protégé par passkey et<br />la clé de ses données ;<br />prouve sa légitimité, cède le<br />téléphone, déclare un vol.</div>"]
    style 2 fill:#08427b,stroke:#052e56,color:#ffffff
    3["<div style='font-weight: bold'>Acquéreur d'occasion</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Vérifie le statut d'un<br />téléphone par son IMEI et la<br />possession du vendeur avant<br />l'achat, puis reçoit le<br />jeton.</div>"]
    style 3 fill:#08427b,stroke:#052e56,color:#ffffff
    4["<div style='font-weight: bold'>Forces de l'ordre / PLCC</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Reçoivent les éléments de<br />traçage d'un appareil déclaré<br />volé.</div>"]
    style 4 fill:#08427b,stroke:#d9822b,color:#ffffff
    8["<div style='font-weight: bold'>IPFS</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Réseau de stockage adressé<br />par le contenu (CID) ; un<br />second fournisseur<br />d'épinglage indépendant<br />conserve aussi les<br />attestations chiffrées.</div>"]
    style 8 fill:#999999,stroke:#6b6b6b,color:#ffffff
    9["<div style='font-weight: bold'>Arbitrum One (L2 Ethereum)</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Blockchain publique :<br />unicité, propriété,<br />transferts et statut des<br />jetons. Arbitrum Sepolia en<br />phase 1.</div>"]
    style 9 fill:#999999,stroke:#6b6b6b,color:#ffffff

    1-. "<div>Relie la facture au<br />téléphone, signe<br />l'attestation d'origine et<br />émet le jeton</div><div style='font-size: 70%'></div>" .->14
    2-. "<div>Détient le jeton, prouve sa<br />légitimité, cède le<br />téléphone, déclare un vol</div><div style='font-size: 70%'></div>" .->14
    3-. "<div>Consulte le statut par<br />l'IMEI, vérifie la possession<br />et reçoit le jeton</div><div style='font-size: 70%'></div>" .->14
    14-. "<div>Fournit, à l'initiative du<br />propriétaire, les éléments de<br />traçage d'un appareil volé<br />(divulgation sélective)</div><div style='font-size: 70%'></div>" .->4
    14-. "<div>Stocke les attestations<br />chiffrées</div><div style='font-size: 70%'></div>" .->8
    14-. "<div>Émet, transfère les jetons et<br />en tient le statut</div><div style='font-size: 70%'></div>" .->9
    4-. "<div>Identifie le revendeur<br />émetteur désigné par le<br />jeton, si l'enquête se fait<br />sans le propriétaire</div><div style='font-size: 70%'></div>" .->9
    4-. "<div>Requiert les informations de<br />l'attestation par la voie<br />judiciaire normale, sans le<br />propriétaire</div><div style='font-size: 70%'></div>" .->1

  end
```

### Conteneurs

Tous les conteneurs. Dans l'outil Structurizr, les conteneurs **à construire** pour le MVP sont en tirets (cette exportation Mermaid ne rend pas les styles : voir le tableau ci-dessus).

```mermaid
graph LR
  linkStyle default fill:#ffffff

  subgraph diagram ["Container View: Système de tokénisation de téléphone reconditionné"]
    style diagram fill:#ffffff,stroke:#ffffff

    1["<div style='font-weight: bold'>Revendeur de téléphone reconditionné</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Relie la facture de vente<br />(FNE) au téléphone, signe<br />l'attestation d'origine et<br />émet le jeton à chaque vente.</div>"]
    style 1 fill:#08427b,stroke:#d9822b,color:#ffffff
    2["<div style='font-weight: bold'>Propriétaire du téléphone reconditionné</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Détient le jeton dans son<br />compte protégé par passkey et<br />la clé de ses données ;<br />prouve sa légitimité, cède le<br />téléphone, déclare un vol.</div>"]
    style 2 fill:#08427b,stroke:#052e56,color:#ffffff
    3["<div style='font-weight: bold'>Acquéreur d'occasion</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Vérifie le statut d'un<br />téléphone par son IMEI et la<br />possession du vendeur avant<br />l'achat, puis reçoit le<br />jeton.</div>"]
    style 3 fill:#08427b,stroke:#052e56,color:#ffffff
    4["<div style='font-weight: bold'>Forces de l'ordre / PLCC</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Reçoivent les éléments de<br />traçage d'un appareil déclaré<br />volé.</div>"]
    style 4 fill:#08427b,stroke:#d9822b,color:#ffffff
    5["<div style='font-weight: bold'>Proche gardien</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Utilisateur de l'application<br />désigné par le propriétaire ;<br />confirme une récupération du<br />compte et remet sa part de la<br />clé de chiffrement (0015).</div>"]
    style 5 fill:#3b6a99,stroke:#294a6b,color:#ffffff
    6["<div style='font-weight: bold'>Signataires de la Safe de l'éditeur (S1, S2, S3)</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Personnes de l'éditeur, qui<br />opère le système de<br />tokénisation. Gouvernent le<br />registre sous timelock, la<br />liste blanche des revendeurs<br />et le paymaster ; publient<br />les avis (0020).</div>"]
    style 6 fill:#3b6a99,stroke:#294a6b,color:#ffffff
    7["<div style='font-weight: bold'>Exploitant des services de l'éditeur</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Personne de l'éditeur :<br />administre les jetons d'API<br />des revendeurs, les blocages<br />du sponsoring et les services<br />; reçoit les alertes (0021,<br />0022).</div>"]
    style 7 fill:#3b6a99,stroke:#294a6b,color:#ffffff
    8["<div style='font-weight: bold'>IPFS</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Réseau de stockage adressé<br />par le contenu (CID) ; un<br />second fournisseur<br />d'épinglage indépendant<br />conserve aussi les<br />attestations chiffrées.</div>"]
    style 8 fill:#999999,stroke:#6b6b6b,color:#ffffff
    9["<div style='font-weight: bold'>Arbitrum One (L2 Ethereum)</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Blockchain publique :<br />unicité, propriété,<br />transferts et statut des<br />jetons. Arbitrum Sepolia en<br />phase 1.</div>"]
    style 9 fill:#999999,stroke:#6b6b6b,color:#ffffff
    10["<div style='font-weight: bold'>Contrats tiers audités</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Déployés une fois pour<br />toutes, mêmes adresses sur<br />toutes les chaînes : Safe<br />v1.4.1 (comptes des<br />utilisateurs et Safe 2 sur 3<br />de l'éditeur), module Safe<br />4337, signataire WebAuthn<br />Safe, point d'entrée ERC-4337<br />v0.7, module de récupération<br />Candide (0007, 0015).</div>"]
    style 10 fill:#999999,stroke:#6b6b6b,color:#ffffff
    12["<div style='font-weight: bold'>Fournisseur de courriel (SMTP)</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Remplaçable ; à choisir avec<br />l'hébergement (0016, 0022).</div>"]
    style 12 fill:#999999,stroke:#6b6b6b,color:#ffffff
    13["<div style='font-weight: bold'>Dépôt public et site de l'éditeur</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Code source (Apache-2.0),<br />avis publics des opérations<br />de gouvernance<br />(docs/annonces), références<br />des déploiements.</div>"]
    style 13 fill:#999999,stroke:#6b6b6b,color:#ffffff

    subgraph 14 ["Système de tokénisation de téléphone reconditionné"]
      style 14 fill:#ffffff,stroke:#0b4884,color:#0b4884

      15["<div style='font-weight: bold'>Application revendeur</div><div style='font-size: 70%; margin-top: 0px'>[Container: Web, Next.js (proposé, 0008) ; bibliothèque attestation/]</div><div style='font-size: 80%; margin-top:10px'>Au comptoir : saisit la<br />facture et le téléphone,<br />obtient le HMAC de l'IMEI,<br />établit l'attestation SD-JWT<br />signée (ES256), la chiffre<br />pour le propriétaire et le<br />revendeur, la dépose et émet<br />le jeton.</div>"]
      style 15 fill:#438dd5,stroke:#2e6295,color:#ffffff
      16["<div style='font-weight: bold'>Application propriétaire et acquéreur</div><div style='font-size: 70%; margin-top: 0px'>[Container: Flutter (proposé, 0008), Android et iOS]</div><div style='font-size: 80%; margin-top:10px'>Compte Safe protégé par<br />passkey (ERC-4337) et clé de<br />chiffrement ; reçoit le<br />jeton, prouve la possession<br />(défi EIP-712), divulgue<br />sélectivement, cède, déclare<br />un vol, gère ses gardiens et<br />sa récupération. Côté<br />acquéreur : consulte l'IMEI<br />et vérifie la preuve<br />(ERC-1271).</div>"]
      style 16 fill:#438dd5,stroke:#2e6295,color:#ffffff
      17["<div style='font-weight: bold'>Passerelle de l'éditeur</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem]</div><div style='font-size: 80%; margin-top:10px'>Seule porte d'entrée publique<br />côté serveur, sans pouvoir<br />sur les jetons : dépose et<br />épingle les attestations<br />chiffrées que signe un<br />revendeur inscrit (le RPC<br />IPFS n'est jamais exposé) ;<br />bundler ERC-4337 standard<br />(handleOps, notre paymaster<br />ou aucun, simulation avant<br />envoi) ; relais d'une liste<br />fermée de transactions de<br />récupération. Ne voit que des<br />données chiffrées ou<br />publiques (0024).</div>"]
      style 17 fill:#438dd5,stroke:#2e6295,color:#ffffff
      18[("<div style='font-weight: bold'>Coffre de la clé de relais</div><div style='font-size: 70%; margin-top: 0px'>[Container: SoftHSM2 (PKCS#11) en phase 1 ; AWS KMS en production]</div><div style='font-size: 80%; margin-top:10px'>Clé secp256k1 non exportable<br />de l'adresse de relais, qui<br />paie le gaz de soumission ;<br />aucun rôle, distincte des<br />clés de sponsoring, du pepper<br />et des signataires (0024).</div>")]
      style 18 fill:#438dd5,stroke:#2e6295,color:#ffffff
      19["<div style='font-weight: bold'>Service de récupération (gardien de l'éditeur)</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js (proposé, 0015, 0023)]</div><div style='font-size: 80%; margin-top:10px'>Gardien n° 3 du compte :<br />confirme une récupération<br />après vérification hors<br />chaîne du demandeur ;<br />conserve scellée sa part de<br />la graine de chiffrement et<br />ne la remet qu'au compte<br />récupéré. Seul, il ne peut<br />rien (seuil 2 sur 3).</div>"]
      style 19 fill:#438dd5,stroke:#2e6295,color:#ffffff
      20[("<div style='font-weight: bold'>Coffre du gardien</div><div style='font-size: 70%; margin-top: 0px'>[Container: KMS ou HSM]</div><div style='font-size: 80%; margin-top:10px'>Clé ECDSA non exportable du<br />gardien de l'éditeur,<br />distincte des clés de<br />sponsoring et du pepper<br />(0015).</div>")]
      style 20 fill:#438dd5,stroke:#2e6295,color:#ffffff
      21["<div style='font-weight: bold'>Service de consultation</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem, PKCS#11]</div><div style='font-size: 80%; margin-top:10px'>Calcule HMAC(pepper, IMEI)<br />dans le coffre, lit le<br />registre et ne renvoie que le<br />statut et la concordance d'un<br />jeton présenté ; délivre le<br />HMAC aux seuls revendeurs<br />authentifiés (jeton d'API et<br />rôle REVENDEUR).<br />Centralisation assumée (0001,<br />0013, 0014).</div>"]
      style 21 fill:#438dd5,stroke:#2e6295,color:#ffffff
      22[("<div style='font-weight: bold'>Coffre du pepper</div><div style='font-size: 70%; margin-top: 0px'>[Container: PKCS#11 : SoftHSM2 en phase 1 ; production à choisir (0013)]</div><div style='font-size: 80%; margin-top:10px'>Pepper du HMAC de l'IMEI, non<br />exportable ; ne permet aucun<br />déchiffrement.</div>")]
      style 22 fill:#438dd5,stroke:#2e6295,color:#ffffff
      23["<div style='font-weight: bold'>Service de sponsoring</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem]</div><div style='font-size: 80%; margin-top:10px'>Décide du paiement du gaz par<br />le paymaster : règles,<br />plafonds, quotas, simulation,<br />puis signature par une clé en<br />coffre ; journal d'une ligne<br />par décision, avec le<br />userOpHash (0021).</div>"]
      style 23 fill:#438dd5,stroke:#2e6295,color:#ffffff
      24[("<div style='font-weight: bold'>Coffre de la clé de sponsoring</div><div style='font-size: 70%; margin-top: 0px'>[Container: SoftHSM2 (PKCS#11) en phase 1 ; AWS KMS en production]</div><div style='font-size: 80%; margin-top:10px'>Clé secp256k1 non exportable,<br />signataire immuable du<br />paymaster (0021).</div>")]
      style 24 fill:#438dd5,stroke:#2e6295,color:#ffffff
      25[("<div style='font-weight: bold'>Nœud IPFS de l'éditeur</div><div style='font-size: 70%; margin-top: 0px'>[Container: Kubo]</div><div style='font-size: 80%; margin-top:10px'>Épingle les attestations<br />chiffrées (blocs bruts,<br />CIDv1) ; ne voit aucune<br />donnée en clair (0006).</div>")]
      style 25 fill:#438dd5,stroke:#2e6295,color:#ffffff
      26["<div style='font-weight: bold'>Veilleur</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem]</div><div style='font-size: 80%; margin-top:10px'>Lit la chaîne, le journal du<br />sponsoring et les avis ;<br />alerte sur les opérations du<br />timelock non annoncées, les<br />changements de signataires,<br />la dépense hors journal, le<br />dépôt bas et le solde bas de<br />l'adresse de relais. Aucune<br />clé, aucun pouvoir (0022).</div>"]
      style 26 fill:#438dd5,stroke:#2e6295,color:#ffffff
      27["<div style='font-weight: bold'>Outil autonome de la Safe</div><div style='font-size: 70%; margin-top: 0px'>[Container: Python 3, Foundry (cast) : contracts/script/operation_safe.py]</div><div style='font-size: 80%; margin-top:10px'>Prépare, vérifie (condensats<br />recalculés, décodage, état de<br />la chaîne), fait signer par<br />portefeuille matériel et<br />relaie les transactions de la<br />Safe de l'éditeur, sans<br />service de Safe ; examine les<br />opérations du timelock<br />(0020).</div>"]
      style 27 fill:#438dd5,stroke:#2e6295,color:#ffffff
      28["<div style='font-weight: bold'>Contrats du registre</div><div style='font-size: 70%; margin-top: 0px'>[Container: Solidity, OpenZeppelin, ERC-721, proxy UUPS]</div><div style='font-size: 80%; margin-top:10px'>Code du projet déployé sur la<br />blockchain (version candidate<br />à l'audit :<br />registre-audit-rc1).</div>"]
      style 28 fill:#438dd5,stroke:#2e6295,color:#ffffff
    end

    4-. "<div>Identifie le revendeur<br />émetteur désigné par le<br />jeton, si l'enquête se fait<br />sans le propriétaire</div><div style='font-size: 70%'></div>" .->9
    4-. "<div>Requiert les informations de<br />l'attestation par la voie<br />judiciaire normale, sans le<br />propriétaire</div><div style='font-size: 70%'></div>" .->1
    10-. "<div>Sont déployés sur</div><div style='font-size: 70%'></div>" .->9
    1-. "<div>Saisit la vente et signe<br />l'attestation</div><div style='font-size: 70%'></div>" .->15
    2-. "<div>Prouve sa légitimité, cède,<br />déclare un vol, récupère son<br />compte</div><div style='font-size: 70%'></div>" .->16
    3-. "<div>Consulte l'IMEI, présente un<br />défi, vérifie la preuve et<br />reçoit le jeton</div><div style='font-size: 70%'></div>" .->16
    5-. "<div>Confirme une récupération et<br />remet sa part de la clé</div><div style='font-size: 70%'></div>" .->16
    6-. "<div>Préparent, vérifient et<br />signent (portefeuilles<br />matériels)</div><div style='font-size: 70%'></div>" .->27
    6-. "<div>Publient les avis sous 24 h</div><div style='font-size: 70%'></div>" .->13
    7-. "<div>Crée et révoque les jetons<br />d'API des revendeurs</div><div style='font-size: 70%'></div>" .->21
    7-. "<div>Bloque et débloque les<br />comptes</div><div style='font-size: 70%'></div>" .->23
    7-. "<div>Vérifie hors chaîne<br />l'identité du demandeur</div><div style='font-size: 70%'></div>" .->19
    16-. "<div>Communique l'adresse du<br />compte et la clé publique de<br />chiffrement (QR code)</div><div style='font-size: 70%'></div>" .->15
    15-. "<div>Obtient HMAC(pepper, IMEI)<br />avec son jeton d'API</div><div style='font-size: 70%'>[HTTPS]</div>" .->21
    15-. "<div>Fait sponsoriser l'émission</div><div style='font-size: 70%'>[HTTPS]</div>" .->23
    15-. "<div>Dépose l'attestation chiffrée<br />(dépôt signé ES256) et soumet<br />l'émission</div><div style='font-size: 70%'>[HTTPS, JSON-RPC bundler]</div>" .->17
    16-. "<div>Consulte le statut et la<br />concordance du jeton par<br />l'IMEI</div><div style='font-size: 70%'>[HTTPS]</div>" .->21
    16-. "<div>Fait sponsoriser ses<br />opérations (cession, statut)</div><div style='font-size: 70%'>[HTTPS]</div>" .->23
    16-. "<div>Soumet ses opérations<br />ERC-4337 et ses transactions<br />de récupération</div><div style='font-size: 70%'>[HTTPS]</div>" .->17
    16-. "<div>Demande la confirmation du<br />gardien de l'éditeur ;<br />récupère la part de la clé</div><div style='font-size: 70%'>[HTTPS]</div>" .->19
    16-. "<div>Lit l'attestation chiffrée<br />par son CID (toute passerelle<br />; octets contrôlés contre le<br />CID)</div><div style='font-size: 70%'>[HTTPS]</div>" .->8
    16-. "<div>Lit le jeton, son statut et<br />la clé du revendeur</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->28
    16-. "<div>Contrôle son compte Safe par<br />passkey ; vérifie une preuve<br />de possession (ERC-1271)</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->10
    16-. "<div>Échange défi, preuve et<br />présentation entre vendeur et<br />acquéreur (QR code)</div><div style='font-size: 70%'></div>" .->16
    16-. "<div>Transmet par divulgation<br />sélective IMEI, numéro de<br />série, modèle et revendeur</div><div style='font-size: 70%'></div>" .->4
    17-. "<div>Dépose et épingle</div><div style='font-size: 70%'>[API RPC Kubo]</div>" .->25
    25-. "<div>Publie ; le second<br />fournisseur épingle aussi</div><div style='font-size: 70%'>[IPFS, Pinning Service API]</div>" .->8
    17-. "<div>Simule puis soumet les<br />opérations (handleOps) et les<br />transactions relayées</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->10
    17-. "<div>Signe ses transactions</div><div style='font-size: 70%'>[PKCS#11 ou API KMS]</div>" .->18
    17-. "<div>Lit la clé ES256 du revendeur<br />et le paymaster</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->28
    19-. "<div>Signe sa confirmation</div><div style='font-size: 70%'></div>" .->20
    19-. "<div>Fait relayer sa confirmation</div><div style='font-size: 70%'>[HTTPS]</div>" .->17
    21-. "<div>Calcule le HMAC de l'IMEI</div><div style='font-size: 70%'>[PKCS#11]</div>" .->22
    21-. "<div>Lit jetonParHmac, le statut<br />et le rôle REVENDEUR</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->28
    23-. "<div>Signe le condensat EIP-712</div><div style='font-size: 70%'>[PKCS#11 ou API KMS]</div>" .->24
    23-. "<div>Lit le paymaster ; simule<br />l'appel au registre depuis le<br />compte</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->28
    26-. "<div>Lit événements et état :<br />timelock, registre, paymaster</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->28
    26-. "<div>Lit la Safe de l'éditeur, les<br />dépenses au point d'entrée et<br />le solde de l'adresse de<br />relais</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->10
    26-. "<div>Lit le journal (lecture<br />seule) et la santé</div><div style='font-size: 70%'></div>" .->23
    26-. "<div>Cherche l'identifiant de<br />l'opération dans les avis</div><div style='font-size: 70%'></div>" .->13
    26-. "<div>Envoie alertes et bilan<br />quotidien</div><div style='font-size: 70%'>[SMTP, TLS]</div>" .->12
    12-. "<div>Remet les alertes de<br />gouvernance et le bilan</div><div style='font-size: 70%'></div>" .->6
    12-. "<div>Remet toutes les alertes et<br />le bilan</div><div style='font-size: 70%'></div>" .->7
    27-. "<div>Fait exécuter les<br />transactions de la Safe de<br />l'éditeur ; alimente le dépôt<br />du paymaster et l'adresse de<br />relais</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->10
    10-. "<div>Le compte appelle le registre<br />; le point d'entrée fait<br />payer le paymaster ; la Safe<br />de l'éditeur gouverne</div><div style='font-size: 70%'></div>" .->28
    28-. "<div>Est déployé sur</div><div style='font-size: 70%'></div>" .->9

  end
```

### MVP Utilisateurs

Ce que voient les utilisateurs : applications, services qu'elles appellent, chaîne et IPFS.

```mermaid
graph LR
  linkStyle default fill:#ffffff

  subgraph diagram ["Container View: Système de tokénisation de téléphone reconditionné"]
    style diagram fill:#ffffff,stroke:#ffffff

    1["<div style='font-weight: bold'>Revendeur de téléphone reconditionné</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Relie la facture de vente<br />(FNE) au téléphone, signe<br />l'attestation d'origine et<br />émet le jeton à chaque vente.</div>"]
    style 1 fill:#08427b,stroke:#d9822b,color:#ffffff
    2["<div style='font-weight: bold'>Propriétaire du téléphone reconditionné</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Détient le jeton dans son<br />compte protégé par passkey et<br />la clé de ses données ;<br />prouve sa légitimité, cède le<br />téléphone, déclare un vol.</div>"]
    style 2 fill:#08427b,stroke:#052e56,color:#ffffff
    3["<div style='font-weight: bold'>Acquéreur d'occasion</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Vérifie le statut d'un<br />téléphone par son IMEI et la<br />possession du vendeur avant<br />l'achat, puis reçoit le<br />jeton.</div>"]
    style 3 fill:#08427b,stroke:#052e56,color:#ffffff
    4["<div style='font-weight: bold'>Forces de l'ordre / PLCC</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Reçoivent les éléments de<br />traçage d'un appareil déclaré<br />volé.</div>"]
    style 4 fill:#08427b,stroke:#d9822b,color:#ffffff
    5["<div style='font-weight: bold'>Proche gardien</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Utilisateur de l'application<br />désigné par le propriétaire ;<br />confirme une récupération du<br />compte et remet sa part de la<br />clé de chiffrement (0015).</div>"]
    style 5 fill:#3b6a99,stroke:#294a6b,color:#ffffff
    8["<div style='font-weight: bold'>IPFS</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Réseau de stockage adressé<br />par le contenu (CID) ; un<br />second fournisseur<br />d'épinglage indépendant<br />conserve aussi les<br />attestations chiffrées.</div>"]
    style 8 fill:#999999,stroke:#6b6b6b,color:#ffffff
    10["<div style='font-weight: bold'>Contrats tiers audités</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Déployés une fois pour<br />toutes, mêmes adresses sur<br />toutes les chaînes : Safe<br />v1.4.1 (comptes des<br />utilisateurs et Safe 2 sur 3<br />de l'éditeur), module Safe<br />4337, signataire WebAuthn<br />Safe, point d'entrée ERC-4337<br />v0.7, module de récupération<br />Candide (0007, 0015).</div>"]
    style 10 fill:#999999,stroke:#6b6b6b,color:#ffffff

    subgraph 14 ["Système de tokénisation de téléphone reconditionné"]
      style 14 fill:#ffffff,stroke:#0b4884,color:#0b4884

      15["<div style='font-weight: bold'>Application revendeur</div><div style='font-size: 70%; margin-top: 0px'>[Container: Web, Next.js (proposé, 0008) ; bibliothèque attestation/]</div><div style='font-size: 80%; margin-top:10px'>Au comptoir : saisit la<br />facture et le téléphone,<br />obtient le HMAC de l'IMEI,<br />établit l'attestation SD-JWT<br />signée (ES256), la chiffre<br />pour le propriétaire et le<br />revendeur, la dépose et émet<br />le jeton.</div>"]
      style 15 fill:#438dd5,stroke:#2e6295,color:#ffffff
      16["<div style='font-weight: bold'>Application propriétaire et acquéreur</div><div style='font-size: 70%; margin-top: 0px'>[Container: Flutter (proposé, 0008), Android et iOS]</div><div style='font-size: 80%; margin-top:10px'>Compte Safe protégé par<br />passkey (ERC-4337) et clé de<br />chiffrement ; reçoit le<br />jeton, prouve la possession<br />(défi EIP-712), divulgue<br />sélectivement, cède, déclare<br />un vol, gère ses gardiens et<br />sa récupération. Côté<br />acquéreur : consulte l'IMEI<br />et vérifie la preuve<br />(ERC-1271).</div>"]
      style 16 fill:#438dd5,stroke:#2e6295,color:#ffffff
      17["<div style='font-weight: bold'>Passerelle de l'éditeur</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem]</div><div style='font-size: 80%; margin-top:10px'>Seule porte d'entrée publique<br />côté serveur, sans pouvoir<br />sur les jetons : dépose et<br />épingle les attestations<br />chiffrées que signe un<br />revendeur inscrit (le RPC<br />IPFS n'est jamais exposé) ;<br />bundler ERC-4337 standard<br />(handleOps, notre paymaster<br />ou aucun, simulation avant<br />envoi) ; relais d'une liste<br />fermée de transactions de<br />récupération. Ne voit que des<br />données chiffrées ou<br />publiques (0024).</div>"]
      style 17 fill:#438dd5,stroke:#2e6295,color:#ffffff
      19["<div style='font-weight: bold'>Service de récupération (gardien de l'éditeur)</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js (proposé, 0015, 0023)]</div><div style='font-size: 80%; margin-top:10px'>Gardien n° 3 du compte :<br />confirme une récupération<br />après vérification hors<br />chaîne du demandeur ;<br />conserve scellée sa part de<br />la graine de chiffrement et<br />ne la remet qu'au compte<br />récupéré. Seul, il ne peut<br />rien (seuil 2 sur 3).</div>"]
      style 19 fill:#438dd5,stroke:#2e6295,color:#ffffff
      21["<div style='font-weight: bold'>Service de consultation</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem, PKCS#11]</div><div style='font-size: 80%; margin-top:10px'>Calcule HMAC(pepper, IMEI)<br />dans le coffre, lit le<br />registre et ne renvoie que le<br />statut et la concordance d'un<br />jeton présenté ; délivre le<br />HMAC aux seuls revendeurs<br />authentifiés (jeton d'API et<br />rôle REVENDEUR).<br />Centralisation assumée (0001,<br />0013, 0014).</div>"]
      style 21 fill:#438dd5,stroke:#2e6295,color:#ffffff
      23["<div style='font-weight: bold'>Service de sponsoring</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem]</div><div style='font-size: 80%; margin-top:10px'>Décide du paiement du gaz par<br />le paymaster : règles,<br />plafonds, quotas, simulation,<br />puis signature par une clé en<br />coffre ; journal d'une ligne<br />par décision, avec le<br />userOpHash (0021).</div>"]
      style 23 fill:#438dd5,stroke:#2e6295,color:#ffffff
      25[("<div style='font-weight: bold'>Nœud IPFS de l'éditeur</div><div style='font-size: 70%; margin-top: 0px'>[Container: Kubo]</div><div style='font-size: 80%; margin-top:10px'>Épingle les attestations<br />chiffrées (blocs bruts,<br />CIDv1) ; ne voit aucune<br />donnée en clair (0006).</div>")]
      style 25 fill:#438dd5,stroke:#2e6295,color:#ffffff
      28["<div style='font-weight: bold'>Contrats du registre</div><div style='font-size: 70%; margin-top: 0px'>[Container: Solidity, OpenZeppelin, ERC-721, proxy UUPS]</div><div style='font-size: 80%; margin-top:10px'>Code du projet déployé sur la<br />blockchain (version candidate<br />à l'audit :<br />registre-audit-rc1).</div>"]
      style 28 fill:#438dd5,stroke:#2e6295,color:#ffffff
    end

    4-. "<div>Requiert les informations de<br />l'attestation par la voie<br />judiciaire normale, sans le<br />propriétaire</div><div style='font-size: 70%'></div>" .->1
    1-. "<div>Saisit la vente et signe<br />l'attestation</div><div style='font-size: 70%'></div>" .->15
    2-. "<div>Prouve sa légitimité, cède,<br />déclare un vol, récupère son<br />compte</div><div style='font-size: 70%'></div>" .->16
    3-. "<div>Consulte l'IMEI, présente un<br />défi, vérifie la preuve et<br />reçoit le jeton</div><div style='font-size: 70%'></div>" .->16
    5-. "<div>Confirme une récupération et<br />remet sa part de la clé</div><div style='font-size: 70%'></div>" .->16
    16-. "<div>Communique l'adresse du<br />compte et la clé publique de<br />chiffrement (QR code)</div><div style='font-size: 70%'></div>" .->15
    15-. "<div>Obtient HMAC(pepper, IMEI)<br />avec son jeton d'API</div><div style='font-size: 70%'>[HTTPS]</div>" .->21
    15-. "<div>Fait sponsoriser l'émission</div><div style='font-size: 70%'>[HTTPS]</div>" .->23
    15-. "<div>Dépose l'attestation chiffrée<br />(dépôt signé ES256) et soumet<br />l'émission</div><div style='font-size: 70%'>[HTTPS, JSON-RPC bundler]</div>" .->17
    16-. "<div>Consulte le statut et la<br />concordance du jeton par<br />l'IMEI</div><div style='font-size: 70%'>[HTTPS]</div>" .->21
    16-. "<div>Fait sponsoriser ses<br />opérations (cession, statut)</div><div style='font-size: 70%'>[HTTPS]</div>" .->23
    16-. "<div>Soumet ses opérations<br />ERC-4337 et ses transactions<br />de récupération</div><div style='font-size: 70%'>[HTTPS]</div>" .->17
    16-. "<div>Demande la confirmation du<br />gardien de l'éditeur ;<br />récupère la part de la clé</div><div style='font-size: 70%'>[HTTPS]</div>" .->19
    16-. "<div>Lit l'attestation chiffrée<br />par son CID (toute passerelle<br />; octets contrôlés contre le<br />CID)</div><div style='font-size: 70%'>[HTTPS]</div>" .->8
    16-. "<div>Lit le jeton, son statut et<br />la clé du revendeur</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->28
    16-. "<div>Contrôle son compte Safe par<br />passkey ; vérifie une preuve<br />de possession (ERC-1271)</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->10
    16-. "<div>Échange défi, preuve et<br />présentation entre vendeur et<br />acquéreur (QR code)</div><div style='font-size: 70%'></div>" .->16
    16-. "<div>Transmet par divulgation<br />sélective IMEI, numéro de<br />série, modèle et revendeur</div><div style='font-size: 70%'></div>" .->4
    17-. "<div>Dépose et épingle</div><div style='font-size: 70%'>[API RPC Kubo]</div>" .->25
    25-. "<div>Publie ; le second<br />fournisseur épingle aussi</div><div style='font-size: 70%'>[IPFS, Pinning Service API]</div>" .->8
    17-. "<div>Simule puis soumet les<br />opérations (handleOps) et les<br />transactions relayées</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->10
    17-. "<div>Lit la clé ES256 du revendeur<br />et le paymaster</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->28
    19-. "<div>Fait relayer sa confirmation</div><div style='font-size: 70%'>[HTTPS]</div>" .->17
    21-. "<div>Lit jetonParHmac, le statut<br />et le rôle REVENDEUR</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->28
    23-. "<div>Lit le paymaster ; simule<br />l'appel au registre depuis le<br />compte</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->28
    10-. "<div>Le compte appelle le registre<br />; le point d'entrée fait<br />payer le paymaster ; la Safe<br />de l'éditeur gouverne</div><div style='font-size: 70%'></div>" .->28

  end
```

### Gouvernance Exploitation

Gouvernance et surveillance de l'éditeur (0020, 0021, 0022).

```mermaid
graph LR
  linkStyle default fill:#ffffff

  subgraph diagram ["Container View: Système de tokénisation de téléphone reconditionné"]
    style diagram fill:#ffffff,stroke:#ffffff

    6["<div style='font-weight: bold'>Signataires de la Safe de l'éditeur (S1, S2, S3)</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Personnes de l'éditeur, qui<br />opère le système de<br />tokénisation. Gouvernent le<br />registre sous timelock, la<br />liste blanche des revendeurs<br />et le paymaster ; publient<br />les avis (0020).</div>"]
    style 6 fill:#3b6a99,stroke:#294a6b,color:#ffffff
    7["<div style='font-weight: bold'>Exploitant des services de l'éditeur</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Personne de l'éditeur :<br />administre les jetons d'API<br />des revendeurs, les blocages<br />du sponsoring et les services<br />; reçoit les alertes (0021,<br />0022).</div>"]
    style 7 fill:#3b6a99,stroke:#294a6b,color:#ffffff
    10["<div style='font-weight: bold'>Contrats tiers audités</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Déployés une fois pour<br />toutes, mêmes adresses sur<br />toutes les chaînes : Safe<br />v1.4.1 (comptes des<br />utilisateurs et Safe 2 sur 3<br />de l'éditeur), module Safe<br />4337, signataire WebAuthn<br />Safe, point d'entrée ERC-4337<br />v0.7, module de récupération<br />Candide (0007, 0015).</div>"]
    style 10 fill:#999999,stroke:#6b6b6b,color:#ffffff
    11["<div style='font-weight: bold'>Safe{Wallet}</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Interface web de Safe : voie<br />courante de signature de la<br />Safe de l'éditeur (0020).</div>"]
    style 11 fill:#999999,stroke:#6b6b6b,color:#ffffff
    12["<div style='font-weight: bold'>Fournisseur de courriel (SMTP)</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Remplaçable ; à choisir avec<br />l'hébergement (0016, 0022).</div>"]
    style 12 fill:#999999,stroke:#6b6b6b,color:#ffffff
    13["<div style='font-weight: bold'>Dépôt public et site de l'éditeur</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Code source (Apache-2.0),<br />avis publics des opérations<br />de gouvernance<br />(docs/annonces), références<br />des déploiements.</div>"]
    style 13 fill:#999999,stroke:#6b6b6b,color:#ffffff

    subgraph 14 ["Système de tokénisation de téléphone reconditionné"]
      style 14 fill:#ffffff,stroke:#0b4884,color:#0b4884

      17["<div style='font-weight: bold'>Passerelle de l'éditeur</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem]</div><div style='font-size: 80%; margin-top:10px'>Seule porte d'entrée publique<br />côté serveur, sans pouvoir<br />sur les jetons : dépose et<br />épingle les attestations<br />chiffrées que signe un<br />revendeur inscrit (le RPC<br />IPFS n'est jamais exposé) ;<br />bundler ERC-4337 standard<br />(handleOps, notre paymaster<br />ou aucun, simulation avant<br />envoi) ; relais d'une liste<br />fermée de transactions de<br />récupération. Ne voit que des<br />données chiffrées ou<br />publiques (0024).</div>"]
      style 17 fill:#438dd5,stroke:#2e6295,color:#ffffff
      18[("<div style='font-weight: bold'>Coffre de la clé de relais</div><div style='font-size: 70%; margin-top: 0px'>[Container: SoftHSM2 (PKCS#11) en phase 1 ; AWS KMS en production]</div><div style='font-size: 80%; margin-top:10px'>Clé secp256k1 non exportable<br />de l'adresse de relais, qui<br />paie le gaz de soumission ;<br />aucun rôle, distincte des<br />clés de sponsoring, du pepper<br />et des signataires (0024).</div>")]
      style 18 fill:#438dd5,stroke:#2e6295,color:#ffffff
      21["<div style='font-weight: bold'>Service de consultation</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem, PKCS#11]</div><div style='font-size: 80%; margin-top:10px'>Calcule HMAC(pepper, IMEI)<br />dans le coffre, lit le<br />registre et ne renvoie que le<br />statut et la concordance d'un<br />jeton présenté ; délivre le<br />HMAC aux seuls revendeurs<br />authentifiés (jeton d'API et<br />rôle REVENDEUR).<br />Centralisation assumée (0001,<br />0013, 0014).</div>"]
      style 21 fill:#438dd5,stroke:#2e6295,color:#ffffff
      23["<div style='font-weight: bold'>Service de sponsoring</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem]</div><div style='font-size: 80%; margin-top:10px'>Décide du paiement du gaz par<br />le paymaster : règles,<br />plafonds, quotas, simulation,<br />puis signature par une clé en<br />coffre ; journal d'une ligne<br />par décision, avec le<br />userOpHash (0021).</div>"]
      style 23 fill:#438dd5,stroke:#2e6295,color:#ffffff
      24[("<div style='font-weight: bold'>Coffre de la clé de sponsoring</div><div style='font-size: 70%; margin-top: 0px'>[Container: SoftHSM2 (PKCS#11) en phase 1 ; AWS KMS en production]</div><div style='font-size: 80%; margin-top:10px'>Clé secp256k1 non exportable,<br />signataire immuable du<br />paymaster (0021).</div>")]
      style 24 fill:#438dd5,stroke:#2e6295,color:#ffffff
      26["<div style='font-weight: bold'>Veilleur</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem]</div><div style='font-size: 80%; margin-top:10px'>Lit la chaîne, le journal du<br />sponsoring et les avis ;<br />alerte sur les opérations du<br />timelock non annoncées, les<br />changements de signataires,<br />la dépense hors journal, le<br />dépôt bas et le solde bas de<br />l'adresse de relais. Aucune<br />clé, aucun pouvoir (0022).</div>"]
      style 26 fill:#438dd5,stroke:#2e6295,color:#ffffff
      27["<div style='font-weight: bold'>Outil autonome de la Safe</div><div style='font-size: 70%; margin-top: 0px'>[Container: Python 3, Foundry (cast) : contracts/script/operation_safe.py]</div><div style='font-size: 80%; margin-top:10px'>Prépare, vérifie (condensats<br />recalculés, décodage, état de<br />la chaîne), fait signer par<br />portefeuille matériel et<br />relaie les transactions de la<br />Safe de l'éditeur, sans<br />service de Safe ; examine les<br />opérations du timelock<br />(0020).</div>"]
      style 27 fill:#438dd5,stroke:#2e6295,color:#ffffff
      28["<div style='font-weight: bold'>Contrats du registre</div><div style='font-size: 70%; margin-top: 0px'>[Container: Solidity, OpenZeppelin, ERC-721, proxy UUPS]</div><div style='font-size: 80%; margin-top:10px'>Code du projet déployé sur la<br />blockchain (version candidate<br />à l'audit :<br />registre-audit-rc1).</div>"]
      style 28 fill:#438dd5,stroke:#2e6295,color:#ffffff
    end

    6-. "<div>Préparent, vérifient et<br />signent (portefeuilles<br />matériels)</div><div style='font-size: 70%'></div>" .->27
    6-. "<div>Proposent et signent (voie<br />courante)</div><div style='font-size: 70%'></div>" .->11
    6-. "<div>Publient les avis sous 24 h</div><div style='font-size: 70%'></div>" .->13
    7-. "<div>Crée et révoque les jetons<br />d'API des revendeurs</div><div style='font-size: 70%'></div>" .->21
    7-. "<div>Bloque et débloque les<br />comptes</div><div style='font-size: 70%'></div>" .->23
    17-. "<div>Simule puis soumet les<br />opérations (handleOps) et les<br />transactions relayées</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->10
    17-. "<div>Signe ses transactions</div><div style='font-size: 70%'>[PKCS#11 ou API KMS]</div>" .->18
    17-. "<div>Lit la clé ES256 du revendeur<br />et le paymaster</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->28
    21-. "<div>Lit jetonParHmac, le statut<br />et le rôle REVENDEUR</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->28
    23-. "<div>Signe le condensat EIP-712</div><div style='font-size: 70%'>[PKCS#11 ou API KMS]</div>" .->24
    23-. "<div>Lit le paymaster ; simule<br />l'appel au registre depuis le<br />compte</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->28
    26-. "<div>Lit événements et état :<br />timelock, registre, paymaster</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->28
    26-. "<div>Lit la Safe de l'éditeur, les<br />dépenses au point d'entrée et<br />le solde de l'adresse de<br />relais</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->10
    26-. "<div>Lit le journal (lecture<br />seule) et la santé</div><div style='font-size: 70%'></div>" .->23
    26-. "<div>Cherche l'identifiant de<br />l'opération dans les avis</div><div style='font-size: 70%'></div>" .->13
    26-. "<div>Envoie alertes et bilan<br />quotidien</div><div style='font-size: 70%'>[SMTP, TLS]</div>" .->12
    12-. "<div>Remet les alertes de<br />gouvernance et le bilan</div><div style='font-size: 70%'></div>" .->6
    12-. "<div>Remet toutes les alertes et<br />le bilan</div><div style='font-size: 70%'></div>" .->7
    27-. "<div>Fait exécuter les<br />transactions de la Safe de<br />l'éditeur ; alimente le dépôt<br />du paymaster et l'adresse de<br />relais</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->10
    11-. "<div>Fait exécuter les<br />transactions de la Safe de<br />l'éditeur</div><div style='font-size: 70%'></div>" .->10
    10-. "<div>Le compte appelle le registre<br />; le point d'entrée fait<br />payer le paymaster ; la Safe<br />de l'éditeur gouverne</div><div style='font-size: 70%'></div>" .->28

  end
```

### Composants Contrats

Composants des contrats du registre (`registre-audit-rc1`).

```mermaid
graph LR
  linkStyle default fill:#ffffff

  subgraph diagram ["Component View: Système de tokénisation de téléphone reconditionné - Contrats du registre"]
    style diagram fill:#ffffff,stroke:#ffffff

    10["<div style='font-weight: bold'>Contrats tiers audités</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Déployés une fois pour<br />toutes, mêmes adresses sur<br />toutes les chaînes : Safe<br />v1.4.1 (comptes des<br />utilisateurs et Safe 2 sur 3<br />de l'éditeur), module Safe<br />4337, signataire WebAuthn<br />Safe, point d'entrée ERC-4337<br />v0.7, module de récupération<br />Candide (0007, 0015).</div>"]
    style 10 fill:#999999,stroke:#6b6b6b,color:#ffffff

    subgraph 14 ["Système de tokénisation de téléphone reconditionné"]
      style 14 fill:#ffffff,stroke:#0b4884,color:#0b4884

      subgraph 28 ["Contrats du registre"]
        style 28 fill:#ffffff,stroke:#2e6295,color:#2e6295

        29["<div style='font-weight: bold'>Registre des jetons</div><div style='font-size: 70%; margin-top: 0px'>[Component: RegistreJetons, proxy UUPS]</div><div style='font-size: 80%; margin-top:10px'>ERC-721 : émission par un<br />revendeur autorisé (HMAC de<br />l'IMEI, CID de<br />l'attestation), transferts,<br />statut (actif, volé, perdu),<br />recherche jetonParHmac, clés<br />publiques des revendeurs.</div>"]
        style 29 fill:#85bbf0,stroke:#5d82a8,color:#000000
        30["<div style='font-weight: bold'>Paymaster</div><div style='font-size: 70%; margin-top: 0px'>[Component: PaymasterRegistre (PaymasterSigner)]</div><div style='font-size: 80%; margin-top:10px'>Paie le gaz des seuls appels<br />au registre (P1) signés par<br />le service de sponsoring (P2)<br />; dépôt alimenté et retiré<br />par la Safe.</div>"]
        style 30 fill:#85bbf0,stroke:#5d82a8,color:#000000
        31["<div style='font-weight: bold'>Timelock</div><div style='font-size: 70%; margin-top: 0px'>[Component: TimelockController d'OpenZeppelin]</div><div style='font-size: 80%; margin-top:10px'>Seul à pouvoir mettre à jour<br />le registre, après 7 jours ;<br />proposeur et annulateur : la<br />Safe de l'éditeur ; gel<br />irréversible en phase 4<br />(0005).</div>"]
        style 31 fill:#85bbf0,stroke:#5d82a8,color:#000000
      end

      16["<div style='font-weight: bold'>Application propriétaire et acquéreur</div><div style='font-size: 70%; margin-top: 0px'>[Container: Flutter (proposé, 0008), Android et iOS]</div><div style='font-size: 80%; margin-top:10px'>Compte Safe protégé par<br />passkey (ERC-4337) et clé de<br />chiffrement ; reçoit le<br />jeton, prouve la possession<br />(défi EIP-712), divulgue<br />sélectivement, cède, déclare<br />un vol, gère ses gardiens et<br />sa récupération. Côté<br />acquéreur : consulte l'IMEI<br />et vérifie la preuve<br />(ERC-1271).</div>"]
      style 16 fill:#438dd5,stroke:#2e6295,color:#ffffff
      21["<div style='font-weight: bold'>Service de consultation</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem, PKCS#11]</div><div style='font-size: 80%; margin-top:10px'>Calcule HMAC(pepper, IMEI)<br />dans le coffre, lit le<br />registre et ne renvoie que le<br />statut et la concordance d'un<br />jeton présenté ; délivre le<br />HMAC aux seuls revendeurs<br />authentifiés (jeton d'API et<br />rôle REVENDEUR).<br />Centralisation assumée (0001,<br />0013, 0014).</div>"]
      style 21 fill:#438dd5,stroke:#2e6295,color:#ffffff
      23["<div style='font-weight: bold'>Service de sponsoring</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem]</div><div style='font-size: 80%; margin-top:10px'>Décide du paiement du gaz par<br />le paymaster : règles,<br />plafonds, quotas, simulation,<br />puis signature par une clé en<br />coffre ; journal d'une ligne<br />par décision, avec le<br />userOpHash (0021).</div>"]
      style 23 fill:#438dd5,stroke:#2e6295,color:#ffffff
      26["<div style='font-weight: bold'>Veilleur</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem]</div><div style='font-size: 80%; margin-top:10px'>Lit la chaîne, le journal du<br />sponsoring et les avis ;<br />alerte sur les opérations du<br />timelock non annoncées, les<br />changements de signataires,<br />la dépense hors journal, le<br />dépôt bas et le solde bas de<br />l'adresse de relais. Aucune<br />clé, aucun pouvoir (0022).</div>"]
      style 26 fill:#438dd5,stroke:#2e6295,color:#ffffff
    end

    26-. "<div>Lit CallScheduled, Cancelled,<br />CallExecuted</div><div style='font-size: 70%'></div>" .->31
    26-. "<div>Lit le dépôt</div><div style='font-size: 70%'></div>" .->30
    16-. "<div>Lit le jeton et la clé du<br />revendeur</div><div style='font-size: 70%'></div>" .->29
    16-. "<div>Consulte le statut et la<br />concordance du jeton par<br />l'IMEI</div><div style='font-size: 70%'>[HTTPS]</div>" .->21
    16-. "<div>Fait sponsoriser ses<br />opérations (cession, statut)</div><div style='font-size: 70%'>[HTTPS]</div>" .->23
    16-. "<div>Contrôle son compte Safe par<br />passkey ; vérifie une preuve<br />de possession (ERC-1271)</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->10
    16-. "<div>Échange défi, preuve et<br />présentation entre vendeur et<br />acquéreur (QR code)</div><div style='font-size: 70%'></div>" .->16
    26-. "<div>Lit la Safe de l'éditeur, les<br />dépenses au point d'entrée et<br />le solde de l'adresse de<br />relais</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->10
    26-. "<div>Lit le journal (lecture<br />seule) et la santé</div><div style='font-size: 70%'></div>" .->23
    10-. "<div>Le compte du propriétaire ou<br />du revendeur appelle</div><div style='font-size: 70%'></div>" .->29
    10-. "<div>Le point d'entrée valide et<br />fait payer ; la Safe alimente<br />et retire le dépôt</div><div style='font-size: 70%'></div>" .->30
    10-. "<div>La Safe de l'éditeur<br />programme et annule</div><div style='font-size: 70%'></div>" .->31
    31-. "<div>Met à jour le code après le<br />délai</div><div style='font-size: 70%'></div>" .->29
    30-. "<div>Vérifie que l'appel vise le<br />registre et réussirait</div><div style='font-size: 70%'></div>" .->29
    23-. "<div>Signe l'autorisation de<br />paiement (hors chaîne)</div><div style='font-size: 70%'></div>" .->30
    21-. "<div>Lit</div><div style='font-size: 70%'></div>" .->29

  end
```

### Emission

Émission du jeton lors d'une vente.

```mermaid
graph LR
  linkStyle default fill:#ffffff

  subgraph diagram ["Dynamic View: Système de tokénisation de téléphone reconditionné"]
    style diagram fill:#ffffff,stroke:#ffffff

    subgraph 14 ["Système de tokénisation de téléphone reconditionné"]
      style 14 fill:#ffffff,stroke:#0b4884,color:#0b4884

      15["<div style='font-weight: bold'>Application revendeur</div><div style='font-size: 70%; margin-top: 0px'>[Container: Web, Next.js (proposé, 0008) ; bibliothèque attestation/]</div><div style='font-size: 80%; margin-top:10px'>Au comptoir : saisit la<br />facture et le téléphone,<br />obtient le HMAC de l'IMEI,<br />établit l'attestation SD-JWT<br />signée (ES256), la chiffre<br />pour le propriétaire et le<br />revendeur, la dépose et émet<br />le jeton.</div>"]
      style 15 fill:#438dd5,stroke:#2e6295,color:#ffffff
      16["<div style='font-weight: bold'>Application propriétaire et acquéreur</div><div style='font-size: 70%; margin-top: 0px'>[Container: Flutter (proposé, 0008), Android et iOS]</div><div style='font-size: 80%; margin-top:10px'>Compte Safe protégé par<br />passkey (ERC-4337) et clé de<br />chiffrement ; reçoit le<br />jeton, prouve la possession<br />(défi EIP-712), divulgue<br />sélectivement, cède, déclare<br />un vol, gère ses gardiens et<br />sa récupération. Côté<br />acquéreur : consulte l'IMEI<br />et vérifie la preuve<br />(ERC-1271).</div>"]
      style 16 fill:#438dd5,stroke:#2e6295,color:#ffffff
      17["<div style='font-weight: bold'>Passerelle de l'éditeur</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem]</div><div style='font-size: 80%; margin-top:10px'>Seule porte d'entrée publique<br />côté serveur, sans pouvoir<br />sur les jetons : dépose et<br />épingle les attestations<br />chiffrées que signe un<br />revendeur inscrit (le RPC<br />IPFS n'est jamais exposé) ;<br />bundler ERC-4337 standard<br />(handleOps, notre paymaster<br />ou aucun, simulation avant<br />envoi) ; relais d'une liste<br />fermée de transactions de<br />récupération. Ne voit que des<br />données chiffrées ou<br />publiques (0024).</div>"]
      style 17 fill:#438dd5,stroke:#2e6295,color:#ffffff
      21["<div style='font-weight: bold'>Service de consultation</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem, PKCS#11]</div><div style='font-size: 80%; margin-top:10px'>Calcule HMAC(pepper, IMEI)<br />dans le coffre, lit le<br />registre et ne renvoie que le<br />statut et la concordance d'un<br />jeton présenté ; délivre le<br />HMAC aux seuls revendeurs<br />authentifiés (jeton d'API et<br />rôle REVENDEUR).<br />Centralisation assumée (0001,<br />0013, 0014).</div>"]
      style 21 fill:#438dd5,stroke:#2e6295,color:#ffffff
      22[("<div style='font-weight: bold'>Coffre du pepper</div><div style='font-size: 70%; margin-top: 0px'>[Container: PKCS#11 : SoftHSM2 en phase 1 ; production à choisir (0013)]</div><div style='font-size: 80%; margin-top:10px'>Pepper du HMAC de l'IMEI, non<br />exportable ; ne permet aucun<br />déchiffrement.</div>")]
      style 22 fill:#438dd5,stroke:#2e6295,color:#ffffff
      23["<div style='font-weight: bold'>Service de sponsoring</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem]</div><div style='font-size: 80%; margin-top:10px'>Décide du paiement du gaz par<br />le paymaster : règles,<br />plafonds, quotas, simulation,<br />puis signature par une clé en<br />coffre ; journal d'une ligne<br />par décision, avec le<br />userOpHash (0021).</div>"]
      style 23 fill:#438dd5,stroke:#2e6295,color:#ffffff
      25[("<div style='font-weight: bold'>Nœud IPFS de l'éditeur</div><div style='font-size: 70%; margin-top: 0px'>[Container: Kubo]</div><div style='font-size: 80%; margin-top:10px'>Épingle les attestations<br />chiffrées (blocs bruts,<br />CIDv1) ; ne voit aucune<br />donnée en clair (0006).</div>")]
      style 25 fill:#438dd5,stroke:#2e6295,color:#ffffff
      28["<div style='font-weight: bold'>Contrats du registre</div><div style='font-size: 70%; margin-top: 0px'>[Container: Solidity, OpenZeppelin, ERC-721, proxy UUPS]</div><div style='font-size: 80%; margin-top:10px'>Code du projet déployé sur la<br />blockchain (version candidate<br />à l'audit :<br />registre-audit-rc1).</div>"]
      style 28 fill:#438dd5,stroke:#2e6295,color:#ffffff
    end

    1["<div style='font-weight: bold'>Revendeur de téléphone reconditionné</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Relie la facture de vente<br />(FNE) au téléphone, signe<br />l'attestation d'origine et<br />émet le jeton à chaque vente.</div>"]
    style 1 fill:#08427b,stroke:#d9822b,color:#ffffff
    2["<div style='font-weight: bold'>Propriétaire du téléphone reconditionné</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Détient le jeton dans son<br />compte protégé par passkey et<br />la clé de ses données ;<br />prouve sa légitimité, cède le<br />téléphone, déclare un vol.</div>"]
    style 2 fill:#08427b,stroke:#052e56,color:#ffffff
    10["<div style='font-weight: bold'>Contrats tiers audités</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Déployés une fois pour<br />toutes, mêmes adresses sur<br />toutes les chaînes : Safe<br />v1.4.1 (comptes des<br />utilisateurs et Safe 2 sur 3<br />de l'éditeur), module Safe<br />4337, signataire WebAuthn<br />Safe, point d'entrée ERC-4337<br />v0.7, module de récupération<br />Candide (0007, 0015).</div>"]
    style 10 fill:#999999,stroke:#6b6b6b,color:#ffffff

    2-. "<div>1. Ouvre son compte et<br />affiche son QR code</div><div style='font-size: 70%'></div>" .->16
    16-. "<div>2. Adresse du compte et clé<br />publique de chiffrement</div><div style='font-size: 70%'></div>" .->15
    1-. "<div>3. Saisit la facture FNE et<br />le téléphone (IMEI, série,<br />modèle)</div><div style='font-size: 70%'></div>" .->15
    15-. "<div>4. Demande HMAC(pepper, IMEI)<br />avec son jeton d'API</div><div style='font-size: 70%'>[HTTPS]</div>" .->21
    21-. "<div>5. Calcule le HMAC dans le<br />coffre</div><div style='font-size: 70%'>[PKCS#11]</div>" .->22
    15-. "<div>6. Signe l'attestation<br />(SD-JWT, ES256), la chiffre<br />(AES-256-GCM, HPKE) et la<br />dépose, dépôt signé par sa<br />clé ES256 inscrite</div><div style='font-size: 70%'>[HTTPS, JSON-RPC bundler]</div>" .->17
    17-. "<div>7. Dépose et épingle ;<br />obtient le CID</div><div style='font-size: 70%'>[API RPC Kubo]</div>" .->25
    15-. "<div>8. Fait sponsoriser<br />emettre(compte, HMAC, CID)</div><div style='font-size: 70%'>[HTTPS]</div>" .->23
    15-. "<div>9. Soumet l'opération signée</div><div style='font-size: 70%'>[HTTPS, JSON-RPC bundler]</div>" .->17
    17-. "<div>10. handleOps au point<br />d'entrée</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->10
    10-. "<div>11. Le paymaster paie ; le<br />registre émet le jeton vers<br />le compte du propriétaire</div><div style='font-size: 70%'></div>" .->28

  end
```

### CU1 PreuveLegitimite

CU1 — Prouver sa légitimité.

```mermaid
graph LR
  linkStyle default fill:#ffffff

  subgraph diagram ["Dynamic View: Système de tokénisation de téléphone reconditionné"]
    style diagram fill:#ffffff,stroke:#ffffff

    subgraph 14 ["Système de tokénisation de téléphone reconditionné"]
      style 14 fill:#ffffff,stroke:#0b4884,color:#0b4884

      16["<div style='font-weight: bold'>Application propriétaire et acquéreur</div><div style='font-size: 70%; margin-top: 0px'>[Container: Flutter (proposé, 0008), Android et iOS]</div><div style='font-size: 80%; margin-top:10px'>Compte Safe protégé par<br />passkey (ERC-4337) et clé de<br />chiffrement ; reçoit le<br />jeton, prouve la possession<br />(défi EIP-712), divulgue<br />sélectivement, cède, déclare<br />un vol, gère ses gardiens et<br />sa récupération. Côté<br />acquéreur : consulte l'IMEI<br />et vérifie la preuve<br />(ERC-1271).</div>"]
      style 16 fill:#438dd5,stroke:#2e6295,color:#ffffff
      28["<div style='font-weight: bold'>Contrats du registre</div><div style='font-size: 70%; margin-top: 0px'>[Container: Solidity, OpenZeppelin, ERC-721, proxy UUPS]</div><div style='font-size: 80%; margin-top:10px'>Code du projet déployé sur la<br />blockchain (version candidate<br />à l'audit :<br />registre-audit-rc1).</div>"]
      style 28 fill:#438dd5,stroke:#2e6295,color:#ffffff
    end

    2["<div style='font-weight: bold'>Propriétaire du téléphone reconditionné</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Détient le jeton dans son<br />compte protégé par passkey et<br />la clé de ses données ;<br />prouve sa légitimité, cède le<br />téléphone, déclare un vol.</div>"]
    style 2 fill:#08427b,stroke:#052e56,color:#ffffff
    3["<div style='font-weight: bold'>Acquéreur d'occasion</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Vérifie le statut d'un<br />téléphone par son IMEI et la<br />possession du vendeur avant<br />l'achat, puis reçoit le<br />jeton.</div>"]
    style 3 fill:#08427b,stroke:#052e56,color:#ffffff
    8["<div style='font-weight: bold'>IPFS</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Réseau de stockage adressé<br />par le contenu (CID) ; un<br />second fournisseur<br />d'épinglage indépendant<br />conserve aussi les<br />attestations chiffrées.</div>"]
    style 8 fill:#999999,stroke:#6b6b6b,color:#ffffff
    10["<div style='font-weight: bold'>Contrats tiers audités</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Déployés une fois pour<br />toutes, mêmes adresses sur<br />toutes les chaînes : Safe<br />v1.4.1 (comptes des<br />utilisateurs et Safe 2 sur 3<br />de l'éditeur), module Safe<br />4337, signataire WebAuthn<br />Safe, point d'entrée ERC-4337<br />v0.7, module de récupération<br />Candide (0007, 0015).</div>"]
    style 10 fill:#999999,stroke:#6b6b6b,color:#ffffff

    3-. "<div>1. Présente un défi EIP-712<br />aléatoire (QR code)</div><div style='font-size: 70%'></div>" .->16
    2-. "<div>2. Accepte, signe avec sa<br />passkey et choisit les champs<br />à révéler</div><div style='font-size: 70%'></div>" .->16
    16-. "<div>3. Lit l'attestation chiffrée<br />par son CID et la déchiffre<br />localement</div><div style='font-size: 70%'>[HTTPS]</div>" .->8
    16-. "<div>4. Remet la preuve et la<br />présentation sélective liée à<br />la preuve</div><div style='font-size: 70%'></div>" .->16
    16-. "<div>5. (Acquéreur) Vérifie la<br />signature du compte<br />(ERC-1271)</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->10
    16-. "<div>6. (Acquéreur) Vérifie que le<br />compte détient le jeton et la<br />clé du revendeur</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->28

  end
```

### CU2 Cession

CU2 — Céder un téléphone sans facture.

```mermaid
graph LR
  linkStyle default fill:#ffffff

  subgraph diagram ["Dynamic View: Système de tokénisation de téléphone reconditionné"]
    style diagram fill:#ffffff,stroke:#ffffff

    subgraph 14 ["Système de tokénisation de téléphone reconditionné"]
      style 14 fill:#ffffff,stroke:#0b4884,color:#0b4884

      16["<div style='font-weight: bold'>Application propriétaire et acquéreur</div><div style='font-size: 70%; margin-top: 0px'>[Container: Flutter (proposé, 0008), Android et iOS]</div><div style='font-size: 80%; margin-top:10px'>Compte Safe protégé par<br />passkey (ERC-4337) et clé de<br />chiffrement ; reçoit le<br />jeton, prouve la possession<br />(défi EIP-712), divulgue<br />sélectivement, cède, déclare<br />un vol, gère ses gardiens et<br />sa récupération. Côté<br />acquéreur : consulte l'IMEI<br />et vérifie la preuve<br />(ERC-1271).</div>"]
      style 16 fill:#438dd5,stroke:#2e6295,color:#ffffff
      17["<div style='font-weight: bold'>Passerelle de l'éditeur</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem]</div><div style='font-size: 80%; margin-top:10px'>Seule porte d'entrée publique<br />côté serveur, sans pouvoir<br />sur les jetons : dépose et<br />épingle les attestations<br />chiffrées que signe un<br />revendeur inscrit (le RPC<br />IPFS n'est jamais exposé) ;<br />bundler ERC-4337 standard<br />(handleOps, notre paymaster<br />ou aucun, simulation avant<br />envoi) ; relais d'une liste<br />fermée de transactions de<br />récupération. Ne voit que des<br />données chiffrées ou<br />publiques (0024).</div>"]
      style 17 fill:#438dd5,stroke:#2e6295,color:#ffffff
      21["<div style='font-weight: bold'>Service de consultation</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem, PKCS#11]</div><div style='font-size: 80%; margin-top:10px'>Calcule HMAC(pepper, IMEI)<br />dans le coffre, lit le<br />registre et ne renvoie que le<br />statut et la concordance d'un<br />jeton présenté ; délivre le<br />HMAC aux seuls revendeurs<br />authentifiés (jeton d'API et<br />rôle REVENDEUR).<br />Centralisation assumée (0001,<br />0013, 0014).</div>"]
      style 21 fill:#438dd5,stroke:#2e6295,color:#ffffff
      23["<div style='font-weight: bold'>Service de sponsoring</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem]</div><div style='font-size: 80%; margin-top:10px'>Décide du paiement du gaz par<br />le paymaster : règles,<br />plafonds, quotas, simulation,<br />puis signature par une clé en<br />coffre ; journal d'une ligne<br />par décision, avec le<br />userOpHash (0021).</div>"]
      style 23 fill:#438dd5,stroke:#2e6295,color:#ffffff
      28["<div style='font-weight: bold'>Contrats du registre</div><div style='font-size: 70%; margin-top: 0px'>[Container: Solidity, OpenZeppelin, ERC-721, proxy UUPS]</div><div style='font-size: 80%; margin-top:10px'>Code du projet déployé sur la<br />blockchain (version candidate<br />à l'audit :<br />registre-audit-rc1).</div>"]
      style 28 fill:#438dd5,stroke:#2e6295,color:#ffffff
    end

    2["<div style='font-weight: bold'>Propriétaire du téléphone reconditionné</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Détient le jeton dans son<br />compte protégé par passkey et<br />la clé de ses données ;<br />prouve sa légitimité, cède le<br />téléphone, déclare un vol.</div>"]
    style 2 fill:#08427b,stroke:#052e56,color:#ffffff
    3["<div style='font-weight: bold'>Acquéreur d'occasion</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Vérifie le statut d'un<br />téléphone par son IMEI et la<br />possession du vendeur avant<br />l'achat, puis reçoit le<br />jeton.</div>"]
    style 3 fill:#08427b,stroke:#052e56,color:#ffffff
    10["<div style='font-weight: bold'>Contrats tiers audités</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Déployés une fois pour<br />toutes, mêmes adresses sur<br />toutes les chaînes : Safe<br />v1.4.1 (comptes des<br />utilisateurs et Safe 2 sur 3<br />de l'éditeur), module Safe<br />4337, signataire WebAuthn<br />Safe, point d'entrée ERC-4337<br />v0.7, module de récupération<br />Candide (0007, 0015).</div>"]
    style 10 fill:#999999,stroke:#6b6b6b,color:#ffffff

    3-. "<div>1. Saisit l'IMEI et le numéro<br />du jeton présenté</div><div style='font-size: 70%'></div>" .->16
    16-. "<div>2. Demande le statut et la<br />concordance</div><div style='font-size: 70%'>[HTTPS]</div>" .->21
    21-. "<div>3. Lit jetonParHmac et le<br />statut</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->28
    2-. "<div>4. Prouve sa possession (CU1)</div><div style='font-size: 70%'></div>" .->16
    16-. "<div>5. Fait sponsoriser le<br />transfert vers le compte de<br />l'acquéreur</div><div style='font-size: 70%'>[HTTPS]</div>" .->23
    16-. "<div>6. Soumet l'opération signée<br />par passkey</div><div style='font-size: 70%'>[HTTPS]</div>" .->17
    17-. "<div>7. handleOps</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->10
    10-. "<div>8. Transfert enregistré :<br />l'acquéreur hérite de<br />l'historique</div><div style='font-size: 70%'></div>" .->28

  end
```

### CU3 DeclarationVol

CU3 — Déclarer un vol, avec le propriétaire.

```mermaid
graph LR
  linkStyle default fill:#ffffff

  subgraph diagram ["Dynamic View: Système de tokénisation de téléphone reconditionné"]
    style diagram fill:#ffffff,stroke:#ffffff

    subgraph 14 ["Système de tokénisation de téléphone reconditionné"]
      style 14 fill:#ffffff,stroke:#0b4884,color:#0b4884

      16["<div style='font-weight: bold'>Application propriétaire et acquéreur</div><div style='font-size: 70%; margin-top: 0px'>[Container: Flutter (proposé, 0008), Android et iOS]</div><div style='font-size: 80%; margin-top:10px'>Compte Safe protégé par<br />passkey (ERC-4337) et clé de<br />chiffrement ; reçoit le<br />jeton, prouve la possession<br />(défi EIP-712), divulgue<br />sélectivement, cède, déclare<br />un vol, gère ses gardiens et<br />sa récupération. Côté<br />acquéreur : consulte l'IMEI<br />et vérifie la preuve<br />(ERC-1271).</div>"]
      style 16 fill:#438dd5,stroke:#2e6295,color:#ffffff
      17["<div style='font-weight: bold'>Passerelle de l'éditeur</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem]</div><div style='font-size: 80%; margin-top:10px'>Seule porte d'entrée publique<br />côté serveur, sans pouvoir<br />sur les jetons : dépose et<br />épingle les attestations<br />chiffrées que signe un<br />revendeur inscrit (le RPC<br />IPFS n'est jamais exposé) ;<br />bundler ERC-4337 standard<br />(handleOps, notre paymaster<br />ou aucun, simulation avant<br />envoi) ; relais d'une liste<br />fermée de transactions de<br />récupération. Ne voit que des<br />données chiffrées ou<br />publiques (0024).</div>"]
      style 17 fill:#438dd5,stroke:#2e6295,color:#ffffff
      21["<div style='font-weight: bold'>Service de consultation</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem, PKCS#11]</div><div style='font-size: 80%; margin-top:10px'>Calcule HMAC(pepper, IMEI)<br />dans le coffre, lit le<br />registre et ne renvoie que le<br />statut et la concordance d'un<br />jeton présenté ; délivre le<br />HMAC aux seuls revendeurs<br />authentifiés (jeton d'API et<br />rôle REVENDEUR).<br />Centralisation assumée (0001,<br />0013, 0014).</div>"]
      style 21 fill:#438dd5,stroke:#2e6295,color:#ffffff
      23["<div style='font-weight: bold'>Service de sponsoring</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem]</div><div style='font-size: 80%; margin-top:10px'>Décide du paiement du gaz par<br />le paymaster : règles,<br />plafonds, quotas, simulation,<br />puis signature par une clé en<br />coffre ; journal d'une ligne<br />par décision, avec le<br />userOpHash (0021).</div>"]
      style 23 fill:#438dd5,stroke:#2e6295,color:#ffffff
      28["<div style='font-weight: bold'>Contrats du registre</div><div style='font-size: 70%; margin-top: 0px'>[Container: Solidity, OpenZeppelin, ERC-721, proxy UUPS]</div><div style='font-size: 80%; margin-top:10px'>Code du projet déployé sur la<br />blockchain (version candidate<br />à l'audit :<br />registre-audit-rc1).</div>"]
      style 28 fill:#438dd5,stroke:#2e6295,color:#ffffff
    end

    2["<div style='font-weight: bold'>Propriétaire du téléphone reconditionné</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Détient le jeton dans son<br />compte protégé par passkey et<br />la clé de ses données ;<br />prouve sa légitimité, cède le<br />téléphone, déclare un vol.</div>"]
    style 2 fill:#08427b,stroke:#052e56,color:#ffffff
    3["<div style='font-weight: bold'>Acquéreur d'occasion</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Vérifie le statut d'un<br />téléphone par son IMEI et la<br />possession du vendeur avant<br />l'achat, puis reçoit le<br />jeton.</div>"]
    style 3 fill:#08427b,stroke:#052e56,color:#ffffff
    4["<div style='font-weight: bold'>Forces de l'ordre / PLCC</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Reçoivent les éléments de<br />traçage d'un appareil déclaré<br />volé.</div>"]
    style 4 fill:#08427b,stroke:#d9822b,color:#ffffff
    10["<div style='font-weight: bold'>Contrats tiers audités</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Déployés une fois pour<br />toutes, mêmes adresses sur<br />toutes les chaînes : Safe<br />v1.4.1 (comptes des<br />utilisateurs et Safe 2 sur 3<br />de l'éditeur), module Safe<br />4337, signataire WebAuthn<br />Safe, point d'entrée ERC-4337<br />v0.7, module de récupération<br />Candide (0007, 0015).</div>"]
    style 10 fill:#999999,stroke:#6b6b6b,color:#ffffff

    2-. "<div>1. Déclare le vol</div><div style='font-size: 70%'></div>" .->16
    16-. "<div>2. Fait sponsoriser<br />modifierStatut(volé)</div><div style='font-size: 70%'>[HTTPS]</div>" .->23
    16-. "<div>3. Soumet l'opération</div><div style='font-size: 70%'>[HTTPS]</div>" .->17
    17-. "<div>4. handleOps</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->10
    10-. "<div>5. Statut « volé » enregistré</div><div style='font-size: 70%'></div>" .->28
    3-. "<div>6. Consulte plus tard l'IMEI</div><div style='font-size: 70%'></div>" .->16
    16-. "<div>7. Demande le statut</div><div style='font-size: 70%'>[HTTPS]</div>" .->21
    21-. "<div>8. Lit le statut « volé »</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->28
    16-. "<div>9. Transmet IMEI, série,<br />modèle et revendeur par<br />divulgation sélective</div><div style='font-size: 70%'></div>" .->4

  end
```

### CU3 SansProprietaire

CU3 — Enquête sans le propriétaire.

```mermaid
graph LR
  linkStyle default fill:#ffffff

  subgraph diagram ["Dynamic View: Système de tokénisation de téléphone reconditionné"]
    style diagram fill:#ffffff,stroke:#ffffff

    1["<div style='font-weight: bold'>Revendeur de téléphone reconditionné</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Relie la facture de vente<br />(FNE) au téléphone, signe<br />l'attestation d'origine et<br />émet le jeton à chaque vente.</div>"]
    style 1 fill:#08427b,stroke:#d9822b,color:#ffffff
    4["<div style='font-weight: bold'>Forces de l'ordre / PLCC</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Reçoivent les éléments de<br />traçage d'un appareil déclaré<br />volé.</div>"]
    style 4 fill:#08427b,stroke:#d9822b,color:#ffffff
    9["<div style='font-weight: bold'>Arbitrum One (L2 Ethereum)</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Blockchain publique :<br />unicité, propriété,<br />transferts et statut des<br />jetons. Arbitrum Sepolia en<br />phase 1.</div>"]
    style 9 fill:#999999,stroke:#6b6b6b,color:#ffffff

    4-. "<div>1. Identifie le revendeur<br />émetteur désigné par le jeton</div><div style='font-size: 70%'></div>" .->9
    4-. "<div>2. Requiert les informations<br />par la voie judiciaire<br />normale</div><div style='font-size: 70%'></div>" .->1

  end
```

### Recuperation

Récupération du compte par les gardiens (0015).

```mermaid
graph LR
  linkStyle default fill:#ffffff

  subgraph diagram ["Dynamic View: Système de tokénisation de téléphone reconditionné"]
    style diagram fill:#ffffff,stroke:#ffffff

    subgraph 14 ["Système de tokénisation de téléphone reconditionné"]
      style 14 fill:#ffffff,stroke:#0b4884,color:#0b4884

      16["<div style='font-weight: bold'>Application propriétaire et acquéreur</div><div style='font-size: 70%; margin-top: 0px'>[Container: Flutter (proposé, 0008), Android et iOS]</div><div style='font-size: 80%; margin-top:10px'>Compte Safe protégé par<br />passkey (ERC-4337) et clé de<br />chiffrement ; reçoit le<br />jeton, prouve la possession<br />(défi EIP-712), divulgue<br />sélectivement, cède, déclare<br />un vol, gère ses gardiens et<br />sa récupération. Côté<br />acquéreur : consulte l'IMEI<br />et vérifie la preuve<br />(ERC-1271).</div>"]
      style 16 fill:#438dd5,stroke:#2e6295,color:#ffffff
      17["<div style='font-weight: bold'>Passerelle de l'éditeur</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem]</div><div style='font-size: 80%; margin-top:10px'>Seule porte d'entrée publique<br />côté serveur, sans pouvoir<br />sur les jetons : dépose et<br />épingle les attestations<br />chiffrées que signe un<br />revendeur inscrit (le RPC<br />IPFS n'est jamais exposé) ;<br />bundler ERC-4337 standard<br />(handleOps, notre paymaster<br />ou aucun, simulation avant<br />envoi) ; relais d'une liste<br />fermée de transactions de<br />récupération. Ne voit que des<br />données chiffrées ou<br />publiques (0024).</div>"]
      style 17 fill:#438dd5,stroke:#2e6295,color:#ffffff
      19["<div style='font-weight: bold'>Service de récupération (gardien de l'éditeur)</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js (proposé, 0015, 0023)]</div><div style='font-size: 80%; margin-top:10px'>Gardien n° 3 du compte :<br />confirme une récupération<br />après vérification hors<br />chaîne du demandeur ;<br />conserve scellée sa part de<br />la graine de chiffrement et<br />ne la remet qu'au compte<br />récupéré. Seul, il ne peut<br />rien (seuil 2 sur 3).</div>"]
      style 19 fill:#438dd5,stroke:#2e6295,color:#ffffff
      20[("<div style='font-weight: bold'>Coffre du gardien</div><div style='font-size: 70%; margin-top: 0px'>[Container: KMS ou HSM]</div><div style='font-size: 80%; margin-top:10px'>Clé ECDSA non exportable du<br />gardien de l'éditeur,<br />distincte des clés de<br />sponsoring et du pepper<br />(0015).</div>")]
      style 20 fill:#438dd5,stroke:#2e6295,color:#ffffff
    end

    2["<div style='font-weight: bold'>Propriétaire du téléphone reconditionné</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Détient le jeton dans son<br />compte protégé par passkey et<br />la clé de ses données ;<br />prouve sa légitimité, cède le<br />téléphone, déclare un vol.</div>"]
    style 2 fill:#08427b,stroke:#052e56,color:#ffffff
    5["<div style='font-weight: bold'>Proche gardien</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Utilisateur de l'application<br />désigné par le propriétaire ;<br />confirme une récupération du<br />compte et remet sa part de la<br />clé de chiffrement (0015).</div>"]
    style 5 fill:#3b6a99,stroke:#294a6b,color:#ffffff
    7["<div style='font-weight: bold'>Exploitant des services de l'éditeur</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Personne de l'éditeur :<br />administre les jetons d'API<br />des revendeurs, les blocages<br />du sponsoring et les services<br />; reçoit les alertes (0021,<br />0022).</div>"]
    style 7 fill:#3b6a99,stroke:#294a6b,color:#ffffff
    10["<div style='font-weight: bold'>Contrats tiers audités</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Déployés une fois pour<br />toutes, mêmes adresses sur<br />toutes les chaînes : Safe<br />v1.4.1 (comptes des<br />utilisateurs et Safe 2 sur 3<br />de l'éditeur), module Safe<br />4337, signataire WebAuthn<br />Safe, point d'entrée ERC-4337<br />v0.7, module de récupération<br />Candide (0007, 0015).</div>"]
    style 10 fill:#999999,stroke:#6b6b6b,color:#ffffff

    2-. "<div>1. Sur un nouveau téléphone,<br />crée une passkey et demande<br />la récupération</div><div style='font-size: 70%'></div>" .->16
    5-. "<div>2. Le proche confirme</div><div style='font-size: 70%'></div>" .->16
    16-. "<div>3. Demande la confirmation du<br />gardien de l'éditeur</div><div style='font-size: 70%'>[HTTPS]</div>" .->19
    7-. "<div>4. Vérifie hors chaîne<br />l'identité du demandeur</div><div style='font-size: 70%'></div>" .->19
    19-. "<div>5. Signe la confirmation</div><div style='font-size: 70%'></div>" .->20
    19-. "<div>6. Fait relayer les<br />confirmations</div><div style='font-size: 70%'>[HTTPS]</div>" .->17
    17-. "<div>7. Lance le délai de garde<br />(Candide), puis finalise : la<br />nouvelle passkey devient<br />propriétaire</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->10
    16-. "<div>8. Récupère la part scellée<br />du service</div><div style='font-size: 70%'>[HTTPS]</div>" .->19
    5-. "<div>9. Le proche remet sa part :<br />la clé de chiffrement est<br />reconstituée</div><div style='font-size: 70%'></div>" .->16

  end
```

### MiseAJourGouvernee

Mise à jour gouvernée du registre et sa surveillance.

```mermaid
graph LR
  linkStyle default fill:#ffffff

  subgraph diagram ["Dynamic View: Système de tokénisation de téléphone reconditionné"]
    style diagram fill:#ffffff,stroke:#ffffff

    subgraph 14 ["Système de tokénisation de téléphone reconditionné"]
      style 14 fill:#ffffff,stroke:#0b4884,color:#0b4884

      26["<div style='font-weight: bold'>Veilleur</div><div style='font-size: 70%; margin-top: 0px'>[Container: TypeScript, Node.js, viem]</div><div style='font-size: 80%; margin-top:10px'>Lit la chaîne, le journal du<br />sponsoring et les avis ;<br />alerte sur les opérations du<br />timelock non annoncées, les<br />changements de signataires,<br />la dépense hors journal, le<br />dépôt bas et le solde bas de<br />l'adresse de relais. Aucune<br />clé, aucun pouvoir (0022).</div>"]
      style 26 fill:#438dd5,stroke:#2e6295,color:#ffffff
      27["<div style='font-weight: bold'>Outil autonome de la Safe</div><div style='font-size: 70%; margin-top: 0px'>[Container: Python 3, Foundry (cast) : contracts/script/operation_safe.py]</div><div style='font-size: 80%; margin-top:10px'>Prépare, vérifie (condensats<br />recalculés, décodage, état de<br />la chaîne), fait signer par<br />portefeuille matériel et<br />relaie les transactions de la<br />Safe de l'éditeur, sans<br />service de Safe ; examine les<br />opérations du timelock<br />(0020).</div>"]
      style 27 fill:#438dd5,stroke:#2e6295,color:#ffffff
      28["<div style='font-weight: bold'>Contrats du registre</div><div style='font-size: 70%; margin-top: 0px'>[Container: Solidity, OpenZeppelin, ERC-721, proxy UUPS]</div><div style='font-size: 80%; margin-top:10px'>Code du projet déployé sur la<br />blockchain (version candidate<br />à l'audit :<br />registre-audit-rc1).</div>"]
      style 28 fill:#438dd5,stroke:#2e6295,color:#ffffff
    end

    6["<div style='font-weight: bold'>Signataires de la Safe de l'éditeur (S1, S2, S3)</div><div style='font-size: 70%; margin-top: 0px'>[Person]</div><div style='font-size: 80%; margin-top:10px'>Personnes de l'éditeur, qui<br />opère le système de<br />tokénisation. Gouvernent le<br />registre sous timelock, la<br />liste blanche des revendeurs<br />et le paymaster ; publient<br />les avis (0020).</div>"]
    style 6 fill:#3b6a99,stroke:#294a6b,color:#ffffff
    10["<div style='font-weight: bold'>Contrats tiers audités</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Déployés une fois pour<br />toutes, mêmes adresses sur<br />toutes les chaînes : Safe<br />v1.4.1 (comptes des<br />utilisateurs et Safe 2 sur 3<br />de l'éditeur), module Safe<br />4337, signataire WebAuthn<br />Safe, point d'entrée ERC-4337<br />v0.7, module de récupération<br />Candide (0007, 0015).</div>"]
    style 10 fill:#999999,stroke:#6b6b6b,color:#ffffff
    12["<div style='font-weight: bold'>Fournisseur de courriel (SMTP)</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Remplaçable ; à choisir avec<br />l'hébergement (0016, 0022).</div>"]
    style 12 fill:#999999,stroke:#6b6b6b,color:#ffffff
    13["<div style='font-weight: bold'>Dépôt public et site de l'éditeur</div><div style='font-size: 70%; margin-top: 0px'>[Software System]</div><div style='font-size: 80%; margin-top:10px'>Code source (Apache-2.0),<br />avis publics des opérations<br />de gouvernance<br />(docs/annonces), références<br />des déploiements.</div>"]
    style 13 fill:#999999,stroke:#6b6b6b,color:#ffffff

    6-. "<div>1. Préparent et vérifient la<br />programmation ; deux<br />signatures</div><div style='font-size: 70%'></div>" .->27
    27-. "<div>2. La Safe de l'éditeur<br />programme l'opération</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->10
    10-. "<div>3. Le timelock enregistre<br />(CallScheduled)</div><div style='font-size: 70%'></div>" .->28
    26-. "<div>4. Détecte la programmation</div><div style='font-size: 70%'>[JSON-RPC]</div>" .->28
    26-. "<div>5. Cherche l'avis sous 24 h</div><div style='font-size: 70%'></div>" .->13
    6-. "<div>6. Publient l'avis</div><div style='font-size: 70%'></div>" .->13
    26-. "<div>7. Alerte si l'avis manque :<br />l'opération est annulée</div><div style='font-size: 70%'>[SMTP, TLS]</div>" .->12

  end
```
