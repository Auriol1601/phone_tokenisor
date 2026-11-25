/**
 * Limitation de débit par client (repris du service de consultation, décision 0013) : seau à jetons par
 * client, plus un plafond global. En mémoire : suffisant pour une instance unique.
 *
 * Ici, elle protège le service et le nœud d’un afflux de demandes ; les quotas de
 * sponsoring, eux, portent sur les comptes (quotas.ts).
 */
export class Limiteur {
  private readonly seaux = new Map<string, { jetons: number; maj: number }>();
  private global: { jetons: number; maj: number };
  private readonly parClient: number;
  private readonly total: number;

  /** `parClient` et `total` : consultations par minute. */
  constructor(parClient: number, total: number) {
    this.parClient = parClient;
    this.total = total;
    this.global = { jetons: total, maj: Date.now() };
  }

  /** `0` si la consultation est permise, sinon le délai d'attente en secondes. */
  consommer(client: string, maintenant = Date.now()): number {
    this.global = recharger(this.global, this.total, maintenant);
    const seau = recharger(this.seaux.get(client) ?? { jetons: this.parClient, maj: maintenant }, this.parClient, maintenant);
    this.seaux.set(client, seau);
    if (seau.jetons < 1) return Math.ceil(((1 - seau.jetons) * 60) / this.parClient);
    if (this.global.jetons < 1) return Math.ceil(((1 - this.global.jetons) * 60) / this.total);
    seau.jetons -= 1;
    this.global.jetons -= 1;
    if (this.seaux.size > 100_000) this.purger(maintenant);
    return 0;
  }

  /** Oublie les clients dont le seau est plein : aucune trace durable des demandeurs. */
  private purger(maintenant: number): void {
    for (const [client, seau] of this.seaux) {
      if (recharger(seau, this.parClient, maintenant).jetons >= this.parClient) this.seaux.delete(client);
    }
  }
}

function recharger(seau: { jetons: number; maj: number }, parMinute: number, maintenant: number) {
  // Une horloge qui recule ne recharge rien (et ne retire rien).
  const ecoule = Math.max(0, maintenant - seau.maj);
  const jetons = Math.min(parMinute, seau.jetons + (ecoule / 60_000) * parMinute);
  return { jetons, maj: Math.max(maintenant, seau.maj) };
}
