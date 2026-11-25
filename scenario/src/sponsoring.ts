/**
 * Client du service de sponsoring (décision 0021) : la clé de sponsoring est dans un coffre,
 * le scénario ne la voit jamais. Il envoie l'opération avec l'en-tête du paymaster et reçoit
 * le `paymasterAndData` signé, ou un refus motivé.
 */
import { type Address, type Hex, toHex } from "viem";
import type { OperationUtilisateur } from "./safe-passkey.ts";

export type ReponseSponsoring =
  | { ok: true; paymasterAndData: Hex; validUntil: number; signataire: Address }
  | { ok: false; code: number; erreur: string };

export class ServiceSponsoring {
  readonly url: string;

  constructor(url: string) {
    this.url = url;
  }

  async sante(): Promise<{ ok: boolean; paymaster: Address; signataire: Address; chainId: number } | null> {
    try {
      const r = await fetch(`${this.url}/sante`);
      return r.ok ? ((await r.json()) as { ok: boolean; paymaster: Address; signataire: Address; chainId: number }) : null;
    } catch {
      return null;
    }
  }

  async sponsoriser(op: OperationUtilisateur): Promise<ReponseSponsoring> {
    const operation = { ...op, nonce: toHex(op.nonce), preVerificationGas: toHex(op.preVerificationGas) };
    const r = await fetch(`${this.url}/v1/sponsoriser`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ operation }),
    });
    const corps = (await r.json()) as Record<string, unknown>;
    if (!r.ok) return { ok: false, code: r.status, erreur: String(corps.erreur) };
    return { ok: true, ...(corps as { paymasterAndData: Hex; validUntil: number; signataire: Address }) };
  }
}
