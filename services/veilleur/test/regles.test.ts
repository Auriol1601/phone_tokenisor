/** Règles du veilleur (décision 0022) : chaque surveillance de 0020 et 0021. */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { toEventSelector } from "viem";
import { ABI_EVENEMENTS, SUJETS_CONTRATS } from "../src/evenements.ts";
import { analyser, nouvelleVeille } from "../src/regles.ts";
import { DONNEES_MAJ, etat, ev, ID, lecture, REF, T0 } from "./outils.ts";

const programmee = (o = {}) => ev("CallScheduled", { id: ID, index: 0n, target: REF.registre, value: 0n, data: DONNEES_MAJ, predecessor: `0x${"00".repeat(32)}`, delay: 300n }, { contrat: REF.timelock, ...o });
const cles = (cs: { cle: string; niveau: string }[]) => cs.map((c) => `${c.niveau}:${c.cle.split(":")[0]}`);

describe("timelock et annonces (0020 § 6)", () => {
  it("programmation : avertissement à tous, avec la commande examiner et l'échéance", () => {
    const v = nouvelleVeille(T0 - 3600);
    const [c] = analyser(lecture({ evenements: [programmee()] }), v);
    assert.equal(c!.niveau, "avertissement");
    assert.deepEqual(c!.pour, ["signataires", "exploitation"]);
    assert.match(c!.objet, /MISE À JOUR du code du registre/);
    assert.ok(c!.details.some((d) => d.includes(`examiner ${ID}`)));
    assert.ok(v.operations[ID]);
  });

  it("non annoncée après le délai : critique persistant, réflexe « Mise à jour suspecte »", () => {
    const v = nouvelleVeille(T0 - 3600);
    analyser(lecture({ evenements: [programmee({ horodatage: T0 - 100 })], delaiAnnonce: 120 }), v);
    assert.deepEqual(cles(analyser(lecture({ maintenant: T0 + 10, delaiAnnonce: 120 }), v)), [], "délai non écoulé");
    const cs = analyser(lecture({ maintenant: T0 + 30, delaiAnnonce: 120 }), v);
    const c = cs.find((x) => x.cle === `annonce-manquante:${ID}`)!;
    assert.equal(c.niveau, "critique");
    assert.ok(c.persistant);
    assert.match(c.reflexe!, /Mise à jour suspecte/);
  });

  it("annoncée : plus d'alerte ; annulée sans avis : avertissement ; avis d'annulation : levée", () => {
    const v = nouvelleVeille(T0 - 3600);
    analyser(lecture({ evenements: [programmee({ horodatage: T0 - 1000 })], delaiAnnonce: 120 }), v);
    analyser(lecture({ evenements: [ev("Cancelled", { id: ID }, { contrat: REF.timelock, horodatage: T0 - 500 })], delaiAnnonce: 120 }), v);
    const sansAvis = analyser(lecture({ delaiAnnonce: 120 }), v);
    assert.deepEqual(cles(sansAvis), ["avertissement:avis-annulation"]);
    const avecAvis = analyser(lecture({ delaiAnnonce: 120, annonces: { cite: (id) => id === ID } }), v);
    assert.deepEqual(cles(avecAvis), ["info:annonce"]);
    assert.deepEqual(cles(analyser(lecture({ delaiAnnonce: 120, annonces: { cite: (id) => id === ID } }), v)), []);
  });

  it("programmée avant la règle d'annonce : non exigée", () => {
    const v = nouvelleVeille(T0 - 3600);
    analyser(lecture({ evenements: [programmee({ horodatage: T0 - 10 * 86_400 })], annoncesDepuis: T0 - 86_400 }), v);
    assert.deepEqual(cles(analyser(lecture({ annoncesDepuis: T0 - 86_400 }), v)), []);
  });

  it("exécutée sans annonce : critique", () => {
    const v = nouvelleVeille(T0 - 3600);
    const cs = analyser(lecture({ evenements: [programmee({ horodatage: T0 - 400 }), ev("CallExecuted", { id: ID, index: 0n, target: REF.registre, value: 0n, data: DONNEES_MAJ }, { contrat: REF.timelock })] }), v);
    assert.equal(cs.find((c) => /EXÉCUTÉE SANS ANNONCE/.test(c.objet))?.niveau, "critique");
  });
});

