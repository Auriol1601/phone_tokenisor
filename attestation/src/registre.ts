/**
 * Lecture sur la chaîne de ce qui authentifie une attestation, sans l'éditeur (art. 7 règle 3) :
 * l'événement `Emis` du jeton (revendeur, CID inscrit) et la clé de signature que ce revendeur
 * avait enregistrée **au moment de l'émission** (dernier `RevendeurAutorise` qui la précède).
 *
 * La clé courante (`cleRevendeur`) ne suffit pas : elle est effacée à la révocation et remplacée
 * à chaque renouvellement ; les attestations déjà émises doivent rester vérifiables.
 *
 * Les nœuds publics limitent `eth_getLogs` à une plage de blocs (10 millions sur Arbitrum
 * Sepolia) : la recherche remonte par fenêtres. Un indice de bloc (fourni par le détenteur ou
 * par l'indexeur) évite la recherche ; il est contrôlé, jamais cru.
 */
import { isAddressEqual, parseAbi, parseAbiItem, type Address, type Hex, type PublicClient } from "viem";

const EVENEMENT_EMIS = parseAbiItem(
  "event Emis(uint256 indexed idJeton, bytes32 indexed hmacImei, address indexed revendeur, address destinataire, string cid)",
);
const EVENEMENT_AUTORISE = parseAbiItem("event RevendeurAutorise(address indexed revendeur, bytes clePublique)");
const ABI_REGISTRE = parseAbi([
  "function jeton(uint256 idJeton) view returns ((bytes32 hmacImei, address revendeur, uint8 statut, string cid))",
]);

/** Fenêtre de recherche, sous la limite des nœuds publics. */
export const FENETRE_BLOCS = 9_000_000n;

export type Emission = {
  idJeton: bigint;
  bloc: bigint;
  indexLog: number;
  revendeur: Address;
  hmacImei: Hex;
  destinataire: Address;
  cid: string;
};

type Options = { indiceBloc?: bigint; fenetres?: number };

/** Remonte par fenêtres depuis `depuis` et renvoie les journaux retenus de la première fenêtre qui en contient. */
async function remonter<T>(
  lire: (de: bigint, a: bigint) => Promise<T[]>,
  depuis: bigint,
  fenetres: number,
  garder: (journal: T) => boolean = () => true,
): Promise<T[]> {
  let haut = depuis;
  for (let i = 0; i < fenetres && haut >= 0n; i++) {
    const bas = haut >= FENETRE_BLOCS ? haut - FENETRE_BLOCS + 1n : 0n;
    const journaux = (await lire(bas, haut)).filter(garder);
    if (journaux.length > 0) return journaux;
    if (bas === 0n) break;
    haut = bas - 1n;
  }
  return [];
}

/** Événement d'émission du jeton : qui l'a émis, et quel CID il a inscrit. */
export async function emissionDuJeton(client: PublicClient, registre: Address, idJeton: bigint, options: Options = {}): Promise<Emission> {
  const lire = (de: bigint, a: bigint) =>
    client.getLogs({ address: registre, event: EVENEMENT_EMIS, args: { idJeton }, fromBlock: de, toBlock: a, strict: true });
  let journaux = options.indiceBloc !== undefined ? await lire(options.indiceBloc, options.indiceBloc) : [];
  if (journaux.length === 0) journaux = await remonter(lire, await client.getBlockNumber(), options.fenetres ?? 12);
  const journal = journaux[0];
  if (!journal) throw new Error(`émission du jeton n° ${idJeton} introuvable`);
  const { revendeur, hmacImei, destinataire, cid } = journal.args;
  // Contrôle de cohérence avec l'état courant (le CID d'un jeton ne change jamais).
  const etat = await client.readContract({ address: registre, abi: ABI_REGISTRE, functionName: "jeton", args: [idJeton] });
  if (etat.cid !== cid || !isAddressEqual(etat.revendeur, revendeur)) throw new Error("événement d'émission incohérent avec le registre");
  return { idJeton, bloc: journal.blockNumber, indexLog: journal.logIndex, revendeur, hmacImei, destinataire, cid };
}

/** Clé publique de signature du revendeur en vigueur au moment de l'émission. */
export async function cleRevendeurAEmission(client: PublicClient, registre: Address, emission: Emission, options: Options = {}): Promise<Hex> {
  const lire = (de: bigint, a: bigint) =>
    client.getLogs({
      address: registre,
      event: EVENEMENT_AUTORISE,
      args: { revendeur: emission.revendeur },
      fromBlock: de,
      toBlock: a,
      strict: true,
    });
  const avant = await remonter(lire, emission.bloc, options.fenetres ?? 12, (j) => j.blockNumber < emission.bloc || j.logIndex < emission.indexLog);
  const dernier = avant.sort((a, b) => (a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1)).at(-1);
  if (!dernier) throw new Error(`aucune clé enregistrée pour ${emission.revendeur} avant l'émission`);
  return dernier.args.clePublique;
}
