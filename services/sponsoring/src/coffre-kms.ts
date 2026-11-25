/**
 * Coffre de la clé de sponsoring dans un KMS cloud : AWS KMS, clé `ECC_SECG_P256K1`
 * (décision 0021, coffre de production).
 *
 * Aucun KMS cloud ne propose secp256k1 par PKCS#11 : la bibliothèque PKCS#11 de Google
 * Cloud KMS se limite à P-256 et P-384, et AWS KMS n'en fournit pas. Le service appelle
 * donc l'API native, ici celle d'AWS KMS :
 *   - `DescribeKey` : clé de signature secp256k1, **générée dans KMS** (`Origin` = `AWS_KMS`,
 *     jamais une clé importée), activée ;
 *   - `GetPublicKey` : clé publique (SubjectPublicKeyInfo DER), d'où l'adresse ;
 *   - `Sign` avec `MessageType` = `DIGEST` : le condensat EIP-712 est signé tel quel, sans
 *     second hachage ; la signature DER est mise au format Ethereum par `signature.ts`
 *     (`s` bas, `v`), car KMS ne normalise pas `s`.
 *
 * Requêtes signées en AWS Signature Version 4 par `node:crypto` : aucun SDK, aucune
 * dépendance de plus. Identifiants : `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`,
 * `AWS_SESSION_TOKEN` (facultatif). Le droit IAM accordé au service se limite à
 * `kms:Sign`, `kms:GetPublicKey` et `kms:DescribeKey` sur cette seule clé.
 *
 * Changer de KMS (Azure Key Vault `P-256K`, Google Cloud KMS `EC_SIGN_SECP256K1_SHA256`)
 * ne demande qu'un autre fichier de ce type : l'interface `Signataire` ne change pas.
 */
import { createHash, createHmac } from "node:crypto";
import { type Address, type Hex, hexToBytes } from "viem";
import { adresseDuPoint, pointDepuisSpki, rsDepuisDer, type Signataire, signatureEthereum } from "./signature.ts";

export interface IdentifiantsAws {
  cleAcces: string;
  secret: string;
  jetonSession?: string;
}

export interface OptionsKms {
  region: string;
  /** Identifiant, ARN ou alias de la clé. */
  cle: string;
  identifiants: IdentifiantsAws;
  /** Point d'accès ; par défaut `https://kms.<region>.amazonaws.com`. Un émulateur en local pour les essais. */
  url?: string;
}

const sha256 = (d: string | Buffer) => createHash("sha256").update(d).digest();
const hmac = (k: Buffer | string, d: string) => createHmac("sha256", k).update(d).digest();

/** En-têtes d'une requête AWS JSON 1.1 signée en SigV4 (service `kms`). */
export function entetesSigV4(
  o: { region: string; url: string; identifiants: IdentifiantsAws },
  action: string,
  corps: string,
  date: Date,
): Record<string, string> {
  const hote = new URL(o.url).host;
  const amzDate = date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const jour = amzDate.slice(0, 8);
  const entetes: Record<string, string> = {
    "content-type": "application/x-amz-json-1.1",
    host: hote,
    "x-amz-date": amzDate,
    "x-amz-target": `TrentService.${action}`,
    ...(o.identifiants.jetonSession ? { "x-amz-security-token": o.identifiants.jetonSession } : {}),
  };
  const noms = Object.keys(entetes).sort();
  const canonique = ["POST", "/", "", ...noms.map((n) => `${n}:${entetes[n]}`), "", noms.join(";"), sha256(corps).toString("hex")].join("\n");
  const portee = `${jour}/${o.region}/kms/aws4_request`;
  const aSigner = ["AWS4-HMAC-SHA256", amzDate, portee, sha256(canonique).toString("hex")].join("\n");
  const cle = hmac(hmac(hmac(hmac(`AWS4${o.identifiants.secret}`, jour), o.region), "kms"), "aws4_request");
  entetes.authorization =
    `AWS4-HMAC-SHA256 Credential=${o.identifiants.cleAcces}/${portee}, SignedHeaders=${noms.join(";")}, ` +
    `Signature=${hmac(cle, aSigner).toString("hex")}`;
  return entetes;
}

export class CoffreKms {
  private readonly o: Required<Omit<OptionsKms, "identifiants">> & { identifiants: IdentifiantsAws };

  constructor(o: OptionsKms) {
    this.o = { ...o, url: o.url ?? `https://kms.${o.region}.amazonaws.com` };
  }

  private async appeler<T>(action: string, charge: object): Promise<T> {
    const corps = JSON.stringify(charge);
    const reponse = await fetch(this.o.url, { method: "POST", headers: entetesSigV4(this.o, action, corps, new Date()), body: corps });
    const texte = await reponse.text();
    if (!reponse.ok) throw new Error(`KMS ${action} : ${reponse.status} ${texte.slice(0, 200)}`);
    return JSON.parse(texte) as T;
  }

  /** Refuse une clé qui n'est pas une clé de signature secp256k1 générée dans KMS et active. */
  async verifierCle(): Promise<void> {
    const { KeyMetadata: m } = await this.appeler<{ KeyMetadata: Record<string, unknown> }>("DescribeKey", { KeyId: this.o.cle });
    const ecarts = [
      m.KeySpec !== "ECC_SECG_P256K1" && `KeySpec ${String(m.KeySpec)}`,
      m.KeyUsage !== "SIGN_VERIFY" && `KeyUsage ${String(m.KeyUsage)}`,
      m.Origin !== "AWS_KMS" && `Origin ${String(m.Origin)} (clé importée ou externe)`,
      m.Enabled !== true && "clé désactivée",
    ].filter(Boolean);
    if (ecarts.length) throw new Error(`clé KMS refusée : ${ecarts.join(", ")}`);
  }

  async adresse(): Promise<Address> {
    const { PublicKey } = await this.appeler<{ PublicKey: string }>("GetPublicKey", { KeyId: this.o.cle });
    return adresseDuPoint(pointDepuisSpki(Buffer.from(PublicKey, "base64")));
  }

  /** Signature DER d'un condensat de 32 octets. */
  async signerDer(condensat: Uint8Array): Promise<Buffer> {
    if (condensat.length !== 32) throw new Error("condensat de 32 octets attendu");
    const { Signature } = await this.appeler<{ Signature: string }>("Sign", {
      KeyId: this.o.cle,
      Message: Buffer.from(condensat).toString("base64"),
      MessageType: "DIGEST",
      SigningAlgorithm: "ECDSA_SHA_256",
    });
    return Buffer.from(Signature, "base64");
  }

  async signataire(): Promise<Signataire> {
    await this.verifierCle();
    const adresse = await this.adresse();
    return {
      adresse,
      description: `aws-kms:${this.o.cle}`,
      signer: async (condensat: Hex) => signatureEthereum(condensat, rsDepuisDer(await this.signerDer(hexToBytes(condensat))), adresse),
    };
  }
}
