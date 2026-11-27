/**
 * Vérification d'une présentation par un tiers (acquéreur, forces de l'ordre), en lecture seule,
 * sur n'importe quel nœud et n'importe quelle passerelle IPFS, sans l'éditeur :
 *
 * 1. événement `Emis` du jeton : revendeur émetteur et CID inscrit ;
 * 2. enveloppe chiffrée (jointe ou lue sur IPFS) : ses octets redonnent ce CID ;
 * 3. l'empreinte en clair de l'enveloppe est celle du JWT de la présentation : c'est bien
 *    l'attestation inscrite à l'émission de ce jeton, et pas une autre du même revendeur ;
 * 4. clé du revendeur en vigueur à l'émission (événements `RevendeurAutorise`) ;
 * 5. signature ES256, émetteur `eip155:<chaîne>:<revendeur>`, type, divulgations.
 *
 * La possession du jeton se vérifie à part (décision 0012), avec dans le défi
 * `divulgation = condensatPresentation(présentation reçue)`.
 */
import type { Address, PublicClient } from "viem";
import { emetteur, jwtSigne, verifierAttestation, type AttestationRevelee } from "./attestation.ts";
import { cidBrut } from "./cid.ts";
import { empreinteEnveloppe, empreinteJwt } from "./enveloppe.ts";
import type { LecteurIpfs } from "./ipfs.ts";
import { cleRevendeurAEmission, emissionDuJeton, type Emission } from "./registre.ts";

export type PresentationVerifiee = { emission: Emission; attestation: AttestationRevelee };

export async function verifierPresentationJeton(p: {
  client: PublicClient;
  registre: Address;
  idJeton: bigint;
  presentation: string;
  /** Enveloppe jointe par le détenteur ; sinon lue sur IPFS. */
  enveloppe?: Uint8Array;
  ipfs?: LecteurIpfs;
  indiceBloc?: bigint;
}): Promise<PresentationVerifiee> {
  const emission = await emissionDuJeton(p.client, p.registre, p.idJeton, { indiceBloc: p.indiceBloc });
  let octets = p.enveloppe;
  if (!octets) {
    if (!p.ipfs) throw new Error("ni enveloppe jointe, ni accès IPFS");
    octets = await p.ipfs.lire(emission.cid);
  }
  if (cidBrut(octets) !== emission.cid) throw new Error("l'enveloppe ne correspond pas au CID inscrit à l'émission");
  if (empreinteEnveloppe(octets) !== empreinteJwt(jwtSigne(p.presentation))) {
    throw new Error("la présentation ne provient pas de l'attestation inscrite pour ce jeton");
  }
  const clePublique = await cleRevendeurAEmission(p.client, p.registre, emission);
  const attestation = await verifierAttestation(p.presentation, {
    clePublique,
    emetteur: emetteur(await p.client.getChainId(), emission.revendeur),
  });
  return { emission, attestation };
}
