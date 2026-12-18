import type ConfigFormat from "../service/configuration/format/ConfigFormat.ts";
import type { UpgradeLocationsConfig } from "../service/upgrade/UpgradeLocationsConfig.ts";
import type {
  NpmjsPluginRepositoryConfig,
  NpmPluginRepositoryConfig,
} from "@flowscripter/dynamic-plugin-framework";
import type {
  CommandRegistry,
  GlobalCommand,
  SubCommand,
} from "@flowscripter/dynamic-cli-framework-api";

export default interface BaseCLIFeatureOptions {
  readonly configFileSupportEnabled?: boolean;
  /**
   * The syntax of the configuration file. Defaults to JSON. YAML and TOML are available from the
   * `@flowscripter/dynamic-cli-framework/yaml` and `@flowscripter/dynamic-cli-framework/toml` entry points.
   */
  readonly configFormat?: ConfigFormat;
  readonly envVarsSupportEnabled?: boolean;
  readonly keyValueServiceEnabled?: boolean;
  readonly secretServiceEnabled?: boolean;
  readonly argumentPrompterServiceEnabled?: boolean;
  readonly completionServiceEnabled?: boolean;
  readonly imagePrinterServiceEnabled?: boolean;
  readonly spawnServiceEnabled?: boolean;
  readonly fetchServiceEnabled?: boolean;
  readonly upgradeServiceEnabled?: boolean;
  readonly upgradeLocationsConfig?: UpgradeLocationsConfig;
  /**
   * When an automatic upgrade on startup succeeds, run the upgraded executable with the same
   * arguments and end this run with its result, rather than continuing on the old version.
   */
  readonly restartAfterAutoUpgrade?: boolean;
  /**
   * Supplies extra lines to print after a successful upgrade, by the `upgrade` command or by an
   * automatic upgrade on startup. Each line is printed as given, followed by a newline, with no icon
   * and no styling, right after the `<name> upgraded (<old> -> <new>)` line and before any restart.
   * It isn't called when the CLI is up to date, the check or the upgrade fails, or the platform is
   * unsupported.
   *
   * Defaults to no extra lines.
   */
  readonly upgradeMessageLines?: (oldVersion: string, newVersion: string) => ReadonlyArray<string>;
  readonly pluginServiceEnabled?: boolean;
  readonly pluginServiceRemoteConfig?: NpmjsPluginRepositoryConfig;
  readonly pluginServiceLocalConfig?: NpmPluginRepositoryConfig;
  readonly validateAllCommands?: boolean;
  readonly promptingEnabled?: boolean;
  /**
   * Supplies the `help` commands of a multi-command CLI. The global command handles `help`, `--help`
   * and `-h`, and the sub-command prints the help for a command after a parse error. Both must be
   * named `help`. Extending `MultiCommandCliHelpSubCommand` and `MultiCommandCliHelpGlobalCommand`
   * keeps the default output and allows overriding how the help sections are built.
   *
   * Defaults to a factory returning those two classes. A single-command CLI doesn't use it.
   */
  readonly helpCommandsFactory?: (
    commandRegistry: CommandRegistry,
    includeEnvVars: boolean,
  ) => { subCommand: SubCommand; globalCommand: GlobalCommand };
}
