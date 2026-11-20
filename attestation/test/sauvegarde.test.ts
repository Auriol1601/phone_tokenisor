/**
 * Sauvegarde de la clé de chiffrement du propriétaire auprès de ses gardiens (décisions 0002,
 * 0006, 0015) : toute paire de gardiens reconstitue la clé ; une part seule, une part
 * étrangère ou altérée ne donnent rien. Hors ligne.
 */
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { emettre, nouvelleCleSignature } from "../src/attestation.ts";
import { chiffrer, clePubliqueChiffrement, dechiffrer, nouvelleCleChiffrement, type CleChiffrement } from "../src/enveloppe.ts";
import { attestationFictive } from "../src/fictif.ts";
import {
  cleDepuisGraine,
  clePubliqueBase64,
  nouvelleGraine,
  ouvrirPart,
  partager,
  reconstituer,
  remettrePart,
  type PartRemise,
  type PartScellee,
} from "../src/sauvegarde.ts";

const COMPTE = "eip155:421614:0x668ff11cA68a180C24ed46c826623Ef0956696C9";

describe("sauvegarde de la clé de chiffrement par les gardiens", () => {
  let graine: Uint8Array;
  let proprietaire: CleChiffrement;
  let clePublique: string;
  let gardiens: CleChiffrement[];
  let parts: PartScellee[];
  let appareil: CleChiffrement;
  let clePubliqueAppareil: Uint8Array;
  let enveloppe: Uint8Array;
  let sdJwt: string;

  const remettre = (i: number): Promise<PartRemise> => remettrePart(parts[i]!, gardiens[i]!, clePubliqueAppareil);
  const attendu = () => ({ compte: COMPTE, clePublique });

  before(async () => {
    graine = nouvelleGraine();
    proprietaire = await cleDepuisGraine(graine);
    clePublique = await clePubliqueBase64(proprietaire);
    gardiens = [await nouvelleCleChiffrement(), await nouvelleCleChiffrement(), await nouvelleCleChiffrement()];
    parts = await partager({
      graine,
      compte: COMPTE,
      gardiens: await Promise.all(gardiens.map(clePubliqueChiffrement)),
      seuil: 2,
    });
    appareil = await nouvelleCleChiffrement();
    clePubliqueAppareil = await clePubliqueChiffrement(appareil);
    sdJwt = await emettre(attestationFictive("001234567890128"), {
      chaine: 421614,
      adresse: "0xe8bC0db0A6258e621B6ddCc04B5FF93166F7a662",
      cle: await nouvelleCleSignature(),
    });
    enveloppe = await chiffrer(sdJwt, [await clePubliqueChiffrement(proprietaire)]);
  });

  it("la clé dérive de la graine : même graine, même clé ; clé privée non extractible", async () => {
    const encore = await cleDepuisGraine(graine);
    assert.equal(await clePubliqueBase64(encore), clePublique);
    assert.equal(proprietaire.privateKey.extractable, false);
    await assert.rejects(cleDepuisGraine(new Uint8Array(16)), /32 octets/);
  });

  it("une part par gardien, sans rien de la graine en clair, contexte public", () => {
    assert.equal(parts.length, 3);
    assert.deepEqual(parts.map((p) => p.numero), [1, 2, 3]);
    const texte = JSON.stringify(parts);
    assert.ok(!texte.includes(Buffer.from(graine).toString("base64url")));
    assert.ok(!texte.includes(Buffer.from(graine).toString("hex")));
    for (const p of parts) assert.deepEqual([p.compte, p.clePublique, p.seuil], [COMPTE, clePublique, 2]);
  });

  for (const [a, b] of [[0, 1], [0, 2], [1, 2]] as const) {
    it(`les gardiens ${a + 1} et ${b + 1} suffisent : la clé reconstituée déchiffre l'attestation`, async () => {
      const cle = await reconstituer([await remettre(a), await remettre(b)], appareil, attendu());
      assert.equal(await clePubliqueBase64(cle), clePublique);
      assert.equal(cle.privateKey.extractable, false);
      assert.equal(await dechiffrer(enveloppe, cle), sdJwt);
    });
  }

  it("les trois parts aussi", async () => {
    const cle = await reconstituer([await remettre(2), await remettre(0), await remettre(1)], appareil, attendu());
    assert.equal(await clePubliqueBase64(cle), clePublique);
  });

  it("une part seule ne suffit pas, même présentée deux fois", async () => {
    const r = await remettre(2);
    await assert.rejects(reconstituer([r], appareil, attendu()), /parts insuffisantes/);
    await assert.rejects(reconstituer([r, r], appareil, attendu()), /parts insuffisantes/);
  });

  it("un gardien n'ouvre que sa propre part", async () => {
    await assert.rejects(ouvrirPart(parts[0]!, gardiens[1]!));
    await assert.rejects(ouvrirPart(parts[0]!, appareil));
    assert.equal((await ouvrirPart(parts[0]!, gardiens[0]!)).length, 33);
  });

  it("une part présentée pour un autre compte ou un autre numéro ne s'ouvre pas", async () => {
    await assert.rejects(ouvrirPart({ ...parts[0]!, compte: "eip155:421614:0x0000000000000000000000000000000000000001" }, gardiens[0]!));
    await assert.rejects(ouvrirPart({ ...parts[0]!, numero: 2 }, gardiens[0]!));
  });

  it("une remise altérée ou destinée à un autre appareil est refusée", async () => {
    const r = await remettre(0);
    const octets = Buffer.from(r.remise, "base64url");
    octets[0]! ^= 1;
    await assert.rejects(reconstituer([{ ...r, remise: octets.toString("base64url") }, await remettre(1)], appareil, attendu()));
    const autre = await nouvelleCleChiffrement();
    await assert.rejects(reconstituer([r, await remettre(1)], autre, attendu()));
  });

  it("des parts d'une autre sauvegarde ne se mélangent pas", async () => {
    const autreGraine = nouvelleGraine();
    const autres = await partager({
      graine: autreGraine,
      compte: COMPTE,
      gardiens: await Promise.all(gardiens.map(clePubliqueChiffrement)),
      seuil: 2,
    });
    const etrangere = await remettrePart(autres[1]!, gardiens[1]!, clePubliqueAppareil);
    await assert.rejects(reconstituer([await remettre(0), etrangere], appareil, attendu()), /autre clé/);
    // Même en maquillant le contexte, le scellement le refuse.
    await assert.rejects(reconstituer([await remettre(0), { ...etrangere, clePublique }], appareil, attendu()));
  });

  it("le contrôle final refuse une reconstitution qui ne redonne pas la clé attendue", async () => {
    const autre = await clePubliqueBase64(await nouvelleCleChiffrement());
    await assert.rejects(
      reconstituer([await remettre(0), await remettre(1)], appareil, { compte: COMPTE, clePublique: autre }),
      /autre clé/,
    );
  });

  it("seuil invalide refusé", async () => {
    const cles = await Promise.all(gardiens.map(clePubliqueChiffrement));
    await assert.rejects(partager({ graine, compte: COMPTE, gardiens: cles, seuil: 1 }), /seuil/);
    await assert.rejects(partager({ graine, compte: COMPTE, gardiens: cles, seuil: 4 }), /seuil/);
  });
});
