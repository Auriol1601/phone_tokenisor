/**
 * Second fournisseur d'épinglage, indépendant de l'éditeur (décision 0006), par l'API
 * standard *IPFS Pinning Service* (`POST /pins`). Exigé au pilote ; en phase 1, aucun
 * compte n'est ouvert : sans `URL_EPINGLAGE`, la passerelle n'épingle que sur son nœud.
 *
 * Un échec chez le second fournisseur ne fait pas échouer le dépôt : le bloc est sur le
 * nœud de l'éditeur. Il est consigné et signalé, pour être repris.
 */
export class ServiceEpinglage {
  private readonly url: string;
  private readonly jeton: string;

  constructor(url: string, jeton: string) {
    this.url = url.replace(/\/$/, "");
    this.jeton = jeton;
  }

  /** Demande l'épinglage ; rend l'état annoncé (`queued`, `pinning`, `pinned`). */
  async epingler(cid: string, nom: string): Promise<string> {
    const r = await fetch(`${this.url}/pins`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.jeton}`, "content-type": "application/json" },
      body: JSON.stringify({ cid, name: nom }),
      signal: AbortSignal.timeout(15_000),
    });
    if (r.status !== 202 && r.status !== 200) throw new Error(`second fournisseur : ${r.status}`);
    const corps = (await r.json()) as { status?: string };
    return String(corps.status ?? "queued");
  }
}
