/**
 * Safe de l'éditeur en multisignature (décision 0005) : elle gère les revendeurs du registre
 * (autorisation et révocation directes) et possède le paymaster ; elle propose les mises à
 * jour au timelock.
 *
 * Sur le testnet, ses signataires sont des keystores de Foundry hors dépôt
 * (`COMPTES_SIGNATAIRES`, défaut `phonetok-signataire-1,phonetok-signataire-2`, mots de passe
 * dans `~/.foundry/<nom>.mdp`) ; en production, des portefeuilles matériels. Chaque signataire
 * signe le condensat de la transaction Safe ; l'adresse de l'éditeur, sans aucun rôle, relaie
 * et paie le gaz.
 */
import { concat, type Address, type Hex, type PublicClient } from "viem";
import { Administrateur } from "./administrateur.ts";
import { ABI_SAFE, condensatTransaction, donneesTransactionRelayee } from "./recuperation.ts";

export class MultisigEditeur {
  readonly adresse: Address;
  readonly seuil: bigint;
  private readonly client: PublicClient;
  private readonly relais: Administrateur;
  private readonly signataires: Administrateur[];

  private constructor(client: PublicClient, adresse: Address, seuil: bigint, relais: Administrateur, signataires: Administrateur[]) {
    this.client = client;
    this.adresse = adresse;
    this.seuil = seuil;
    this.relais = relais;
    this.signataires = signataires;
  }

  static async ouvrir(client: PublicClient, rpc: string, adresse: Address, relais: Administrateur): Promise<MultisigEditeur> {
    const noms = (process.env.COMPTES_SIGNATAIRES ?? "phonetok-signataire-1,phonetok-signataire-2").split(",");
    const signataires = await Promise.all(noms.map((nom) => Administrateur.ouvrir(rpc, nom.trim())));
    const seuil = await client.readContract({ address: adresse, abi: ABI_SAFE, functionName: "getThreshold" });
    const proprietaires = (await client.readContract({ address: adresse, abi: ABI_SAFE, functionName: "getOwners" })).map((p) =>
      p.toLowerCase(),
    );
    for (const s of signataires) {
      if (!proprietaires.includes(s.adresse.toLowerCase())) throw new Error(`${s.adresse} n'est pas signataire de la Safe ${adresse}`);
    }
    if (BigInt(signataires.length) < seuil) throw new Error(`seuil de la Safe : ${seuil} signatures, ${signataires.length} signataires fournis`);
    return new MultisigEditeur(client, adresse, seuil, relais, signataires.slice(0, Number(seuil)));
  }

  /** Signatures ECDSA des signataires retenus, triées par adresse croissante (exigé par Safe). */
  async signer(condensat: Hex, signataires = this.signataires): Promise<Hex> {
    const tries = [...signataires].sort((a, b) => (BigInt(a.adresse) < BigInt(b.adresse) ? -1 : 1));
    const signatures: Hex[] = [];
    for (const s of tries) signatures.push(await s.signerCondensat(condensat));
    return concat(signatures);
  }

  /** Appel `execTransaction` signé par le seuil de signataires, sans l'envoyer. */
  async preparer(cible: Address, donnees: Hex, signataires = this.signataires): Promise<Hex> {
    const condensat = await condensatTransaction(this.client, this.adresse, cible, donnees);
    return donneesTransactionRelayee(cible, donnees, await this.signer(condensat, signataires));
  }

  /** Fait exécuter un appel par la Safe ; l'éditeur relaie. Renvoie le hachage de la transaction. */
  async executer(cible: Address, donnees: Hex): Promise<{ hash: Hex; donnees: Hex }> {
    const donneesSafe = await this.preparer(cible, donnees);
    return { hash: await this.relais.envoyer(this.adresse, donneesSafe), donnees: donneesSafe };
  }

  /** Premier signataire seul : utile pour montrer qu'une signature ne suffit pas. */
  get unSignataire(): Administrateur[] {
    return this.signataires.slice(0, 1);
  }
}
