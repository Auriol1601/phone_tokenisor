/**
 * Bundler de l'éditeur (décisions 0023 § 4 et 0024 § 3) : API JSON-RPC standard des
 * bundlers ERC-4337, point d'entrée v0.7, **une opération par lot**.
 *
 *   eth_chainId · eth_supportedEntryPoints
 *   eth_sendUserOperation(op, pointEntree) → userOpHash
 *   eth_getUserOperationReceipt(userOpHash) → reçu, ou null tant qu'elle n'est pas incluse
 *
 * Chemin d'une opération :
 *   1. forme, point d'entrée, règles (operations.ts) ;
 *   2. `preVerificationGas` suffisant pour les données exactes du lot (gaz.ts) ;
 *   3. dans la file de l'émetteur : **simulation de `handleOps`** depuis l'adresse de relais
 *      (`eth_call`), qui exécute la validation du compte et du paymaster comme le fera la
 *      transaction ; puis estimation du gaz et diffusion ;
 *   4. suivi du reçu : la dépense de l'adresse de relais est comparée au remboursement du
 *      point d'entrée, et consignée.
 *
 * Le bundler ne décide pas du sponsoring : la signature du paymaster vient du service de
 * sponsoring (0021), et le paymaster la vérifie sur la chaîne.
 */
import { type Address, decodeEventLog, type Hex, isAddressEqual, type Log, toHex, type TransactionReceipt } from "viem";
import { hashOperation } from "../../sponsoring/src/regles.ts";
import type { Chaine } from "./chaine.ts";
import type { Compteurs } from "./compteurs.ts";
import type { Emetteur } from "./emetteur.ts";
import { donneesLot, preVerificationRequise } from "./gaz.ts";
import { ABI_EVENEMENTS_POINT_ENTREE, analyserOperation, ERREURS, lireOperationRpc, motifEchec, type ModePaiement, type Plafonds } from "./operations.ts";

const JOUR = 86_400;

export interface EntreeJournalOperation {
  horodatage: string;
  type: "operation";
  decision: "soumise" | "refusee" | "incluse" | "echouee";
  motif?: string;
  compte?: Address;
  mode?: ModePaiement;
  userOpHash?: Hex;
  transaction?: Hex;
  /** Gaz payé par l'adresse de relais, et remboursement reçu du point d'entrée, en wei. */
  depenseRelais?: string;
  remboursement?: string;
  succes?: boolean;
}

export interface ContexteBundler {
  chaine: Chaine;
  emetteur: Emetteur;
  pointEntree: Address;
  paymaster: Address;
  plafonds: Plafonds;
  compteurs: Compteurs;
  quotaParCompteParJour: number;
  journal(entree: EntreeJournalOperation): void;
  maintenant(): number;
}

export type ReponseRpc = { ok: true; resultat: unknown } | { ok: false; code: number; message: string; http?: number };

interface Suivie {
  transaction: Hex;
  compte: Address;
}

export class Bundler {
  private readonly ctx: ContexteBundler;
  /** Opérations soumises par cette instance : `userOpHash` → transaction. */
  private readonly soumises = new Map<Hex, Suivie>();

  constructor(ctx: ContexteBundler) {
    this.ctx = ctx;
  }

  async traiter(methode: string, params: unknown): Promise<ReponseRpc> {
    const p = Array.isArray(params) ? params : [];
    switch (methode) {
      case "eth_chainId":
        return { ok: true, resultat: toHex(this.ctx.chaine.chainId) };
      case "eth_supportedEntryPoints":
        return { ok: true, resultat: [this.ctx.pointEntree] };
      case "eth_sendUserOperation":
        return this.envoyer(p[0], p[1]);
      case "eth_getUserOperationReceipt":
        return this.recu(p[0]);
      default:
        return { ok: false, code: ERREURS.methode, message: `méthode non prise en charge : ${methode}` };
    }
  }

  private horodatage(): string {
    return new Date(this.ctx.maintenant() * 1000).toISOString();
  }

