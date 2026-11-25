/**
 * Coffre de la clé de sponsoring par l'interface PKCS#11 (décision 0021).
 *
 * La clé privée secp256k1 est **générée dans le coffre** (`CKM_EC_KEY_PAIR_GEN`), marquée
 * `CKA_SENSITIVE` et non `CKA_EXTRACTABLE`. Le coffre atteste aussi `CKA_ALWAYS_SENSITIVE`
 * et `CKA_NEVER_EXTRACTABLE` : la clé n'a jamais existé hors de lui. Le service lit la clé
 * publique (`CKA_EC_POINT`), d'où l'adresse, et demande `CKM_ECDSA` sur un condensat de
 * 32 octets. La signature brute `r ‖ s` est mise au format Ethereum par `signature.ts`.
 *
 * Phase 1 : SoftHSM2. La même interface vaut pour un HSM matériel qui gère secp256k1
 * (YubiHSM 2, par exemple). Les KMS cloud ne proposent pas secp256k1 par PKCS#11 : voir
 * `coffre-kms.ts`.
 */
import pkcs11js from "pkcs11js";
import { type Address, type Hex, hexToBytes } from "viem";
import { adresseDuPoint, OID_SECP256K1_DER, pointDepuisEcPoint, rsDepuisBrut, type Signataire, signatureEthereum } from "./signature.ts";

/** Libellé versionné : une rotation crée `sponsoring-v2`, pour un nouveau paymaster. */
export const LIBELLE_CLE = "sponsoring-v1";

type Objet = Buffer;

export class CoffrePkcs11 {
  private readonly pkcs11: pkcs11js.PKCS11;
  private readonly session: Buffer;

  private constructor(pkcs11: pkcs11js.PKCS11, session: Buffer) {
    this.pkcs11 = pkcs11;
    this.session = session;
  }

  /** Ouvre une session authentifiée sur le jeton `libelleJeton`. */
  static ouvrir(bibliotheque: string, libelleJeton: string, pin: string): CoffrePkcs11 {
    const pkcs11 = new pkcs11js.PKCS11();
    pkcs11.load(bibliotheque);
    pkcs11.C_Initialize();
    const slot = pkcs11
      .C_GetSlotList(true)
      .find((s) => pkcs11.C_GetTokenInfo(s).label.trim() === libelleJeton);
    if (!slot) throw new Error(`jeton PKCS#11 « ${libelleJeton} » introuvable`);
    const session = pkcs11.C_OpenSession(slot, pkcs11js.CKF_SERIAL_SESSION | pkcs11js.CKF_RW_SESSION);
    pkcs11.C_Login(session, pkcs11js.CKU_USER, pin);
    return new CoffrePkcs11(pkcs11, session);
  }

  fermer(): void {
    this.pkcs11.C_Logout(this.session);
    this.pkcs11.C_CloseSession(this.session);
    this.pkcs11.C_Finalize();
  }

  private trouver(classe: number, libelle: string): Objet | null {
    this.pkcs11.C_FindObjectsInit(this.session, [
      { type: pkcs11js.CKA_CLASS, value: classe },
      { type: pkcs11js.CKA_LABEL, value: libelle },
    ]);
    const trouves = this.pkcs11.C_FindObjects(this.session, 2);
    this.pkcs11.C_FindObjectsFinal(this.session);
    if (trouves.length > 1) throw new Error(`plusieurs objets « ${libelle} »`);
    return trouves[0] ?? null;
  }

  /** Vrai si la paire `libelle` existe (clé privée et clé publique). */
  cleExiste(libelle = LIBELLE_CLE): boolean {
    return this.trouver(pkcs11js.CKO_PRIVATE_KEY, libelle) !== null && this.trouver(pkcs11js.CKO_PUBLIC_KEY, libelle) !== null;
  }

