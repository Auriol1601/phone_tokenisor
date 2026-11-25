/**
 * Opérations des adresses de testnet de l'éditeur (relais et bundler ; signataires de test de
 * la Safe) par `cast` et le keystore chiffré de Foundry : la clé privée ne transite jamais
 * par ce script. La clé de sponsoring n'en fait plus partie : elle est dans le coffre du
 * service de sponsoring (décision 0021).
 *
 * Appels asynchrones : un appel synchrone bloquerait la boucle d'événements de Node
 * pendant l'attente du reçu, et les connexions HTTP inactives fermées entre-temps par le
 * service seraient réutilisées mortes.
 */
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { getAddress, type Address, type Hex } from "viem";

const executerFichier = promisify(execFile);

export class Administrateur {
  private readonly cast: string;
  private readonly rpc: string;
  private readonly compte: string[];
  readonly adresse: Address;

  private constructor(cast: string, rpc: string, compte: string[], adresse: Address) {
    this.cast = cast;
    this.rpc = rpc;
    this.compte = compte;
    this.adresse = adresse;
  }

  /**
   * Ouvre un compte du keystore de Foundry : par défaut celui de l'éditeur (`COMPTE_FOUNDRY`,
   * `FICHIER_MDP`), sinon le compte nommé, avec `~/.foundry/<nom>.mdp` comme mot de passe.
   */
  static async ouvrir(rpc: string, nom?: string): Promise<Administrateur> {
    const cast = process.env.CAST ?? "cast";
    const compte = nom
      ? ["--account", nom, "--password-file", join(homedir(), ".foundry", `${nom}.mdp`)]
      : [
          "--account",
          process.env.COMPTE_FOUNDRY ?? "phonetok-sepolia",
          "--password-file",
          process.env.FICHIER_MDP ?? join(homedir(), ".foundry", "phonetok-sepolia.mdp"),
        ];
    const { stdout } = await executerFichier(cast, ["wallet", "address", ...compte]);
    return new Administrateur(cast, rpc, compte, getAddress(stdout.trim()));
  }

  private async executer(arguments_: string[]): Promise<string> {
    const { stdout } = await executerFichier(this.cast, arguments_, { maxBuffer: 16 * 1024 * 1024 });
    return stdout.trim();
  }

  /**
   * Envoie une transaction (données brutes et/ou valeur), attend son reçu, exige le succès.
   * Une panne réseau **avant la diffusion** (estimation du gaz, nonce, prix) est réessayée ;
   * jamais une erreur survenue après, pour ne pas envoyer deux fois.
   */
  async envoyer(vers: Address, donnees: Hex | null, valeurWei = 0n): Promise<Hex> {
    const arguments_ = [
      "send", vers, ...(donnees ? [donnees] : []),
      "--value", valeurWei.toString(), "--rpc-url", this.rpc, "--json", ...this.compte,
    ];
    let sortie = "";
    for (let essai = 1; ; essai++) {
      try {
        sortie = await this.executer(arguments_);
        break;
      } catch (e) {
        const message = String((e as { stderr?: string }).stderr ?? (e as Error).message);
        const avantDiffusion =
          /error sending request|timed out|connection/i.test(message) &&
          /estimate gas|nonce|gas price|fee|chain id/i.test(message);
        if (!avantDiffusion || essai >= 4) throw e;
        console.log(`  … nœud indisponible avant diffusion, nouvel essai (${essai}/3)`);
        await new Promise((r) => setTimeout(r, 3000 * essai));
      }
    }
    const recu = JSON.parse(sortie) as { transactionHash: Hex; status: string };
    if (recu.status !== "0x1" && recu.status !== "1") throw new Error(`transaction échouée : ${recu.transactionHash}`);
    return recu.transactionHash;
  }

  /** Signe un condensat tel quel (signature d'une transaction Safe) : r ‖ s ‖ v. */
  async signerCondensat(condensat: Hex): Promise<Hex> {
    return (await this.executer(["wallet", "sign", "--no-hash", condensat, ...this.compte])) as Hex;
  }
}
