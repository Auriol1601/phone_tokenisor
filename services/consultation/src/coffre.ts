/**
 * Coffre de la clé HMAC (le « pepper » de la décision 0001), par l'interface PKCS#11.
 *
 * Le service ne voit jamais le pepper : il ouvre une session sur le jeton PKCS#11, trouve
 * la clé par son libellé et demande au coffre `CKM_SHA256_HMAC` sur l'IMEI. La clé est
 * créée `CKA_SENSITIVE` et non `CKA_EXTRACTABLE` : sa valeur ne peut pas être lue, même
 * par le service authentifié.
 *
 * Phase 1 : SoftHSM2 (HSM logiciel). La même interface vaut pour un HSM matériel ou un HSM
 * cloud ; seule la bibliothèque PKCS#11 change (décision 0013).
 */
import pkcs11js from "pkcs11js";

export const LIBELLE_CLE = "pepper-imei-v1";

type Session = Buffer;
type Objet = Buffer;

export class Coffre {
  private readonly pkcs11: pkcs11js.PKCS11;
  private readonly session: Session;

  private constructor(pkcs11: pkcs11js.PKCS11, session: Session) {
    this.pkcs11 = pkcs11;
    this.session = session;
  }

  /** Ouvre une session authentifiée sur le jeton `libelleJeton`. */
  static ouvrir(bibliotheque: string, libelleJeton: string, pin: string): Coffre {
    const pkcs11 = new pkcs11js.PKCS11();
    pkcs11.load(bibliotheque);
    pkcs11.C_Initialize();
    const slot = pkcs11
      .C_GetSlotList(true)
      .find((s) => pkcs11.C_GetTokenInfo(s).label.trim() === libelleJeton);
    if (!slot) throw new Error(`jeton PKCS#11 « ${libelleJeton} » introuvable`);
    const session = pkcs11.C_OpenSession(slot, pkcs11js.CKF_SERIAL_SESSION | pkcs11js.CKF_RW_SESSION);
    pkcs11.C_Login(session, pkcs11js.CKU_USER, pin);
    return new Coffre(pkcs11, session);
  }

  fermer(): void {
    this.pkcs11.C_Logout(this.session);
    this.pkcs11.C_CloseSession(this.session);
    this.pkcs11.C_Finalize();
  }

  /** Clé du pepper, ou `null` si elle n'existe pas encore. */
  trouverCle(libelle = LIBELLE_CLE): Objet | null {
    this.pkcs11.C_FindObjectsInit(this.session, [
      { type: pkcs11js.CKA_CLASS, value: pkcs11js.CKO_SECRET_KEY },
      { type: pkcs11js.CKA_LABEL, value: libelle },
    ]);
    const trouves = this.pkcs11.C_FindObjects(this.session, 2);
    this.pkcs11.C_FindObjectsFinal(this.session);
    if (trouves.length > 1) throw new Error(`plusieurs clés « ${libelle} »`);
    return trouves[0] ?? null;
  }

  /** HMAC-SHA-256 calculé dans le coffre. */
  hmac(message: Buffer, libelle = LIBELLE_CLE): Buffer {
    const cle = this.trouverCle(libelle);
    if (!cle) throw new Error(`clé « ${libelle} » absente du coffre`);
    this.pkcs11.C_SignInit(this.session, { mechanism: pkcs11js.CKM_SHA256_HMAC }, cle);
    return this.pkcs11.C_Sign(this.session, message, Buffer.alloc(32));
  }

  /**
   * Vrai si la valeur de la clé est illisible : le coffre refuse `CKA_VALUE`
   * (`CKR_ATTRIBUTE_SENSITIVE`) et les attributs l'interdisent.
   */
  cleNonExportable(libelle = LIBELLE_CLE): boolean {
    const cle = this.trouverCle(libelle);
    if (!cle) throw new Error(`clé « ${libelle} » absente du coffre`);
    const attributs = this.pkcs11.C_GetAttributeValue(this.session, cle, [
      { type: pkcs11js.CKA_SENSITIVE },
      { type: pkcs11js.CKA_EXTRACTABLE },
    ]);
    const vrai = (v: unknown) => Buffer.isBuffer(v) && v[0] === 1;
    if (!vrai(attributs[0].value) || vrai(attributs[1].value)) return false;
    try {
      this.pkcs11.C_GetAttributeValue(this.session, cle, [{ type: pkcs11js.CKA_VALUE }]);
      return false;
    } catch (e) {
      return String((e as Error).message).includes("CKR_ATTRIBUTE_SENSITIVE");
    }
  }

  /**
   * Importe une valeur de pepper connue (tests : pepper public de ImeiFictif.sol). Après
   * import, la valeur n'est plus lisible dans le coffre.
   */
  importerCle(valeur: Buffer, libelle = LIBELLE_CLE): void {
    if (this.trouverCle(libelle)) throw new Error(`clé « ${libelle} » déjà présente`);
    this.pkcs11.C_CreateObject(this.session, [...modeleCle(libelle), { type: pkcs11js.CKA_VALUE, value: valeur }]);
  }

  /** Génère le pepper dans le coffre (production) : sa valeur n'en sort jamais. */
  genererCle(libelle = LIBELLE_CLE): void {
    if (this.trouverCle(libelle)) throw new Error(`clé « ${libelle} » déjà présente`);
    this.pkcs11.C_GenerateKey(this.session, { mechanism: pkcs11js.CKM_GENERIC_SECRET_KEY_GEN }, [
      ...modeleCle(libelle),
      { type: pkcs11js.CKA_VALUE_LEN, value: 32 },
    ]);
  }
}

function modeleCle(libelle: string): pkcs11js.Template {
  return [
    { type: pkcs11js.CKA_CLASS, value: pkcs11js.CKO_SECRET_KEY },
    { type: pkcs11js.CKA_KEY_TYPE, value: pkcs11js.CKK_GENERIC_SECRET },
    { type: pkcs11js.CKA_LABEL, value: libelle },
    { type: pkcs11js.CKA_TOKEN, value: true },
    { type: pkcs11js.CKA_PRIVATE, value: true },
    { type: pkcs11js.CKA_SENSITIVE, value: true },
    { type: pkcs11js.CKA_EXTRACTABLE, value: false },
    { type: pkcs11js.CKA_SIGN, value: true },
    { type: pkcs11js.CKA_VERIFY, value: false },
  ];
}
