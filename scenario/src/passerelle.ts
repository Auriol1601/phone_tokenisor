/**
 * Client de la passerelle de l'éditeur (décision 0024), pour le scénario :
 *   - bundler : API JSON-RPC standard des bundlers ERC-4337 (v0.7). Le même client
 *     parlerait à n'importe quel autre bundler (0007) ;
 *   - relais des transactions de récupération ;
 *   - le dépôt et la lecture des attestations sont dans attestation/src/ipfs.ts
 *     (`PasserelleEditeur`).
 */
import type { Address, Hex } from "viem";
import { versRpc } from "../../services/passerelle/src/operations.ts";
import type { OperationUtilisateur } from "./safe-passkey.ts";

export type ReponseRelais =
  | { ok: true; transaction: Hex; succes: boolean; gaz: string; cout: string }
  | { ok: false; code: number; erreur: string };

export type RecuOperation = {
  success: boolean;
  actualGasCost: Hex;
  paymaster: Address;
  receipt: { transactionHash: Hex; gasUsed: Hex; effectiveGasPrice: Hex; status: Hex };
};

export class ClientPasserelle {
  readonly url: string;
  private id = 0;

  constructor(url: string) {
    this.url = url;
  }

  async sante(): Promise<{ ok: boolean; relais: Address; soldeRelais: string; paymaster: Address; registre: Address; pointEntree: Address } | null> {
    try {
      const r = await fetch(`${this.url}/sante`);
      return r.ok ? ((await r.json()) as never) : null;
    } catch {
      return null;
    }
  }

  /** Appel JSON-RPC au bundler ; rend le résultat ou l'erreur. */
  async rpc<T>(methode: string, params: unknown[]): Promise<{ ok: true; resultat: T } | { ok: false; code: number; message: string }> {
    const r = await fetch(`${this.url}/rpc`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++this.id, method: methode, params }, (_, v) => (typeof v === "bigint" ? `0x${v.toString(16)}` : v)),
    });
    const corps = (await r.json()) as { result?: T; error?: { code: number; message: string } };
    if (corps.error) return { ok: false, code: corps.error.code, message: corps.error.message };
    return { ok: true, resultat: corps.result as T };
  }

  envoyerOperation(op: OperationUtilisateur, pointEntree: Address) {
    return this.rpc<Hex>("eth_sendUserOperation", [versRpc(op), pointEntree]);
  }

  /** Attend le reçu de l'opération (relu toutes les secondes, 90 s au plus). */
  async attendreRecu(userOpHash: Hex): Promise<RecuOperation> {
    for (let i = 0; i < 90; i++) {
      const r = await this.rpc<RecuOperation | null>("eth_getUserOperationReceipt", [userOpHash]);
      if (r.ok && r.resultat) return r.resultat;
      await new Promise((f) => setTimeout(f, 1000));
    }
    throw new Error(`opération ${userOpHash} : pas de reçu après 90 s`);
  }

  async relayer(vers: Address, donnees: Hex): Promise<ReponseRelais> {
    const r = await fetch(`${this.url}/v1/relais`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ vers, donnees }),
    });
    const corps = (await r.json()) as Record<string, unknown>;
    if (!r.ok) return { ok: false, code: r.status, erreur: String(corps.erreur) };
    return { ok: true, ...(corps as { transaction: Hex; succes: boolean; gaz: string; cout: string }) };
  }
}
