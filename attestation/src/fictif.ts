/**
 * Attestation fictive (art. 7 règle 7) : aucune personne, aucun revendeur ni aucune facture
 * réels. Les noms portent la mention « Fictif », l'IMEI commence par `00` (décision 0005).
 */
import { createHash, randomInt } from "node:crypto";
import type { Attestation } from "./attestation.ts";

export function attestationFictive(imei: string, date = new Date()): Attestation {
  const numeroFacture = `FNE-TEST-${date.getUTCFullYear()}-${String(randomInt(1_000_000)).padStart(6, "0")}`;
  return {
    modele: "Modèle fictif X100, 128 Go, reconditionné",
    date_vente: date.toISOString().slice(0, 10),
    prix: { montant: 95_000, devise: "XOF" },
    imei,
    numero_serie: `SN-TEST-${randomInt(100_000_000).toString().padStart(8, "0")}`,
    acheteur: { nom: "FICTIF", prenoms: "Acheteur De Test" },
    revendeur: { raison_sociale: "Boutique Fictive de Test SARL", ncc: "0000000T" },
    facture: {
      type: "FNE",
      numero: numeroFacture,
      // Empreinte d'un document de facture fictif (en production : le document FNE de la DGI).
      empreinte: createHash("sha256").update(`facture fictive ${numeroFacture}`).digest("base64url"),
    },
  };
}