describe("Safe de l'éditeur (0020 § 8)", () => {
  it("changement de signataire : critique (événement) et écart à la référence (condition)", () => {
    const v = nouvelleVeille(T0 - 3600);
    const s4 = "0x0000000000000000000000000000000000000054";
    const cs = analyser(
      lecture({
        evenements: [ev("RemovedOwner", { owner: REF.signataires[2] }), ev("AddedOwner", { owner: s4 })],
        etat: etat({ signataires: [REF.signataires[0]!, REF.signataires[1]!, s4] }),
      }),
      v,
    );
    assert.deepEqual(cs.map((c) => c.objet), ["Signataire RETIRÉ de la Safe de l'éditeur", "Signataire AJOUTÉ à la Safe de l'éditeur", "Signataires de la Safe différents de la référence"]);
    assert.equal(cs.filter((c) => c.niveau === "critique").length, 3);
    const cond = cs.find((c) => c.cle === "signataires")!;
    assert.ok(cond.persistant);
    assert.ok(cond.details.some((d) => d.includes(s4)));
    assert.match(cond.reflexe!, /0020 § 8/);
  });

  it("transaction hors procédure (DELEGATECALL, module, appel inconnu) : critique", () => {
    const v = nouvelleVeille(T0 - 3600);
    const tx = (data: `0x${string}`, operation = 0) =>
      ev("SafeMultiSigTransaction", { to: REF.registre, value: 0n, data, operation, safeTxGas: 0n, baseGas: 0n, gasPrice: 0n, gasToken: REF.multisig, refundReceiver: REF.multisig, signatures: "0x", additionalInfo: "0x" });
    const cs = analyser(lecture({ evenements: [tx("0x12345678"), tx("0xc0ffee00", 1), ev("EnabledModule", { module: REF.registre })] }), v);
    assert.deepEqual(cs.map((c) => c.niveau), ["critique", "critique", "critique"]);
    assert.ok(cs[1]!.details.some((d) => /DELEGATECALL/.test(d)));
  });

  it("modules, garde, seuil, délai, implémentation, propriétaire du paymaster : conditions critiques", () => {
    const x = "0x00000000000000000000000000000000000000ee";
    const cs = analyser(lecture({ etat: etat({ modules: [x], garde: x, seuil: 1, delaiTimelock: 60, implementation: x, proprietairePaymaster: x }) }), nouvelleVeille(T0));
    assert.deepEqual(cs.map((c) => c.cle).sort(), ["delai", "garde", "implementation", "modules", "proprietaire-paymaster", "seuil"]);
    assert.ok(cs.every((c) => c.niveau === "critique" && c.persistant));
  });

  it("filtre des journaux : tous les événements surveillés, signature de SafeMultiSigTransaction conforme à la Safe L2", () => {
    const sel = toEventSelector(ABI_EVENEMENTS.find((e) => e.name === "SafeMultiSigTransaction")!);
    assert.equal(sel, "0x66753cd2356569ee081232e3be8909b950e0a76c1f8460c3a5e3c2be32b11bed"); // relevé sur Arbitrum Sepolia
    assert.ok(SUJETS_CONTRATS.includes(sel));
    assert.equal(new Set(SUJETS_CONTRATS).size, SUJETS_CONTRATS.length);
  });
});

describe("dépôt du paymaster (0021 § 4)", () => {
  const cible = REF.depotCible!;
  it("au-dessus de 50 % : rien ; sous 50 % : alerte à l'exploitation ; sous 25 % : réapprovisionner, à tous", () => {
    assert.deepEqual(analyser(lecture({ etat: etat({ solde: cible / 2n }) }), nouvelleVeille(T0)), []);
    const a = analyser(lecture({ etat: etat({ solde: cible / 2n - 1n }) }), nouvelleVeille(T0));
    assert.deepEqual(a.map((c) => [c.cle, c.pour.join("+")]), [["depot-alerte", "exploitation"]]);
    const b = analyser(lecture({ etat: etat({ solde: cible / 4n - 1n }) }), nouvelleVeille(T0));
    assert.deepEqual(b.map((c) => [c.cle, c.pour.join("+")]), [["depot-reapprovisionner", "signataires+exploitation"]]);
    assert.match(b[0]!.reflexe!, /alimenter-paymaster complement/);
  });

  it("paymaster précédent non vidé : avertissement", () => {
    const cs = analyser(lecture({ etat: etat({ soldePrecedent: 1n }) }), nouvelleVeille(T0));
    assert.deepEqual(cs.map((c) => c.cle), ["depot-precedent"]);
  });
});