  /** Génère la paire secp256k1 dans le coffre ; rend son adresse Ethereum. */
  genererCle(libelle = LIBELLE_CLE): Address {
    if (this.trouver(pkcs11js.CKO_PRIVATE_KEY, libelle) || this.trouver(pkcs11js.CKO_PUBLIC_KEY, libelle)) {
      throw new Error(`clé « ${libelle} » déjà présente`);
    }
    const id = Buffer.from(libelle, "utf8");
    this.pkcs11.C_GenerateKeyPair(
      this.session,
      { mechanism: pkcs11js.CKM_EC_KEY_PAIR_GEN },
      [
        { type: pkcs11js.CKA_CLASS, value: pkcs11js.CKO_PUBLIC_KEY },
        { type: pkcs11js.CKA_KEY_TYPE, value: pkcs11js.CKK_EC },
        { type: pkcs11js.CKA_EC_PARAMS, value: OID_SECP256K1_DER },
        { type: pkcs11js.CKA_LABEL, value: libelle },
        { type: pkcs11js.CKA_ID, value: id },
        { type: pkcs11js.CKA_TOKEN, value: true },
        { type: pkcs11js.CKA_VERIFY, value: true },
      ],
      [
        { type: pkcs11js.CKA_CLASS, value: pkcs11js.CKO_PRIVATE_KEY },
        { type: pkcs11js.CKA_KEY_TYPE, value: pkcs11js.CKK_EC },
        { type: pkcs11js.CKA_LABEL, value: libelle },
        { type: pkcs11js.CKA_ID, value: id },
        { type: pkcs11js.CKA_TOKEN, value: true },
        { type: pkcs11js.CKA_PRIVATE, value: true },
        { type: pkcs11js.CKA_SENSITIVE, value: true },
        { type: pkcs11js.CKA_EXTRACTABLE, value: false },
        { type: pkcs11js.CKA_SIGN, value: true },
      ],
    );
    return this.adresse(libelle);
  }

  /** Adresse Ethereum de la clé, calculée depuis sa clé publique secp256k1. */
  adresse(libelle = LIBELLE_CLE): Address {
    const publique = this.trouver(pkcs11js.CKO_PUBLIC_KEY, libelle);
    if (!publique) throw new Error(`clé publique « ${libelle} » absente du coffre`);
    const [parametres, point] = this.pkcs11.C_GetAttributeValue(this.session, publique, [
      { type: pkcs11js.CKA_EC_PARAMS },
      { type: pkcs11js.CKA_EC_POINT },
    ]);
    if (!Buffer.isBuffer(parametres.value) || !parametres.value.equals(OID_SECP256K1_DER)) {
      throw new Error(`la clé « ${libelle} » n'est pas sur secp256k1`);
    }
    return adresseDuPoint(pointDepuisEcPoint(point.value as Buffer));
  }

  /**
   * Vrai si la clé privée est illisible et l'a toujours été : sensible, non extractible,
   * jamais extractible, toujours sensible, et `CKA_VALUE` refusé (`CKR_ATTRIBUTE_SENSITIVE`).
   */
  cleNonExportable(libelle = LIBELLE_CLE): boolean {
    const privee = this.trouver(pkcs11js.CKO_PRIVATE_KEY, libelle);
    if (!privee) throw new Error(`clé privée « ${libelle} » absente du coffre`);
    const a = this.pkcs11.C_GetAttributeValue(this.session, privee, [
      { type: pkcs11js.CKA_SENSITIVE },
      { type: pkcs11js.CKA_EXTRACTABLE },
      { type: pkcs11js.CKA_ALWAYS_SENSITIVE },
      { type: pkcs11js.CKA_NEVER_EXTRACTABLE },
    ]);
    const vrai = (v: unknown) => Buffer.isBuffer(v) && v[0] === 1;
    if (!vrai(a[0].value) || vrai(a[1].value) || !vrai(a[2].value) || !vrai(a[3].value)) return false;
    try {
      this.pkcs11.C_GetAttributeValue(this.session, privee, [{ type: pkcs11js.CKA_VALUE }]);
      return false;
    } catch (e) {
      return String((e as Error).message).includes("CKR_ATTRIBUTE_SENSITIVE");
    }
  }

  /** Signature ECDSA brute `r ‖ s` d'un condensat de 32 octets, calculée dans le coffre. */
  signerBrut(condensat: Uint8Array, libelle = LIBELLE_CLE): Buffer {
    if (condensat.length !== 32) throw new Error("condensat de 32 octets attendu");
    const privee = this.trouver(pkcs11js.CKO_PRIVATE_KEY, libelle);
    if (!privee) throw new Error(`clé privée « ${libelle} » absente du coffre`);
    this.pkcs11.C_SignInit(this.session, { mechanism: pkcs11js.CKM_ECDSA }, privee);
    return this.pkcs11.C_Sign(this.session, Buffer.from(condensat), Buffer.alloc(72));
  }

  /** Signataire Ethereum adossé à la clé `libelle`. */
  signataire(libelle = LIBELLE_CLE): Signataire {
    const adresse = this.adresse(libelle);
    return {
      adresse,
      description: `pkcs11:${libelle}`,
      signer: (condensat: Hex) => signatureEthereum(condensat, rsDepuisBrut(this.signerBrut(hexToBytes(condensat), libelle)), adresse),
    };
  }
}
