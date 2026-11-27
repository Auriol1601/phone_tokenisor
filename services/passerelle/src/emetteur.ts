/**
 * Émetteur de l'adresse de relais (décision 0024 § 5).
 *
 * - **Clé dans un coffre**, comme la clé de sponsoring (0021) : SoftHSM2 en phase 1 (jeton
 *   distinct `phonetok-relais`), AWS KMS en production. Le coffre signe le condensat de la
 *   transaction ; la clé n'en sort jamais.
 * - **Une transaction à la fois** : la simulation, le choix du nonce et la diffusion se font
 *   dans une file sérialisée. Deux demandes simultanées ne prennent jamais le même nonce,
 *   et une simulation voit l'état laissé par la transaction précédente de la file.
 * - **Nonce** : le plus grand du nonce « pending » du nœud et du nonce local. Un nœud public
 *   derrière un répartiteur peut avoir un temps de retard ; le nonce local le couvre. Une
 *   erreur de nonce remet le nonce local à zéro et la diffusion est retentée une fois.
 * - **Prix** : EIP-1559, sans pourboire (Arbitrum ne l'utilise pas).
 */
import { type Address, type Hex, keccak256, parseSignature, serializeTransaction, type TransactionSerializableEIP1559 } from "viem";
import type { Signataire } from "../../sponsoring/src/signature.ts";
import type { Chaine } from "./chaine.ts";

export type { Signataire };

export class Emetteur {
  private readonly chaine: Chaine;
  private readonly signataire: Signataire;
  private file: Promise<unknown> = Promise.resolve();
  private prochain: number | undefined;

  constructor(chaine: Chaine, signataire: Signataire) {
    this.chaine = chaine;
    this.signataire = signataire;
  }

  get adresse(): Address {
    return this.signataire.adresse;
  }

  /** Exécute `tache` seule dans la file : rien d'autre ne simule ni n'envoie pendant ce temps. */
  enSerie<T>(tache: () => Promise<T>): Promise<T> {
    const resultat = this.file.then(tache, tache);
    this.file = resultat.catch(() => undefined);
    return resultat;
  }

  /** Signe par le coffre et diffuse ; à appeler dans `enSerie`. Rend le condensat de la transaction. */
  async envoyer(p: { vers: Address; donnees: Hex; gaz: bigint; prixMax: bigint }): Promise<Hex> {
    for (let essai = 1; ; essai++) {
      const surNoeud = await this.chaine.nonce(this.adresse);
      const nonce = Math.max(surNoeud, this.prochain ?? 0);
      const transaction: TransactionSerializableEIP1559 = {
        type: "eip1559",
        chainId: this.chaine.chainId,
        nonce,
        to: p.vers,
        data: p.donnees,
        value: 0n,
        gas: p.gaz,
        maxFeePerGas: p.prixMax,
        maxPriorityFeePerGas: 0n,
      };
      const signee = await this.signer(transaction);
      try {
        const hash = await this.chaine.diffuser(signee);
        this.prochain = nonce + 1;
        return hash;
      } catch (e) {
        const message = String((e as Error).message);
        if (/already known/i.test(message)) {
          this.prochain = nonce + 1;
          return keccak256(signee);
        }
        this.prochain = undefined;
        if (essai < 2 && /nonce/i.test(message)) continue;
        throw e;
      }
    }
  }

  private async signer(transaction: TransactionSerializableEIP1559): Promise<Hex> {
    const condensat = keccak256(serializeTransaction(transaction));
    const { r, s, yParity } = parseSignature(await this.signataire.signer(condensat));
    return serializeTransaction(transaction, { r, s, yParity: yParity! });
  }
}
