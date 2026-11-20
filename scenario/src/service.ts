/**
 * Client du service de consultation (décisions 0013 et 0014) et administration de ses
 * jetons d'API par `docker compose exec` (rôle de l'éditeur).
 */
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { Address } from "viem";

const DOSSIER_SERVICE = fileURLToPath(new URL("../../services/consultation/", import.meta.url));

export interface ReponseHttp<T> {
  code: number;
  corps: T;
}

export class ServiceConsultation {
  private readonly url: string;

  constructor(url: string) {
    this.url = url.replace(/\/$/, "");
  }

  async sante(): Promise<boolean> {
    try {
      return (await fetch(`${this.url}/sante`)).ok;
    } catch {
      return false;
    }
  }

  async statut(imei: string, jeton?: bigint): Promise<ReponseHttp<{ statut?: string; concordant?: boolean; erreur?: string }>> {
    const q = new URLSearchParams({ imei, ...(jeton !== undefined ? { jeton: jeton.toString() } : {}) });
    const r = await fetch(`${this.url}/v1/statut?${q}`);
    return { code: r.status, corps: await r.json() };
  }

  async hmac(jetonApi: string | undefined, imei: string): Promise<ReponseHttp<{ hmac?: `0x${string}`; erreur?: string }>> {
    const r = await fetch(`${this.url}/v1/hmac`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(jetonApi ? { authorization: `Bearer ${jetonApi}` } : {}) },
      body: JSON.stringify({ imei }),
    });
    return { code: r.status, corps: await r.json() };
  }
}

async function administrer(...arguments_: string[]): Promise<string> {
  const { stdout } = await promisify(execFile)(
    "docker",
    ["compose", "exec", "-T", "consultation", "node", "src/administrer-jetons.ts", ...arguments_],
    { cwd: DOSSIER_SERVICE },
  );
  return stdout.trim();
}

/** Crée un jeton d'API pour `revendeur` ; il n'existe en clair qu'en mémoire. */
export function creerJetonApi(revendeur: Address, libelle: string): Promise<string> {
  return administrer("creer", revendeur, libelle);
}

export function revoquerJetonApi(revendeur: Address): Promise<string> {
  return administrer("revoquer", revendeur);
}
