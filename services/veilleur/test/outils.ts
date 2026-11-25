/** Données fictives communes aux tests du veilleur. */
import type { Address, Hex } from "viem";
import type { Reference } from "../src/config.ts";
import type { Evenement } from "../src/evenements.ts";
import type { EtatChaine, Lecture } from "../src/regles.ts";

export const T0 = Date.UTC(2026, 10, 25, 12) / 1000;
const a = (n: number): Address => `0x${n.toString(16).padStart(40, "0")}` as Address;

export const REF: Reference = {
  chainId: 421614,
  multisig: a(0x5afe),
  timelock: a(0x7111),
  registre: a(0x4e6),
  paymaster: a(0xfa7e1),
  paymasterPrecedent: a(0xfa7e0),
  paymasterSignataire: a(0x5160),
  entryPoint: "0x0000000071727De22E5E9d8BAf0edAc6f37da032",
  implementation: a(0x1111),
  signataires: [a(0x51), a(0x52), a(0x53)],
  seuil: 2,
  delaiTimelock: 300,
  depotCible: 3_000_000_000_000_000n,
};

export function etat(o: Partial<EtatChaine> = {}): EtatChaine {
  return {
    bloc: 1000n,
    horodatage: T0,
    signataires: [...REF.signataires],
    seuil: 2,
    modules: [],
    garde: a(0),
    delaiTimelock: 300,
    implementation: REF.implementation,
    proprietairePaymaster: REF.multisig,
    signatairePaymaster: REF.paymasterSignataire,
    solde: REF.depotCible!,
    soldePrecedent: 0n,
    ...o,
  };
}

let rang = 0;
export function ev(nom: string, args: Record<string, unknown>, o: Partial<Evenement> = {}): Evenement {
  rang++;
  return { nom, contrat: REF.multisig, args, bloc: 900n, horodatage: T0 - 60, transaction: `0x${rang.toString(16).padStart(64, "0")}` as Hex, index: 0, ...o };
}

export function lecture(o: Partial<Lecture> = {}): Lecture {
  return {
    ref: REF,
    maintenant: T0,
    delaiAnnonce: 86_400,
    annoncesDepuis: 0,
    evenements: [],
    inconnus: 0,
    etat: etat(),
    journal: { lignes: [], illisibles: 0 },
    annonces: { cite: () => false },
    ...o,
  };
}

export const ID: Hex = `0x${"ab".repeat(32)}`;
export const DONNEES_MAJ: Hex =
  "0x4f1ef286000000000000000000000000eF8735f2121d9C8f84F09Ee60161Fa87f4c90D2800000000000000000000000000000000000000000000000000000000000000400000000000000000000000000000000000000000000000000000000000000000";
