# 0003 — Blockchain : Arbitrum One, jetons ERC-721

- **Statut** : Accepté
- **Date** : 2026-11-09
- **Constitution** : art. 4 (mission 6), art. 9

## Contexte

IPFS garantit l'**intégrité** des données, mais ni la **propriété** ni l'**unicité**. Il faut
un registre public des jetons, qui survive à la disparition de l'éditeur (mission 6), avec
des frais compatibles avec un jeton par téléphone vendu.

## Options

| Critère | Arbitrum One | Base | Polygon PoS |
|---|---|---|---|
| Nature | Rollup optimiste sur Ethereum | Rollup optimiste sur Ethereum (OP Stack) | **Chaîne latérale** : sécurité assurée par ses propres validateurs |
| Maturité L2BEAT | Stage 1 | Stage 1 (depuis novembre 2026, sous revue) | Non classé (hors rollups) |
| Mises à jour du protocole | Délai de plusieurs jours : les utilisateurs peuvent sortir avant | **Sans délai** : multisig coordinateur et Security Council | Gouvernance Polygon |
| Gouvernance | DAO Arbitrum | Coinbase (opérateur du séquenceur) | Polygon Labs et validateurs |
| Frais (transaction simple) | Quelques millièmes à quelques centimes de $ | Environ 1 à 10 fois moins cher qu'Arbitrum | Inférieurs au centime |
| Précompilé passkey (RIP-7212) | Oui (ArbOS 30) | Oui | Probable, non confirmé |
| Écosystème ERC-4337 / paymaster | Large | Large, plus Coinbase Smart Wallet et paymaster intégrés | Large |

*Données de novembre 2026, collectées sur des sources secondaires : à revérifier sur L2BEAT.*

Autres options écartées d'emblée :
- **Ethereum L1** : frais trop élevés et trop variables pour un jeton par vente ;
- **blockchain permissionnée** (consortium) : contredit la mission 6, car les preuves
  dépendraient des opérateurs du consortium.

## Décision

**Arbitrum One**, testnet **Arbitrum Sepolia**. Jetons au standard **ERC-721**. Chaque jeton
référence le CID IPFS de l'attestation chiffrée.

Raisons :
- **Polygon PoS** est écarté : chaîne latérale, sa sécurité ne repose pas sur Ethereum ;
- aux volumes visés, l'écart de frais entre Arbitrum et Base est négligeable (de l'ordre du
  centime par opération, payé par le paymaster, voir [0004](0004-frais-sponsorises.md)) ;
- le critère décisif est la mission 6 : sur Base, une seule entreprise peut modifier le
  protocole sans délai ; sur Arbitrum, les mises à jour passent par une DAO et laissent un
  délai de sortie.

## Conséquences

- Base reste l'alternative crédible si l'intégration avec Coinbase Smart Wallet devenait
  prioritaire. Changer de réseau après le lancement imposerait une migration des jetons.
- Le coût réel d'une émission et d'un transfert sera mesuré au jalon 1.

## Sources

- [L2BEAT](https://l2beat.com)
- [Rollup Stages 2026](https://www.iamuvin.com/blog/l2-rollup-stages-risk-guide-2026)
- [Base vs Arbitrum 2026](https://eco.com/support/en/articles/15183718-base-vs-arbitrum-2026-which-l2-fits-your-use-case)
- [Best Ethereum L2s 2026](https://eco.com/support/en/articles/14798699-best-ethereum-l2s-in-2026-fees-tvl-tps-compared)
- [Polygon PoS fees](https://polygonposvspolygon.com/polygon-pos-transaction-fees.html)
- [RIP-7212](https://github.com/ethereum/RIPs/blob/master/RIPS/rip-7212.md)
- [AIP Arbitrum RIP-7212 (ArbOS 30)](https://forum.arbitrum.foundation/t/aip-support-rip-7212-for-account-abstraction-wallets-arbos-30/23298)
