/**
 * Lecture sur Arbitrum Sepolia (lecture seule, nœud public par défaut) : émission d'un jeton et
 * clé du revendeur en vigueur à l'émission, y compris après sa révocation.
 *
 * Vecteurs : jeton n° 9 du scénario du 2026-11-20 (revendeur jetable, clé fictive `0x04f1c71f`,
 * révoqué depuis) ; s'il existe, le vecteur d'attestation publié par le scénario.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createPublicClient, http, type Address, type PublicClient } from "viem";
import { arbitrumSepolia } from "viem/chains";
import { cleRevendeurAEmission, emissionDuJeton } from "../src/registre.ts";
import { verifierPresentationJeton } from "../src/verification.ts";

const URL_NOEUD = process.env.ARBITRUM_SEPOLIA_RPC_URL ?? "https://sepolia-rollup.arbitrum.io/rpc";
const REGISTRE: Address = "0x43bb930C544036027269B5Fb706b0088389D3524";
const client = createPublicClient({ chain: arbitrumSepolia, transport: http(URL_NOEUD, { retryCount: 3 }) }) as PublicClient;

describe("registre : émission et clé du revendeur à l'émission", () => {
  it("jeton n° 9 : émetteur et CID lus dans l'événement Emis, avec ou sans indice de bloc", async () => {
    const avecIndice = await emissionDuJeton(client, REGISTRE, 9n, { indiceBloc: 331_058_081n });
    assert.equal(avecIndice.revendeur, "0xe8bC0db0A6258e621B6ddCc04B5FF93166F7a662");
    assert.equal(avecIndice.cid, "bafkreifictifattestationchiffreephase1");
    assert.equal(avecIndice.bloc, 331_058_081n);
    const sansIndice = await emissionDuJeton(client, REGISTRE, 9n);
    assert.deepEqual(sansIndice, avecIndice);
  });

  it("un indice de bloc faux n'est pas cru : la recherche reprend", async () => {
    const emission = await emissionDuJeton(client, REGISTRE, 9n, { indiceBloc: 331_058_000n });
    assert.equal(emission.bloc, 331_058_081n);
  });

  it("révoqué depuis, le revendeur du jeton n° 9 garde sa clé d'émission (événements)", async () => {
    const emission = await emissionDuJeton(client, REGISTRE, 9n, { indiceBloc: 331_058_081n });
    const courante = await client.readContract({
      address: REGISTRE,
      abi: [{ type: "function", name: "cleRevendeur", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "bytes" }] }],
      functionName: "cleRevendeur",
      args: [emission.revendeur],
    });
    assert.equal(courante, "0x", "clé courante effacée par la révocation");
    assert.equal(await cleRevendeurAEmission(client, REGISTRE, emission), "0x04f1c71f");
  });

  it("jeton inexistant : refusé", async () => {
    await assert.rejects(emissionDuJeton(client, REGISTRE, 10_000_000n, { fenetres: 1 }), /introuvable/);
  });
});

const fichierVecteur = new URL("../../scenario/resultats/attestation-421614.json", import.meta.url);

describe("vecteur publié par le scénario : présentation vérifiée par un tiers", { skip: existsSync(fichierVecteur) ? false : "vecteur absent" }, () => {
  const v = existsSync(fichierVecteur)
    ? (JSON.parse(readFileSync(fichierVecteur, "utf8")) as { idJeton: string; bloc: string; presentation: string; enveloppe: string; champs: string[] })
    : null;

  it("signature du revendeur, CID et empreinte concordants, champs attendus", async () => {
    assert.ok(v);
    const { attestation, emission } = await verifierPresentationJeton({
      client,
      registre: REGISTRE,
      idJeton: BigInt(v.idJeton),
      presentation: v.presentation,
      enveloppe: new Uint8Array(Buffer.from(v.enveloppe, "base64")),
      indiceBloc: BigInt(v.bloc),
    });
    assert.equal(emission.bloc, BigInt(v.bloc));
    for (const champ of v.champs) assert.ok(champ in attestation, champ);
  });

  it("une enveloppe d'un autre jeton est refusée", async () => {
    assert.ok(v);
    const autre = new TextEncoder().encode("{}");
    await assert.rejects(
      verifierPresentationJeton({ client, registre: REGISTRE, idJeton: BigInt(v.idJeton), presentation: v.presentation, enveloppe: autre }),
      /CID inscrit/,
    );
  });
});