describe("journal du sponsoring (0021 § 3 et § 5)", () => {
  it("alertes du journal (blocage, budget) : avertissement à l'exploitation, une fois", () => {
    const v = nouvelleVeille(T0 - 3600);
    const ligne = { horodatage: new Date(T0 * 1000).toISOString(), decision: "refusee" as const, code: 403, motif: "quota", alerte: "compte 0xabc bloqué", compte: REF.multisig };
    const cs = analyser(lecture({ journal: { lignes: [ligne], illisibles: 0 } }), v);
    assert.deepEqual(cs.map((c) => [c.niveau, c.objet]), [["avertissement", "Sponsoring : compte 0xabc bloqué"]]);
    assert.deepEqual(analyser(lecture({ journal: { lignes: [ligne], illisibles: 0 } }), v), [], "déjà lue");
  });

  it("budget journalier consommé à plus de 80 % : avertissement", () => {
    const h = new Date((T0 - 60) * 1000).toISOString();
    const lignes = [{ horodatage: h, decision: "signee" as const, code: 200, coutMaxWei: String((REF.depotCible! / 4n) * 4n / 5n) }];
    assert.deepEqual(analyser(lecture({ journal: { lignes, illisibles: 0 } }), nouvelleVeille(T0)).map((c) => c.cle), ["budget"]);
  });

  it("service indisponible : avertissement ; service sur un autre paymaster : critique", () => {
    assert.deepEqual(analyser(lecture({ sante: { ok: false, erreur: "ECONNREFUSED" } }), nouvelleVeille(T0)).map((c) => c.cle), ["sponsoring-indisponible"]);
    const cs = analyser(lecture({ sante: { ok: true, paymaster: REF.paymasterPrecedent!, signataire: REF.paymasterSignataire } }), nouvelleVeille(T0));
    assert.deepEqual(cs.map((c) => [c.cle, c.niveau]), [["sponsoring-configuration", "critique"]]);
  });
});

describe("adresse de relais de la passerelle (0024 § 5)", () => {
  const relais = "0x00000000000000000000000000000000000ae1a1" as const;
  const cible = 2_000_000_000_000_000n;
  const ref = { ...REF, relais, soldeCibleRelais: cible };
  const avec = (soldeRelais: bigint) => lecture({ ref, etat: etat({ soldeRelais }) });

  it("au-dessus de 50 % : rien ; sous 50 % : exploitation ; sous 25 % : réapprovisionner, à tous", () => {
    assert.deepEqual(analyser(avec(cible / 2n), nouvelleVeille(T0)), []);
    assert.deepEqual(analyser(avec(cible / 2n - 1n), nouvelleVeille(T0)).map((c) => [c.cle, c.pour.join("+")]), [["relais-alerte", "exploitation"]]);
    const b = analyser(avec(cible / 4n - 1n), nouvelleVeille(T0));
    assert.deepEqual(b.map((c) => [c.cle, c.pour.join("+")]), [["relais-reapprovisionner", "signataires+exploitation"]]);
    assert.match(b[0]!.reflexe!, /alimenter-relais complement/);
  });

  it("sans adresse de relais dans la référence : rien", () => {
    assert.deepEqual(analyser(lecture({ etat: etat({ soldeRelais: 0n }) }), nouvelleVeille(T0)), []);
  });

  it("virement de la Safe vers l'adresse de relais : prévu (info) ; vers une autre adresse, ou avec des données : critique", () => {
    const virement = (to: string, data: `0x${string}`) =>
      ev("SafeMultiSigTransaction", { to, value: 10n ** 15n, data, operation: 0, safeTxGas: 0n, baseGas: 0n, gasPrice: 0n, gasToken: REF.multisig, refundReceiver: REF.multisig, signatures: "0x", additionalInfo: "0x" });
    const cs = analyser(lecture({ ref, etat: etat({ soldeRelais: cible }), evenements: [virement(relais, "0x"), virement(REF.registre, "0x"), virement(relais, "0x12345678")] }), nouvelleVeille(T0 - 3600));
    assert.deepEqual(cs.map((c) => c.niveau), ["info", "critique", "critique"]);
    assert.match(cs[0]!.objet, /alimenter l'adresse de relais/);
    assert.ok(cs[0]!.details.some((d) => d.includes("adresse de relais")));
  });
});
