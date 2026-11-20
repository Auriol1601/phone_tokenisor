/**
 * Dépôt sur le nœud Kubo de l'éditeur (services/ipfs, `docker compose up -d`) et relecture
 * par la passerelle, contrôlée contre le CID. Ignoré si le nœud ne répond pas.
 */
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { emettre, nouvelleCleSignature } from "../src/attestation.ts";
import { cidBrut } from "../src/cid.ts";
import { chiffrer, clePubliqueChiffrement, dechiffrer, nouvelleCleChiffrement } from "../src/enveloppe.ts";
import { attestationFictive } from "../src/fictif.ts";
import { NoeudIpfs } from "../src/ipfs.ts";

const noeud = new NoeudIpfs();
const disponible = await noeud.sante();

describe("IPFS (nœud Kubo local)", { skip: disponible ? false : "nœud Kubo injoignable (services/ipfs)" }, () => {
  let enveloppe: Uint8Array;
  let cid: string;
  const cle = nouvelleCleChiffrement();

  before(async () => {
    const sdJwt = await emettre(attestationFictive("001234567890128"), {
      chaine: 421614,
      adresse: "0xe8bC0db0A6258e621B6ddCc04B5FF93166F7a662",
      cle: await nouvelleCleSignature(),
    });
    enveloppe = await chiffrer(sdJwt, [await clePubliqueChiffrement(await cle)]);
    cid = await noeud.deposer(enveloppe);
  });

  it("Kubo calcule le même CID que nous, en un seul bloc brut", () => {
    assert.equal(cid, cidBrut(enveloppe));
    assert.match(cid, /^bafkrei[a-z2-7]{52}$/);
  });

  it("le bloc est épinglé", async () => {
    assert.equal(await noeud.epingle(cid), true);
  });

  it("relecture par la passerelle : mêmes octets, déchiffrables par le destinataire", async () => {
    const lus = await noeud.lire(cid);
    assert.deepEqual(lus, enveloppe);
    assert.match(await dechiffrer(lus, await cle), /^ey[^~]+~/);
  });
});
