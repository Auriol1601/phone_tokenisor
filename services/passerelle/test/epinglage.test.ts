import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { ServiceEpinglage } from "../src/epinglage.ts";

/** Service d'épinglage simulé, selon l'API IPFS Pinning Service (POST /pins → 202). */
const recues: { auth?: string; corps: unknown }[] = [];
const serveur = createServer((req, res) => {
  let corps = "";
  req.on("data", (m) => (corps += m));
  req.on("end", () => {
    recues.push({ auth: req.headers.authorization, corps: JSON.parse(corps) });
    if (req.headers.authorization !== "Bearer jeton-de-test") {
      res.writeHead(401).end();
      return;
    }
    res.writeHead(202, { "content-type": "application/json" }).end(JSON.stringify({ requestid: "1", status: "queued" }));
  });
});
let url = "";
before(async () => {
  await new Promise<void>((r) => serveur.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}/`;
});
after(() => serveur.close());

describe("second fournisseur d'épinglage", () => {
  it("demande l'épinglage du CID, avec le jeton du compte", async () => {
    const etat = await new ServiceEpinglage(url, "jeton-de-test").epingler("bafkreiexemple", "attestation-exemple");
    assert.equal(etat, "queued");
    assert.deepEqual(recues.at(-1), { auth: "Bearer jeton-de-test", corps: { cid: "bafkreiexemple", name: "attestation-exemple" } });
  });

  it("un refus du fournisseur est une erreur (le dépôt, lui, reste sur le nœud de l'éditeur)", async () => {
    await assert.rejects(new ServiceEpinglage(url, "mauvais").epingler("bafkreiexemple", "x"), /401/);
  });
});
