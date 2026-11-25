/**
 * Passage d'une signature ECDSA secp256k1 brute, produite par un coffre, à la signature
 * Ethereum de 65 octets attendue par le paymaster (`ECDSA.tryRecover` d'OpenZeppelin).
 *
 * Un coffre (HSM par PKCS#11, ou KMS cloud) ne connaît pas Ethereum. Il rend `r` et `s`,
 * en format brut (PKCS#11 : `r ‖ s`) ou DER (KMS). Il ne fournit pas l'indice de
 * récupération `v`, et rien ne garantit que `s` soit dans la moitié basse de l'ordre
 * de la courbe. Or OpenZeppelin refuse un `s` haut (malléabilité, EIP-2). Il faut donc :
 *   1. ramener `s` dans la moitié basse (`s' = n − s` : la signature reste valide) ;
 *   2. trouver `v` (27 ou 28) en récupérant l'adresse et en la comparant à celle du coffre.
 *
 * La clé publique, elle, se lit dans le coffre : point non compressé (`04 ‖ x ‖ y`), d'où
 * l'adresse Ethereum (les 20 derniers octets de keccak256(x ‖ y)).
 */
import { getAddress, isAddressEqual, keccak256, recoverAddress, toHex, type Address, type Hex } from "viem";

/** Ordre du groupe de secp256k1. */
export const N_SECP256K1 = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const DEMI_N = N_SECP256K1 / 2n;

/** OID de secp256k1 (1.3.132.0.10), encodé DER : c'est `CKA_EC_PARAMS` en PKCS#11. */
export const OID_SECP256K1_DER = Buffer.from("06052b8104000a", "hex");

/** Interface commune des coffres : seule l'adresse sort, jamais la clé. */
export interface Signataire {
  readonly adresse: Address;
  /** Description pour le journal (type de coffre, libellé ou identifiant de clé). */
  readonly description: string;
  /** Signe un condensat de 32 octets ; rend la signature Ethereum `r ‖ s ‖ v` (65 octets). */
  signer(condensat: Hex): Promise<Hex>;
}

/** Adresse Ethereum d'un point public non compressé de 65 octets (`04 ‖ x ‖ y`). */
export function adresseDuPoint(point: Uint8Array): Address {
  if (point.length !== 65 || point[0] !== 0x04) throw new Error("point public non compressé de 65 octets attendu");
  return getAddress(`0x${keccak256(point.subarray(1)).slice(-40)}`);
}

/**
 * Point public depuis `CKA_EC_POINT` : PKCS#11 l'enveloppe normalement dans une OCTET
 * STRING DER (`04 41 04 …`) ; certains coffres le rendent nu (`04 …`, 65 octets).
 */
export function pointDepuisEcPoint(valeur: Uint8Array): Uint8Array {
  if (valeur.length === 65 && valeur[0] === 0x04) return valeur;
  if (valeur.length === 67 && valeur[0] === 0x04 && valeur[1] === 0x41 && valeur[2] === 0x04) return valeur.subarray(2);
  throw new Error("CKA_EC_POINT inattendu (secp256k1 non compressé attendu)");
}

/**
 * Point public depuis une `SubjectPublicKeyInfo` DER (KMS : `GetPublicKey`). Exige la courbe
 * secp256k1 : 30 56 30 10 06 07 <id-ecPublicKey> 06 05 <secp256k1> 03 42 00 04 x y.
 */
export function pointDepuisSpki(der: Uint8Array): Uint8Array {
  const b = Buffer.from(der);
  if (b.length !== 88 || b[0] !== 0x30 || !b.includes(OID_SECP256K1_DER)) {
    throw new Error("clé publique secp256k1 attendue (SubjectPublicKeyInfo de 88 octets)");
  }
  if (b[20] !== 0x03 || b[21] !== 0x42 || b[22] !== 0x00) throw new Error("BIT STRING de la clé publique inattendu");
  return new Uint8Array(b.subarray(23));
}

/** Lit `r` et `s` d'une signature DER : SEQUENCE { INTEGER r, INTEGER s }. */
export function rsDepuisDer(der: Uint8Array): { r: bigint; s: bigint } {
  const b = Buffer.from(der);
  let i = 0;
  const lireLongueur = (): number => {
    const l = b[i++]!;
    if (l < 0x80) return l;
    if (l === 0x81) return b[i++]!;
    throw new Error("longueur DER non gérée");
  };
  if (b[i++] !== 0x30) throw new Error("signature DER : SEQUENCE attendue");
  const total = lireLongueur();
  if (i + total !== b.length) throw new Error("signature DER : longueur incohérente");
  const entier = (): bigint => {
    if (b[i++] !== 0x02) throw new Error("signature DER : INTEGER attendu");
    const l = lireLongueur();
    if (l < 1 || l > 33) throw new Error("signature DER : entier hors limites");
    const v = BigInt(`0x${b.subarray(i, i + l).toString("hex")}`);
    i += l;
    return v;
  };
  const r = entier();
  const s = entier();
  if (i !== b.length) throw new Error("signature DER : octets en trop");
  return { r, s };
}

/** Lit `r` et `s` d'une signature brute PKCS#11 (`CKM_ECDSA`) : `r ‖ s`, 2 × 32 octets. */
export function rsDepuisBrut(brut: Uint8Array): { r: bigint; s: bigint } {
  if (brut.length !== 64) throw new Error("signature brute de 64 octets attendue");
  const h = Buffer.from(brut).toString("hex");
  return { r: BigInt(`0x${h.slice(0, 64)}`), s: BigInt(`0x${h.slice(64)}`) };
}

/**
 * Signature Ethereum `r ‖ s ‖ v` (65 octets), `s` bas, `v` ∈ {27, 28} choisi pour que
 * l'adresse récupérée soit celle du coffre. Refuse si aucune ne correspond : le coffre
 * aurait signé avec une autre clé, ou un autre condensat.
 */
export async function signatureEthereum(condensat: Hex, rs: { r: bigint; s: bigint }, adresse: Address): Promise<Hex> {
  const { r } = rs;
  let { s } = rs;
  if (r <= 0n || r >= N_SECP256K1 || s <= 0n || s >= N_SECP256K1) throw new Error("signature hors de l'ordre de la courbe");
  if (s > DEMI_N) s = N_SECP256K1 - s;
  const corps = `${toHex(r, { size: 32 })}${toHex(s, { size: 32 }).slice(2)}`;
  for (const v of ["1b", "1c"]) {
    const signature = `${corps}${v}` as Hex;
    if (isAddressEqual(await recoverAddress({ hash: condensat, signature }), adresse)) return signature;
  }
  throw new Error("la signature du coffre ne correspond pas à son adresse");
}
