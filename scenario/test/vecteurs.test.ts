/**
 * Le portage TypeScript reproduit les calculs Solidity : contrôle sur des données déjà
 * publiées sur Arbitrum Sepolia (lecture seule, nœud public par défaut).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, describe, it } from "node:test";
import { createPublicClient, http, type Address, type Hex, type PublicClient } from "viem";
import { arbitrumSepolia } from "viem/chains";
import { condensat, verifier, type Defi } from "../src/preuve.ts";
import { ABI_MODULE_RECUPERATION, condensatRecuperation, MODULE_RECUPERATION_3_MINUTES } from "../src/recuperation.ts";
import {
  ABI_SIGNATAIRE_PARTAGE,
  adresse,
  codeProxy,
  messageSafe,
  verificateurs,
  WEBAUTHN_SHARED_SIGNER_021,
} from "../src/safe-passkey.ts";

const URL_NOEUD = process.env.ARBITRUM_SEPOLIA_RPC_URL ?? "https://sepolia-rollup.arbitrum.io/rpc";
const preuve = JSON.parse(
  readFileSync(new URL("../../contracts/deployments/preuve-possession-421614.json", import.meta.url), "utf8"),
) as Record<string, string | number>;

const defi: Defi = {
  idJeton: BigInt(preuve.idJeton),
  detenteur: preuve.detenteur as Address,
  nonce: preuve.nonce as Hex,
  echeance: BigInt(preuve.echeance),
  verificateur: String(preuve.verificateur),
  divulgation: preuve.divulgation as Hex,
};

describe("vecteurs Solidity / chaîne", () => {
  let client: PublicClient;
  before(() => {
    client = createPublicClient({ chain: arbitrumSepolia, transport: http(URL_NOEUD) });
  });

  it("adresse CREATE2 du compte 0x668f… recalculée depuis sa clé publique", async () => {
    const config = await client.readContract({
      address: WEBAUTHN_SHARED_SIGNER_021,
      abi: ABI_SIGNATAIRE_PARTAGE,
      functionName: "getConfiguration",
      args: [defi.detenteur],
    });
    assert.equal(config.verifiers, verificateurs());
    assert.equal(adresse(config, 0n, await codeProxy(client)), defi.detenteur);
  });

  it("condensat EIP-712 et SafeMessage identiques à ceux de Solidity", () => {
    const c = condensat(defi, preuve.registre as Address, Number(preuve.chainId));
    assert.equal(c, preuve.condensat);
    assert.equal(messageSafe(c, defi.detenteur, Number(preuve.chainId)), preuve.messageSafe);
  });

  it("viem vérifie la signature Solidity (ERC-1271) et refuse l'autre passkey", async () => {
    const commun = {
      address: defi.detenteur,
      domain: { name: "PhoneTok", version: "1", chainId: Number(preuve.chainId), verifyingContract: preuve.registre as Address },
      types: {
        PreuveDePossession: [
          { name: "idJeton", type: "uint256" },
          { name: "detenteur", type: "address" },
          { name: "nonce", type: "bytes32" },
          { name: "echeance", type: "uint64" },
          { name: "verificateur", type: "string" },
          { name: "divulgation", type: "bytes32" },
        ],
      },
      primaryType: "PreuveDePossession",
      message: defi,
    } as const;
    assert.equal(await client.verifyTypedData({ ...commun, signature: preuve.signature as Hex }), true);
    assert.equal(await client.verifyTypedData({ ...commun, signature: preuve.signatureAutrePasskey as Hex }), false);
  });

  it("vérificateur complet : défi échu refusé, même avec une signature valide", async () => {
    assert.equal(await verifier(client, preuve.registre as Address, defi, preuve.signature as Hex), "expire");
  });

  it("récupération (0015) : condensat des gardiens calculé hors chaîne = celui du module", async () => {
    const nouveaux: Address[] = ["0x00000000000000000000000000000000000000aa", "0x00000000000000000000000000000000000000bb"];
    const local = condensatRecuperation({
      module: MODULE_RECUPERATION_3_MINUTES,
      chaine: Number(preuve.chainId),
      compte: defi.detenteur,
      nouveaux,
      nonce: 7n,
    });
    const module = await client.readContract({
      address: MODULE_RECUPERATION_3_MINUTES,
      abi: ABI_MODULE_RECUPERATION,
      functionName: "getRecoveryHash",
      args: [defi.detenteur, nouveaux, 1n, 7n],
    });
    assert.equal(local, module);
  });

  it("récupération (0015) : les gardiens sont inscrits dans l'initialisation, l'adresse en dépend", async () => {
    const config = { x: 1n, y: 2n };
    const proxy = await codeProxy(client);
    const recuperation = { module: MODULE_RECUPERATION_3_MINUTES, gardiens: [defi.detenteur], seuil: 1 };
    assert.notEqual(adresse(config, 0n, proxy, recuperation), adresse(config, 0n, proxy));
    assert.notEqual(
      adresse(config, 0n, proxy, recuperation),
      adresse(config, 0n, proxy, { ...recuperation, gardiens: [preuve.registre as Address] }),
    );
  });
});
