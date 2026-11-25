/**
 * Envoi de courriel par SMTP (RFC 5321), sans dépendance : `node:net` et `node:tls`.
 * Fournisseur remplaçable (pile technologique, règles de choix) : tout serveur SMTP convient.
 *
 *   - `tls` : TLS dès la connexion (port 465) ;
 *   - `starttls` : connexion en clair puis passage en TLS **obligatoire** (port 587) ;
 *   - `clair` : sans chiffrement, réservé à un serveur local (essai).
 * Authentification `AUTH PLAIN` si un utilisateur est fourni (jamais en clair hors local).
 * Corps en UTF-8, encodé en base64 ; objet encodé selon la RFC 2047.
 */
import { randomUUID } from "node:crypto";
import { connect as connecterTcp, type Socket } from "node:net";
import { connect as connecterTls, type TLSSocket } from "node:tls";
import type { ConfigSmtp } from "./config.ts";
import type { Courriel } from "./alertes.ts";

class Session {
  private tampon = "";
  private attente: ((ligne: { code: number; texte: string }) => void) | null = null;
  private erreur: Error | null = null;
  private s: Socket | TLSSocket;
  constructor(s: Socket | TLSSocket) {
    this.s = s;
    this.brancher(s);
  }

  private brancher(s: Socket | TLSSocket) {
    s.on("data", (d: Buffer) => {
      this.tampon += d.toString("utf8");
      this.lire();
    });
    s.on("error", (e) => {
      this.erreur = e;
      this.attente?.({ code: 0, texte: e.message });
    });
  }

  /** Une réponse complète : dernière ligne de la forme « 250 texte » (pas « 250-texte »). */
  private lire() {
    const lignes = this.tampon.split("\r\n");
    for (let i = 0; i < lignes.length - 1; i++) {
      if (/^\d{3} /.test(lignes[i]!)) {
        const reponse = lignes.slice(0, i + 1).join("\n");
        this.tampon = lignes.slice(i + 1).join("\r\n");
        const f = this.attente;
        this.attente = null;
        f?.({ code: Number(lignes[i]!.slice(0, 3)), texte: reponse });
        return;
      }
    }
  }

  reponse(): Promise<{ code: number; texte: string }> {
    if (this.erreur) return Promise.reject(this.erreur);
    return new Promise((resoudre) => {
      this.attente = resoudre;
      this.lire();
    });
  }

  async commande(ligne: string | null, attendu: number[]): Promise<string> {
    if (ligne !== null) this.s.write(`${ligne}\r\n`);
    const r = await this.reponse();
    if (!attendu.includes(r.code)) throw new Error(`SMTP : ${ligne?.split(" ")[0] ?? "accueil"} → ${r.texte}`);
    return r.texte;
  }

  async passerEnTls(hote: string) {
    this.s.removeAllListeners("data");
    this.s = await new Promise<TLSSocket>((resoudre, rejeter) => {
      const t = connecterTls({ socket: this.s as Socket, servername: hote }, () => resoudre(t));
      t.on("error", rejeter);
    });
    this.brancher(this.s);
  }

  fermer() {
    this.s.end();
  }
}

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const ligne76 = (s: string) => (s.match(/.{1,76}/g) ?? []).join("\r\n");
const adresseNue = (a: string) => /<([^>]+)>/.exec(a)?.[1] ?? a;

export function message(c: Courriel, expediteur: string, maintenant = new Date()): string {
  const domaine = adresseNue(expediteur).split("@")[1] ?? "localhost";
  const entetes = [
    `From: ${expediteur}`,
    `To: ${c.a.join(", ")}`,
    `Subject: =?UTF-8?B?${b64(c.objet)}?=`,
    `Date: ${maintenant.toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: <${randomUUID()}@${domaine}>`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "Auto-Submitted: auto-generated",
  ];
  return `${entetes.join("\r\n")}\r\n\r\n${ligne76(b64(c.corps.replace(/\r?\n/g, "\r\n")))}`;
}

export async function envoyer(c: Courriel, cfg: ConfigSmtp, delai = 30_000): Promise<void> {
  const brut: Socket | TLSSocket = await new Promise((resoudre, rejeter) => {
    const s =
      cfg.securite === "tls"
        ? connecterTls({ host: cfg.hote, port: cfg.port, servername: cfg.hote }, () => resoudre(s))
        : connecterTcp({ host: cfg.hote, port: cfg.port }, () => resoudre(s));
    s.setTimeout(delai, () => s.destroy(new Error("SMTP : délai dépassé")));
    s.on("error", rejeter);
  });
  const s = new Session(brut);
  try {
    await s.commande(null, [220]);
    const nom = "veilleur.localhost";
    let ehlo = await s.commande(`EHLO ${nom}`, [250]);
    if (cfg.securite === "starttls") {
      if (!/STARTTLS/i.test(ehlo)) throw new Error("SMTP : STARTTLS non proposé, envoi refusé");
      await s.commande("STARTTLS", [220]);
      await s.passerEnTls(cfg.hote);
      ehlo = await s.commande(`EHLO ${nom}`, [250]);
    }
    if (cfg.utilisateur) {
      if (cfg.securite === "clair" && !/^(localhost|127\.|mailpit$)/.test(cfg.hote)) throw new Error("SMTP : authentification refusée sans TLS");
      await s.commande(`AUTH PLAIN ${Buffer.from(`\0${cfg.utilisateur}\0${cfg.motDePasse ?? ""}`).toString("base64")}`, [235]);
    }
    await s.commande(`MAIL FROM:<${adresseNue(cfg.expediteur)}>`, [250]);
    for (const a of c.a) await s.commande(`RCPT TO:<${adresseNue(a)}>`, [250, 251]);
    await s.commande("DATA", [354]);
    await s.commande(`${message(c, cfg.expediteur)}\r\n.`, [250]);
    await s.commande("QUIT", [221]).catch(() => undefined);
  } finally {
    s.fermer();
  }
}
