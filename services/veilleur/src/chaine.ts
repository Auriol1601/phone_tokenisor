/**
 * Lecture de la chaîne pour le veilleur (décision 0022) : lecture seule, aucune clé.
 * Journaux de nos contrats et, sur le point d'entrée, seulement ceux de nos paymasters.
 */
import { type Address, createPublicClient, getAddress, type Hex, http, keccak256, pad, parseAbi, toHex } from "viem";
import type { Reference } from "./config.ts";
import { decoder, type Evenement, type JournalBrut, SUJET_OPERATION, SUJETS_CONTRATS, SUJETS_DEPOT } from "./evenements.ts";
import type { EtatChaine } from "./regles.ts";

const ABI = parseAbi([
  "function getOwners() view returns (address[])",
  "function getThreshold() view returns (uint256)",
  "function getModulesPaginated(address start, uint256 pageSize) view returns (address[] array, address next)",
  "function getMinDelay() view returns (uint256)",
  "function owner() view returns (address)",
  "function SIGNATAIRE() view returns (address)",
  "function solde() view returns (uint256)",
]);
const SENTINELLE: Address = "0x0000000000000000000000000000000000000001";
const EMPLACEMENT_IMPLEMENTATION: Hex = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
const EMPLACEMENT_GARDE: Hex = keccak256(toHex("guard_manager.guard.address"));

export interface LecteurChaine {
  chainId(): Promise<number>;
  dernierBloc(): Promise<bigint>;
  journaux(ref: Reference, de: bigint, a: bigint): Promise<{ evenements: Evenement[]; inconnus: number }>;
  etat(ref: Reference, bloc: bigint): Promise<EtatChaine>;
  blocDeDate(horodatage: number): Promise<bigint>;
}

export class ChaineViem implements LecteurChaine {
  private client;
  private horodatages = new Map<bigint, number>();

  constructor(url: string) {
    this.client = createPublicClient({ transport: http(url, { retryCount: 3, timeout: 30_000 }) });
  }

  chainId() {
    return this.client.getChainId();
  }

  dernierBloc() {
    return this.client.getBlockNumber();
  }

  private async horodatage(bloc: bigint): Promise<number> {
    let t = this.horodatages.get(bloc);
    if (t === undefined) {
      t = Number((await this.client.getBlock({ blockNumber: bloc })).timestamp);
      if (this.horodatages.size > 10_000) this.horodatages.clear();
      this.horodatages.set(bloc, t);
    }
    return t;
  }

  private brut(filtre: { address?: Address | Address[]; topics: (Hex | Hex[] | null)[] }, de: bigint, a: bigint): Promise<JournalBrut[]> {
    return this.client.request({
      method: "eth_getLogs",
      params: [{ ...filtre, fromBlock: toHex(de), toBlock: toHex(a) }],
    } as never) as Promise<JournalBrut[]>;
  }

  async journaux(ref: Reference, de: bigint, a: bigint) {
    const nos = [ref.timelock, ref.multisig, ref.registre, ref.paymaster, ...(ref.paymasterPrecedent ? [ref.paymasterPrecedent] : [])];
    const paymasters = [ref.paymaster, ...(ref.paymasterPrecedent ? [ref.paymasterPrecedent] : [])].map((p) => pad(p.toLowerCase() as Hex));
    const lots = await Promise.all([
      this.brut({ address: nos, topics: [SUJETS_CONTRATS] }, de, a),
      this.brut({ address: ref.entryPoint, topics: [SUJET_OPERATION, null, null, paymasters] }, de, a),
      this.brut({ address: ref.entryPoint, topics: [SUJETS_DEPOT, paymasters] }, de, a),
    ]);
    const tous = lots.flat().sort((x, y) => Number(BigInt(x.blockNumber) - BigInt(y.blockNumber)) || Number(x.logIndex) - Number(y.logIndex));
    const evenements: Evenement[] = [];
    let inconnus = 0;
    for (const j of tous) {
      const e = decoder(j, await this.horodatage(BigInt(j.blockNumber)));
      if (e) evenements.push(e);
      else inconnus++;
    }
    return { evenements, inconnus };
  }

  async etat(ref: Reference, bloc: bigint): Promise<EtatChaine> {
    const lire = <T>(address: Address, functionName: string, args: unknown[] = []) =>
      this.client.readContract({ address, abi: ABI, functionName, args, blockNumber: bloc } as never) as Promise<T>;
    const mot = async (address: Address, slot: Hex) => getAddress(`0x${((await this.client.getStorageAt({ address, slot, blockNumber: bloc })) ?? "0x").slice(-40).padStart(40, "0")}`);
    const [signataires, seuil, modules, delai, implementation, garde, proprietaire, signataire, solde, soldePrecedent, horodatage] = await Promise.all([
      lire<readonly Address[]>(ref.multisig, "getOwners"),
      lire<bigint>(ref.multisig, "getThreshold"),
      lire<readonly [readonly Address[], Address]>(ref.multisig, "getModulesPaginated", [SENTINELLE, 10n]),
      lire<bigint>(ref.timelock, "getMinDelay"),
      mot(ref.registre, EMPLACEMENT_IMPLEMENTATION),
      mot(ref.multisig, EMPLACEMENT_GARDE),
      lire<Address>(ref.paymaster, "owner"),
      lire<Address>(ref.paymaster, "SIGNATAIRE"),
      lire<bigint>(ref.paymaster, "solde"),
      ref.paymasterPrecedent ? lire<bigint>(ref.paymasterPrecedent, "solde") : Promise.resolve(undefined),
      this.horodatage(bloc),
    ]);
    const soldeRelais = ref.relais ? await this.client.getBalance({ address: ref.relais, blockNumber: bloc }) : undefined;
    return {
      bloc,
      horodatage,
      signataires: [...signataires],
      seuil: Number(seuil),
      modules: [...modules[0]],
      garde,
      delaiTimelock: Number(delai),
      implementation,
      proprietairePaymaster: proprietaire,
      signatairePaymaster: signataire,
      solde,
      ...(soldePrecedent !== undefined ? { soldePrecedent } : {}),
      ...(soldeRelais !== undefined ? { soldeRelais } : {}),
    };
  }

  /** Premier bloc dont l'horodatage est ≥ `horodatage` (recherche dichotomique). */
  async blocDeDate(horodatage: number): Promise<bigint> {
    let bas = 0n;
    let haut = await this.dernierBloc();
    while (bas < haut) {
      const milieu = (bas + haut) / 2n;
      if ((await this.horodatage(milieu)) < horodatage) bas = milieu + 1n;
      else haut = milieu;
    }
    return bas;
  }
}
