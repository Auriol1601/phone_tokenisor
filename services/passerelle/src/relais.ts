/**
 * Transactions de récupération relayées par la passerelle (décisions 0015 et 0024 § 4).
 *
 * Ces transactions ne passent pas par le point d'entrée : le paymaster reste limité au
 * registre (0007). L'adresse de relais les paie **sans remboursement**. La passerelle n'en
 * relaie donc qu'une **liste fermée**, qui suffit à la récupération par gardiens :
 *
 * | Cible | Appel | Compte concerné |
 * |---|---|---|
 * | module de récupération Candide | `multiConfirmRecovery`, `finalizeRecovery` | le compte récupéré |
 * | compte Safe | `execTransaction` vers le module, sans valeur ni remboursement : `cancelRecovery`, gestion des gardiens | ce compte |
 * | fabrique Safe v1.4.1 | `createProxyWithNonce` du singleton SafeL2, initialisé par `setup` | le compte créé |
 * | fabrique des signataires WebAuthn v0.2.1 | `createSigner` | le signataire créé |
 *
 * Tous ces appels sont **sans permission** : n'importe qui peut les soumettre, et le
 * contrat vérifie lui-même les signatures des gardiens ou du propriétaire. La passerelle ne
 * décide de rien : sans elle, tout relais ou le compte lui-même fait le même travail
 * (art. 7 règle 3).
 */
import { type Address, decodeFunctionData, getAddress, type Hex, isAddressEqual, parseAbi, size, slice, toFunctionSelector, zeroAddress } from "viem";

/** Contrats tiers audités, mêmes adresses sur toutes les chaînes (0007, 0015). */
export const FABRIQUE_SAFE_141: Address = "0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67";
export const SINGLETON_SAFE_L2_141: Address = "0x29fcB43b46531BcA003ddC8FCB67FFE91900C762";
export const FABRIQUE_SIGNATAIRES_021: Address = "0x1d31F259eE307358a26dFb23EB365939E8641195";
/** Module de récupération sociale Candide v0.2.0 : délais de garde de 3 jours, 7 jours, et 3 minutes (essais). */
export const MODULES_RECUPERATION_PAR_DEFAUT: Address[] = [
  "0x00480F5ecC008995469fA7e12c70Ef3DC9FEe7fD",
  "0xEaC444E2F28469E641215F129874Aff8294cAfE0",
  "0x4dF6081A82E07A7cD99aEf91C72d12a5138e468B",
];

const ABI_MODULE = parseAbi([
  "function multiConfirmRecovery(address wallet, address[] newOwners, uint256 newThreshold, uint256 nonce, (address signer, bytes signature)[] signatures, bool execute)",
  "function finalizeRecovery(address wallet)",
]);
/** Appels du propriétaire sur le module, par une transaction Safe signée par sa passkey. */
const ABI_MODULE_PROPRIETAIRE = parseAbi([
  "function cancelRecovery()",
  "function addGuardianWithThreshold(address guardian, uint256 threshold)",
  "function revokeGuardianWithThreshold(address prevGuardian, address guardian, uint256 threshold)",
  "function changeThreshold(uint256 threshold)",
]);
const ABI_SAFE = parseAbi([
  "function execTransaction(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, bytes signatures) payable returns (bool)",
  "function setup(address[] owners, uint256 threshold, address to, bytes data, address fallbackHandler, address paymentToken, uint256 payment, address paymentReceiver)",
]);
const ABI_FABRIQUE_SAFE = parseAbi([
  "function createProxyWithNonce(address singleton, bytes initializer, uint256 saltNonce) returns (address proxy)",
]);
const ABI_FABRIQUE_SIGNATAIRES = parseAbi(["function createSigner(uint256 x, uint256 y, uint176 verifiers) returns (address)"]);

const SETUP = toFunctionSelector("setup(address[],uint256,address,bytes,address,address,uint256,address)");

export interface ContexteRelais {
  modules: Address[];
}

/**
 * `compte` : le compte au titre duquel la transaction compte dans les quotas. `"retour"` :
 * le compte est l'adresse que rend l'appel (compte ou signataire créé), lue en simulation.
 */
export type AnalyseRelais =
  | { ok: true; fonction: string; compte: Address | "retour" }
  | { ok: false; code: number; erreur: string };

const refus = (erreur: string, code = 422): AnalyseRelais => ({ ok: false, code, erreur });

/** Analyse une transaction à relayer : seuls les appels de la liste fermée passent. */
export function analyserRelais(vers: Address, donnees: Hex, ctx: ContexteRelais): AnalyseRelais {
  if (size(donnees) < 4) return refus("données d'appel absentes", 400);
  const module = ctx.modules.find((m) => isAddressEqual(m, vers));
  try {
    if (module) {
      const appel = decodeFunctionData({ abi: ABI_MODULE, data: donnees });
      const compte = getAddress(appel.args[0]);
      return { ok: true, fonction: appel.functionName, compte };
    }
    if (isAddressEqual(vers, FABRIQUE_SAFE_141)) {
      const appel = decodeFunctionData({ abi: ABI_FABRIQUE_SAFE, data: donnees });
      const [singleton, initialiseur] = appel.args;
      if (!isAddressEqual(singleton, SINGLETON_SAFE_L2_141)) return refus("fabrique Safe : seul le singleton SafeL2 v1.4.1 est accepté");
      if (size(initialiseur) < 4 || slice(initialiseur, 0, 4) !== SETUP) return refus("fabrique Safe : initialisation par setup() attendue");
      return { ok: true, fonction: "createProxyWithNonce", compte: "retour" };
    }
    if (isAddressEqual(vers, FABRIQUE_SIGNATAIRES_021)) {
      decodeFunctionData({ abi: ABI_FABRIQUE_SIGNATAIRES, data: donnees });
      return { ok: true, fonction: "createSigner", compte: "retour" };
    }
  } catch {
    return refus("appel non relayé par la passerelle (fonction inconnue pour cette cible)");
  }
  // Sinon, la cible doit être un compte Safe qui appelle un module de récupération.
  let appel;
  try {
    appel = decodeFunctionData({ abi: ABI_SAFE, data: donnees });
  } catch {
    return refus("appel non relayé par la passerelle : seules les transactions de récupération le sont (décision 0024)");
  }
  if (appel.functionName !== "execTransaction") return refus("appel non relayé par la passerelle");
  const [to, value, interne, operation, safeTxGas, baseGas, gasPrice, gasToken, refundReceiver] = appel.args;
  if (!ctx.modules.some((m) => isAddressEqual(m, to))) return refus("transaction Safe : seule une transaction vers le module de récupération est relayée");
  if (value !== 0n) return refus("transaction Safe : envoi d'ETH refusé");
  if (operation !== 0) return refus("transaction Safe : appel délégué refusé");
  if (safeTxGas !== 0n || baseGas !== 0n || gasPrice !== 0n || !isAddressEqual(gasToken, zeroAddress) || !isAddressEqual(refundReceiver, zeroAddress)) {
    return refus("transaction Safe : remboursement refusé (le relais paie sans remboursement)");
  }
  try {
    const appelModule = decodeFunctionData({ abi: ABI_MODULE_PROPRIETAIRE, data: interne });
    return { ok: true, fonction: `execTransaction→${appelModule.functionName}`, compte: getAddress(vers) };
  } catch {
    return refus("transaction Safe : appel du module non prévu (annulation ou gestion des gardiens seulement)");
  }
}
