/**
 * Dépôt et lecture des attestations chiffrées sur IPFS (décisions 0006 et 0024).
 *
 * - **Lecture** : par une passerelle quelconque, en bloc brut, contrôlé contre son CID. La
 *   passerelle n'est pas une source de confiance.
 * - **Dépôt** :
 *   - `PasserelleEditeur` : par la passerelle de l'éditeur (services/passerelle), le chemin
 *     des applications. Le revendeur signe le dépôt avec sa clé ES256, celle qui est
 *     inscrite dans le registre et qui signe ses attestations (0024 § 2) ;
 *   - `NoeudIpfs` : directement par l'API RPC du nœud Kubo. Réservé à l'exploitation et aux
 *     essais sur le poste de l'éditeur : cette API n'est jamais exposée.
 *
 * Sans l'éditeur, un revendeur peut déposer chez n'importe quel service d'épinglage : le
 * CID ne dépend que des octets (art. 7 règle 3).
 */
import { cidBrut } from "./cid.ts";

/** Ce qu'il faut pour relire une attestation : n'importe quelle source, contrôlée contre le CID. */
export interface LecteurIpfs {
  lire(cid: string): Promise<Uint8Array>;
}

/** Lecture d'un bloc brut par une passerelle HTTP IPFS ; refuse tout contenu qui ne correspond pas au CID. */
async function lireParPasserelle(passerelle: string, cid: string): Promise<Uint8Array> {
  const reponse = await fetch(`${passerelle}/ipfs/${encodeURIComponent(cid)}?format=raw`, {
    headers: { Accept: "application/vnd.ipld.raw" },
  });
  if (!reponse.ok) throw new Error(`lecture IPFS impossible (${reponse.status})`);
  const octets = new Uint8Array(await reponse.arrayBuffer());
  if (cidBrut(octets) !== cid) throw new Error("contenu reçu différent du CID demandé");
  return octets;
}

export class NoeudIpfs implements LecteurIpfs {
  readonly api: string;
  readonly passerelle: string;

  constructor(api = process.env.URL_IPFS_API ?? "http://127.0.0.1:5001", passerelle = process.env.URL_IPFS_PASSERELLE ?? "http://127.0.0.1:8081") {
    this.api = api;
    this.passerelle = passerelle;
  }

  async sante(): Promise<boolean> {
    try {
      return (await fetch(`${this.api}/api/v0/version`, { method: "POST" })).ok;
    } catch {
      return false;
    }
  }

  /** Dépose et épingle un bloc ; exige que Kubo calcule le même CID que nous. */
  async deposer(octets: Uint8Array): Promise<string> {
    const attendu = cidBrut(octets);
    const formulaire = new FormData();
    formulaire.append("file", new Blob([Uint8Array.from(octets)]), "attestation.json");
    const reponse = await fetch(`${this.api}/api/v0/add?cid-version=1&raw-leaves=true&hash=sha2-256&pin=true`, {
      method: "POST",
      body: formulaire,
    });
    if (!reponse.ok) throw new Error(`dépôt IPFS refusé (${reponse.status})`);
    const { Hash } = (await reponse.json()) as { Hash: string };
    if (Hash !== attendu) throw new Error(`CID inattendu : ${Hash}, calculé ${attendu}`);
    return Hash;
  }

  /** Le bloc est-il épinglé par ce nœud ? */
  async epingle(cid: string): Promise<boolean> {
    const reponse = await fetch(`${this.api}/api/v0/pin/ls?arg=${encodeURIComponent(cid)}`, { method: "POST" });
    if (!reponse.ok) return false;
    const { Keys } = (await reponse.json()) as { Keys?: Record<string, unknown> };
    return !!Keys && cid in Keys;
  }

  /**
   * Lit un bloc **déjà présent sur le nœud**, sans le chercher sur le réseau (`offline`) :
   * la passerelle de l'éditeur ne sert que ce que l'éditeur épingle. `null` s'il est absent.
   */
  async lireLocal(cid: string, tailleMax = 262_144): Promise<Uint8Array | null> {
    const reponse = await fetch(`${this.api}/api/v0/block/get?arg=${encodeURIComponent(cid)}&offline=true`, { method: "POST" });
    if (!reponse.ok) return null;
    const octets = new Uint8Array(await reponse.arrayBuffer());
    if (octets.length > tailleMax || cidBrut(octets) !== cid) return null;
    return octets;
  }

