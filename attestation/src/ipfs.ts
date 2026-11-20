/**
 * Dépôt et lecture des attestations chiffrées sur IPFS (décision 0006), phase 1 : nœud Kubo
 * de l'éditeur (services/ipfs). Le dépôt passe par l'API RPC de Kubo ; la lecture par une
 * passerelle quelconque, en bloc brut, contrôlé contre son CID : la passerelle n'est pas
 * une source de confiance.
 */
import { cidBrut } from "./cid.ts";

export class NoeudIpfs {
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

  /** Lit un bloc brut par la passerelle et refuse tout contenu qui ne correspond pas au CID. */
  async lire(cid: string): Promise<Uint8Array> {
    const reponse = await fetch(`${this.passerelle}/ipfs/${encodeURIComponent(cid)}?format=raw`, {
      headers: { Accept: "application/vnd.ipld.raw" },
    });
    if (!reponse.ok) throw new Error(`lecture IPFS impossible (${reponse.status})`);
    const octets = new Uint8Array(await reponse.arrayBuffer());
    if (cidBrut(octets) !== cid) throw new Error("contenu reçu différent du CID demandé");
    return octets;
  }
}
