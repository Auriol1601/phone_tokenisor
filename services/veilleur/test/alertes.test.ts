/** Diffusion : une fois, rappel quotidien, levée, destinataires, bilan, courriel SMTP. */
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { bilanDu, composer, consigner, nouvelleDiffusion, trier } from "../src/alertes.ts";
import type { Constat } from "../src/regles.ts";
import { envoyer, message } from "../src/smtp.ts";
import { T0 } from "./outils.ts";

const c = (o: Partial<Constat>): Constat => ({ cle: "x", niveau: "critique", objet: "objet", details: [], pour: ["signataires", "exploitation"], persistant: false, ...o });
const DEST = { signataires: ["s1@editeur.example", "s2@editeur.example", "s3@tiers.example"], exploitation: ["exploitation@editeur.example", "s1@editeur.example"] };

describe("diffusion", () => {
  it("événement envoyé une fois ; condition rappelée après 24 h puis levée", () => {
    const d = nouvelleDiffusion();
    const evt = c({ cle: "tx:1" });
    const cond = c({ cle: "signataires", persistant: true });
    assert.equal(trier([evt, cond], d, T0, 86_400).length, 2);
    assert.equal(trier([evt, cond], d, T0 + 3600, 86_400).length, 0);
    const rappel = trier([cond], d, T0 + 86_400, 86_400);
    assert.deepEqual(rappel.map((e) => [e.cle, e.rappel]), [["signataires", true]]);
    const levee = trier([], d, T0 + 86_500, 86_400);
    assert.deepEqual(levee.map((e) => [e.cle, e.niveau, e.levee]), [["signataires", "info", true]]);
    assert.match(levee[0]!.objet, /^Levée : /);
  });

  it("courriels : chacun reçoit l'union de ses groupes, une seule fois ; l'info et l'historique ne partent pas", () => {
    const d = nouvelleDiffusion();
    const emis = trier(
      [
        c({ cle: "a", niveau: "critique", objet: "Signataire AJOUTÉ" }),
        c({ cle: "b", niveau: "avertissement", objet: "Dépôt sous 50 %", pour: ["exploitation"], persistant: true }),
        c({ cle: "c", niveau: "info", objet: "Revendeur autorisé", pour: ["exploitation"] }),
        c({ cle: "d", niveau: "critique", objet: "ancien", historique: true }),
      ],
      d,
      T0,
      86_400,
    );
    const courriels = composer(emis, DEST, "Arbitrum Sepolia");
    const par = Object.fromEntries(courriels.flatMap((m) => m.a.map((a) => [a, m])));
    assert.equal(Object.keys(par).length, 4);
    assert.match(par["s2@editeur.example"]!.corps, /Signataire AJOUTÉ/);
    assert.doesNotMatch(par["s2@editeur.example"]!.corps, /Dépôt/);
    assert.match(par["s1@editeur.example"]!.corps, /Dépôt/, "s1 est aussi à l'exploitation");
    assert.match(par["exploitation@editeur.example"]!.objet, /^\[Arbitrum Sepolia\] CRITIQUE : Signataire AJOUTÉ \(\+1\)$/);
    for (const m of courriels) {
      assert.doesNotMatch(m.corps, /Revendeur autorisé|ancien/);
      assert.match(m.corps, /aucune clé/);
    }
  });

  it("journal des alertes : un fichier par mois, suppression au-delà de la conservation", () => {
    const dossier = mkdtempSync(join(tmpdir(), "veilleur-"));
    writeFileSync(join(dossier, "alertes-2023-10.jsonl"), "{}\n");
    writeFileSync(join(dossier, "alertes-2023-11.jsonl"), "{}\n");
    consigner(dossier, trier([c({ cle: "z" })], nouvelleDiffusion(), T0, 86_400), 36, T0);
    assert.deepEqual(readdirSync(dossier).sort(), ["alertes-2023-11.jsonl", "alertes-2026-11.jsonl"]);
    assert.equal(JSON.parse(readFileSync(join(dossier, "alertes-2026-11.jsonl"), "utf8")).cle, "z");
  });

  it("bilan quotidien à l'heure fixée, une fois par jour", () => {
    const d = nouvelleDiffusion();
    const six = Math.floor(T0 / 86_400) * 86_400 + 6 * 3600;
    assert.ok(bilanDu(d, six + 10, 6));
    d.dernierBilan = six + 10;
    assert.ok(!bilanDu(d, six + 7200, 6));
    assert.ok(bilanDu(d, six + 86_400, 6));
  });
});

describe("SMTP", () => {
  it("message : objet RFC 2047, corps UTF-8 en base64 sur lignes de 76", () => {
    const m = message({ a: ["s1@editeur.example"], objet: "Dépôt sous 25 %", corps: "Réapprovisionner : ".repeat(20) }, "Veilleur <veilleur@editeur.example>");
    assert.match(m, /^Subject: =\?UTF-8\?B\?/m);
    const corps = m.split("\r\n\r\n")[1]!;
    assert.ok(corps.split("\r\n").every((l) => l.length <= 76));
    assert.equal(Buffer.from(corps.replace(/\r\n/g, ""), "base64").toString("utf8"), "Réapprovisionner : ".repeat(20));
    assert.match(m, /^Message-ID: <[0-9a-f-]+@editeur\.example>$/m);
  });

  it("dialogue avec un serveur SMTP local (EHLO, MAIL, RCPT, DATA, QUIT)", async () => {
    const recu: string[] = [];
    const serveur = createServer((s) => {
      let tampon = "";
      let donnees = false;
      s.write("220 essai\r\n");
      s.on("data", (d) => {
        tampon += d.toString();
        let i;
        while ((i = tampon.indexOf("\r\n")) >= 0) {
          const l = tampon.slice(0, i);
          tampon = tampon.slice(i + 2);
          recu.push(l);
          if (donnees) {
            if (l === ".") {
              donnees = false;
              s.write("250 reçu\r\n");
            }
          } else if (l.startsWith("EHLO")) s.write("250-essai\r\n250 8BITMIME\r\n");
          else if (l === "DATA") {
            donnees = true;
            s.write("354 suite\r\n");
          } else if (l === "QUIT") s.end("221 au revoir\r\n");
          else s.write("250 ok\r\n");
        }
      });
    });
    await new Promise<void>((r) => serveur.listen(0, "127.0.0.1", r));
    const port = (serveur.address() as { port: number }).port;
    await envoyer({ a: ["s1@editeur.example", "s3@tiers.example"], objet: "Essai", corps: "corps" }, { hote: "127.0.0.1", port, securite: "clair", expediteur: "veilleur@editeur.example" });
    serveur.close();
    assert.ok(recu.includes("MAIL FROM:<veilleur@editeur.example>"));
    assert.ok(recu.includes("RCPT TO:<s1@editeur.example>") && recu.includes("RCPT TO:<s3@tiers.example>"));
    assert.ok(recu.includes("QUIT"));
  });

  it("STARTTLS exigé mais non proposé : envoi refusé", async () => {
    const serveur = createServer((s) => {
      s.write("220 essai\r\n");
      s.on("data", () => s.write("250 essai\r\n"));
    });
    await new Promise<void>((r) => serveur.listen(0, "127.0.0.1", r));
    const port = (serveur.address() as { port: number }).port;
    await assert.rejects(envoyer({ a: ["x@y.example"], objet: "o", corps: "c" }, { hote: "127.0.0.1", port, securite: "starttls", expediteur: "v@y.example" }), /STARTTLS non proposé/);
    serveur.close();
  });
});