  private async envoyer(brut: unknown, pointEntree: unknown): Promise<ReponseRpc> {
    const { ctx } = this;
    const non = (code: number, message: string, compte?: Address, http?: number): ReponseRpc => {
      ctx.journal({ horodatage: this.horodatage(), type: "operation", decision: "refusee", motif: message, ...(compte ? { compte } : {}) });
      return { ok: false, code, message, ...(http ? { http } : {}) };
    };
    if (typeof pointEntree !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(pointEntree) || !isAddressEqual(pointEntree as Address, ctx.pointEntree)) {
      return non(ERREURS.parametres, `point d'entrée non pris en charge : seul ${ctx.pointEntree} (v0.7)`);
    }
    const op = lireOperationRpc(brut);
    if (!op) return non(ERREURS.parametres, "opération mal formée (format JSON-RPC v0.7 attendu)");
    const userOpHash = hashOperation(op, op.paymasterAndData, ctx.pointEntree, ctx.chaine.chainId);
    if (this.soumises.has(userOpHash)) return { ok: true, resultat: userOpHash };

    const prixDeBase = await ctx.chaine.prixDeBase();
    const analyse = analyserOperation(op, { paymaster: ctx.paymaster, prixDeBase, plafonds: ctx.plafonds });
    if (!analyse.ok) return non(analyse.code, analyse.message, op.sender);
    const cleQuota = `operation:${op.sender}`;
    if (ctx.compteurs.nombre(cleQuota, JOUR, ctx.maintenant()) >= ctx.quotaParCompteParJour) {
      return non(ERREURS.limite, `quota de ${ctx.quotaParCompteParJour} opérations par 24 h atteint pour ce compte`, op.sender, 429);
    }

    const lot = donneesLot(op, ctx.emetteur.adresse);
    const requise = preVerificationRequise(lot, await ctx.chaine.gazL1(ctx.pointEntree, lot));
    if (op.preVerificationGas < requise) {
      return non(ERREURS.parametres, `preVerificationGas insuffisant : au moins ${requise} (${toHex(requise)}) pour ce lot`, op.sender);
    }

    const issue = await ctx.emetteur.enSerie(async (): Promise<ReponseRpc | Hex> => {
      const simulation = await ctx.chaine.simuler(ctx.emetteur.adresse, ctx.pointEntree, lot);
      if (!simulation.ok) {
        const m = motifEchec(simulation.donnees, simulation.message);
        return non(m.code, m.message, op.sender);
      }
      const estime = await ctx.chaine.estimerGaz(ctx.emetteur.adresse, ctx.pointEntree, lot);
      const gaz = (estime * 125n) / 100n;
      return ctx.emetteur.envoyer({ vers: ctx.pointEntree, donnees: lot, gaz, prixMax: analyse.prixMax });
    });
    if (typeof issue !== "string") return issue;
    const transaction = issue;
    this.soumises.set(userOpHash, { transaction, compte: op.sender });
    ctx.compteurs.ajouter(cleQuota, 1n, ctx.maintenant());
    ctx.journal({ horodatage: this.horodatage(), type: "operation", decision: "soumise", compte: op.sender, mode: analyse.mode, userOpHash, transaction });
    void this.suivre(userOpHash, transaction, op.sender, analyse.mode);
    return { ok: true, resultat: userOpHash };
  }

