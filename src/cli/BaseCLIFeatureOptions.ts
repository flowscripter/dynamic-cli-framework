import type ConfigFormat from "../service/configuration/format/ConfigFormat.ts";
import type { ScriptSourceReader } from "../service/script/ScriptSourceReader.ts";
import type { UpgradeLocationsConfig } from "../service/upgrade/UpgradeLocationsConfig.ts";
import type {
  NpmjsPluginRepositoryConfig,
  NpmPluginRepositoryConfig,
} from "@flowscripter/dynamic-plugin-framework";
import type {
  Command,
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
  readonly upgradeMessageLines?: (
    oldVersion: string,
    newVersion: string,
  ) => ReadonlyArray<string>;
  readonly pluginServiceEnabled?: boolean;
  readonly pluginServiceRemoteConfig?: NpmjsPluginRepositoryConfig;
  readonly pluginServiceLocalConfig?: NpmPluginRepositoryConfig;
  /**
   * Supplies the commands the plugin service adds, in place of the default `plugin` group command
   * with its `add`, `list`, `info`, `search`, `upgrade` and `remove` sub-commands. The exported
   * `PluginGroupCommand` and `Plugin*SubCommand` classes can be reused or extended.
   *
   * Only used when `pluginServiceEnabled` is `true`. Defaults to a factory returning a
   * `PluginGroupCommand`.
   */
  readonly pluginCommandsFactory?: () => ReadonlyArray<Command>;
  /**
   * Adds the `repl` command: an interactive session with the CLI's context as the global `cli`.
   * With the plugin service enabled, `await import("<package>")` resolves package names from
   * `pluginServiceLocalConfig.nodeModulesPath` (needs Bun 1.5.0 or later in a compiled executable).
   */
  readonly replCommandEnabled?: boolean;
  /**
   * Adds the `script` command, which runs a TypeScript or JavaScript file as one module, with the
   * same globals and package resolution as `repl`.
   */
  readonly scriptCommandEnabled?: boolean;
  /**
   * Reads the source named by the `script` command's location argument, with the help text of that
   * argument. Defaults to a reader of a file path, or `-` for stdin.
   */
  readonly scriptSourceReader?: {
    reader: ScriptSourceReader;
    locationDescription: string;
  };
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