  /** Lit un bloc brut par la passerelle HTTP du nœud et refuse tout contenu qui ne correspond pas au CID. */
  lire(cid: string): Promise<Uint8Array> {
    return lireParPasserelle(this.passerelle, cid);
  }
}

// ---------------------------------------------------------------------------
// Dépôt par la passerelle de l'éditeur (décision 0024)
// ---------------------------------------------------------------------------

/** En-têtes HTTP du dépôt signé. */
export const ENTETES_DEPOT = {
  revendeur: "x-phonetok-revendeur",
  horodatage: "x-phonetok-horodatage",
  signature: "x-phonetok-signature",
} as const;

/**
 * Message que le revendeur signe en ES256 pour déposer un bloc. Il lie le dépôt à la chaîne,
 * au registre, au revendeur, au contenu (CID) et à l'instant.
 *
 * La même clé signe les attestations (JWS). Aucune confusion n'est possible : l'entrée
 * signée d'un JWS ne contient que des caractères base64url et un point, alors que ce
 * message contient des deux-points et des retours à la ligne.
 */
export function messageDepot(p: { chaine: number; registre: string; revendeur: string; cid: string; horodatage: number }): Uint8Array {
  return new TextEncoder().encode(
    [
      "phonetok-depot-v1",
      `chaine:${p.chaine}`,
      `registre:${p.registre.toLowerCase()}`,
      `revendeur:${p.revendeur.toLowerCase()}`,
      `cid:${p.cid}`,
      `horodatage:${p.horodatage}`,
    ].join("\n"),
  );
}

export type ReponseDepot = { ok: true; cid: string } | { ok: false; code: number; erreur: string };

export class PasserelleEditeur implements LecteurIpfs {
  readonly url: string;

  constructor(url = process.env.URL_PASSERELLE ?? "http://127.0.0.1:8070") {
    this.url = url;
  }

  async sante(): Promise<Record<string, unknown> | null> {
    try {
      const r = await fetch(`${this.url}/sante`);
      return r.ok ? ((await r.json()) as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }

  /**
   * Dépose un bloc, signé par la clé ES256 du revendeur (clé privée WebCrypto, non
   * extractible). Rend le CID, contrôlé contre celui que nous calculons.
   */
  async deposer(
    octets: Uint8Array,
    revendeur: { chaine: number; registre: string; adresse: string; cle: CryptoKey },
    horodatage = Math.floor(Date.now() / 1000),
  ): Promise<ReponseDepot> {
    const cid = cidBrut(octets);
    const message = messageDepot({ chaine: revendeur.chaine, registre: revendeur.registre, revendeur: revendeur.adresse, cid, horodatage });
    const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, revendeur.cle, Uint8Array.from(message)));
    return this.envoyer(octets, {
      [ENTETES_DEPOT.revendeur]: revendeur.adresse,
      [ENTETES_DEPOT.horodatage]: String(horodatage),
      [ENTETES_DEPOT.signature]: Buffer.from(signature).toString("base64url"),
    });
  }

  /** Dépôt avec des en-têtes donnés tels quels (essais des refus). */
  async envoyer(octets: Uint8Array, entetes: Record<string, string>): Promise<ReponseDepot> {
    const r = await fetch(`${this.url}/v1/attestations`, {
      method: "POST",
      headers: { "content-type": "application/octet-stream", ...entetes },
      body: Uint8Array.from(octets),
    });
    const corps = (await r.json().catch(() => ({}))) as { cid?: string; erreur?: string };
    if (!r.ok) return { ok: false, code: r.status, erreur: String(corps.erreur ?? r.statusText) };
    if (corps.cid !== cidBrut(octets)) return { ok: false, code: 502, erreur: `CID inattendu : ${corps.cid}` };
    return { ok: true, cid: corps.cid };
  }

  /** Lecture d'un bloc épinglé par l'éditeur, contrôlée contre le CID. */
  lire(cid: string): Promise<Uint8Array> {
    return lireParPasserelle(this.url, cid);
  }
}