  /** Attend l'inclusion, puis consigne la dépense du relais et son remboursement. */
  private async suivre(userOpHash: Hex, transaction: Hex, compte: Address, mode: ModePaiement): Promise<void> {
    const { ctx } = this;
    for (let i = 0; i < 120; i++) {
      const recu = await ctx.chaine.recu(transaction).catch(() => null);
      if (recu) {
        const evenement = this.evenement(recu.logs, userOpHash);
        const depense = recu.gasUsed * recu.effectiveGasPrice;
        const remboursement = evenement?.actualGasCost ?? 0n;
        const echec = recu.status !== "success";
        ctx.journal({
          horodatage: this.horodatage(),
          type: "operation",
          decision: echec ? "echouee" : "incluse",
          compte,
          mode,
          userOpHash,
          transaction,
          depenseRelais: depense.toString(),
          remboursement: remboursement.toString(),
          ...(evenement ? { succes: evenement.success } : {}),
          ...(echec ? { motif: "handleOps a échoué après la simulation : le relais paie sans remboursement" } : {}),
        });
        if (echec) console.error(`ALERTE : handleOps échoué (${transaction}), dépense du relais ${depense} wei`);
        return;
      }
      // Minuterie détachée : le suivi ne retient pas le processus (arrêt, tests).
      await new Promise((r) => setTimeout(r, 1000).unref());
    }
    console.error(`ALERTE : opération ${userOpHash} toujours pas incluse (${transaction})`);
  }

  private evenement(logs: Log[], userOpHash: Hex) {
    for (const l of logs) {
      if (!isAddressEqual(l.address, this.ctx.pointEntree)) continue;
      try {
        const e = decodeEventLog({ abi: ABI_EVENEMENTS_POINT_ENTREE, data: l.data, topics: l.topics });
        if (e.eventName === "UserOperationEvent" && e.args.userOpHash === userOpHash) return e.args;
      } catch {
        // autre événement
      }
    }
    return undefined;
  }

  private async recu(brut: unknown): Promise<ReponseRpc> {
    if (typeof brut !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(brut)) return { ok: false, code: ERREURS.parametres, message: "userOpHash attendu (32 octets)" };
    const userOpHash = brut.toLowerCase() as Hex;
    let recu: TransactionReceipt | null = null;
    const suivie = this.soumises.get(userOpHash);
    if (suivie) recu = await this.ctx.chaine.recu(suivie.transaction);
    else {
      const [journal] = await this.ctx.chaine.journauxOperation(this.ctx.pointEntree, userOpHash);
      if (journal?.transactionHash) recu = await this.ctx.chaine.recu(journal.transactionHash);
    }
    if (!recu) return { ok: true, resultat: null };
    const e = this.evenement(recu.logs, userOpHash);
    if (!e) return { ok: true, resultat: null };
    let raison: Hex | undefined;
    for (const l of recu.logs) {
      try {
        const r = decodeEventLog({ abi: ABI_EVENEMENTS_POINT_ENTREE, data: l.data, topics: l.topics });
        if (r.eventName === "UserOperationRevertReason" && r.args.userOpHash === userOpHash) raison = r.args.revertReason;
      } catch {
        // autre événement
      }
    }
    const q = (v: bigint) => toHex(v);
    // Champs standard seulement, en hexadécimal (les journaux de viem portent aussi des bigint).
    const logs = recu.logs.map((l) => ({
      address: l.address,
      topics: l.topics,
      data: l.data,
      blockHash: l.blockHash,
      blockNumber: q(l.blockNumber ?? 0n),
      transactionHash: l.transactionHash,
      transactionIndex: toHex(l.transactionIndex ?? 0),
      logIndex: toHex(l.logIndex ?? 0),
      removed: l.removed ?? false,
    }));
    return {
      ok: true,
      resultat: {
        userOpHash,
        entryPoint: this.ctx.pointEntree,
        sender: e.sender,
        nonce: q(e.nonce),
        paymaster: e.paymaster,
        actualGasCost: q(e.actualGasCost),
        actualGasUsed: q(e.actualGasUsed),
        success: e.success,
        ...(raison ? { reason: raison } : {}),
        logs,
        receipt: {
          transactionHash: recu.transactionHash,
          transactionIndex: toHex(recu.transactionIndex),
          blockHash: recu.blockHash,
          blockNumber: q(recu.blockNumber),
          from: recu.from,
          to: recu.to,
          cumulativeGasUsed: q(recu.cumulativeGasUsed),
          gasUsed: q(recu.gasUsed),
          effectiveGasPrice: q(recu.effectiveGasPrice),
          status: recu.status === "success" ? "0x1" : "0x0",
          logs,
        },
      },
    };
  }
}

