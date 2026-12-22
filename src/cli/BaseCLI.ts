import type { CLI } from "@flowscripter/dynamic-cli-framework-api";
import type { RunResult } from "@flowscripter/dynamic-cli-framework-api";
import { RunState } from "@flowscripter/dynamic-cli-framework-api";
import getLogger from "../util/logger.ts";
import DefaultCommandRegistry from "../runtime/registry/DefaultCommandRegistry.ts";
import type { Command } from "@flowscripter/dynamic-cli-framework-api";
import DefaultServiceProviderRegistry from "../runtime/registry/DefaultServiceProviderRegistry.ts";
import DefaultContext from "../runtime/DefaultContext.ts";
import type { ServiceProvider } from "@flowscripter/dynamic-cli-framework-api";
import type { CLIConfig } from "@flowscripter/dynamic-cli-framework-api";
import type { SubCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { GlobalCommand } from "@flowscripter/dynamic-cli-framework-api";
import {
  SingleCommandCliHelpGlobalCommand,
  SingleCommandCliHelpSubCommand,
} from "../command/SingleCommandCliHelpCommand.ts";
import {
  MultiCommandCliHelpGlobalCommand,
  MultiCommandCliHelpSubCommand,
} from "../command/MultiCommandCliHelpCommand.ts";
import VersionCommand from "../command/VersionCommand.ts";
import UsageCommand from "../command/UsageCommand.ts";
import {
  isGlobalCommand,
  isGlobalModifierCommand,
  isGroupCommand,
  isSubCommand,
} from "../runtime/command/CommandTypeGuards.ts";
import CommandValidator from "../runtime/command/CommandValidator.ts";
import ShutdownServiceProvider from "../service/shutdown/ShutdownServiceProvider.ts";
import StartupServiceProvider from "../service/startup/StartupServiceProvider.ts";
import type { StartupTask } from "@flowscripter/dynamic-cli-framework-api";
import { shutdownState } from "../service/shutdown/ShutdownState.ts";
import jsonFormat from "../service/configuration/format/JsonConfigFormat.ts";
import ConfigurationServiceProvider from "../service/configuration/ConfigurationServiceProvider.ts";
import KeyValueServiceProvider from "../service/configuration/KeyValueServiceProvider.ts";
import PrinterServiceProvider from "../service/printer/PrinterServiceProvider.ts";
import TableGeneratorServiceProvider from "../service/tableGenerator/TableGeneratorServiceProvider.ts";
import { run } from "../runtime/runner.ts";
import { awaitBackgroundTasks } from "../runtime/lifecycle/BackgroundTasks.ts";
import { printRuntimeError } from "../util/runnerHelper.ts";

import { WritableStream } from "node:stream/web";
import type Terminal from "../terminal/Terminal.ts";
import type { PrinterService } from "@flowscripter/dynamic-cli-framework-api";
import DefaultPrinterService from "../service/printer/DefaultPrinterService.ts";
import type Styler from "../terminal/Styler.ts";
import { detectDarkBackground } from "../terminal/BackgroundDetector.ts";
import type KeyReader from "../terminal/KeyReader.ts";
import type BaseCLIFeatureOptions from "./BaseCLIFeatureOptions.ts";
import DefaultPrompterService, {
  DEFAULT_PROMPTER_CONFIG,
} from "../service/prompter/DefaultPrompterService.ts";
import PrompterServiceProvider from "../service/prompter/PrompterServiceProvider.ts";
import DefaultArgumentPrompterService from "../service/argumentPrompter/DefaultArgumentPrompterService.ts";
import ArgumentPrompterServiceProvider from "../service/argumentPrompter/ArgumentPrompterServiceProvider.ts";
import DefaultCompletionService from "../service/completion/DefaultCompletionService.ts";
import CompletionServiceProvider from "../service/completion/CompletionServiceProvider.ts";
import ImagePrinterServiceProvider from "../service/imagePrinter/ImagePrinterServiceProvider.ts";
import SpawnServiceProvider from "../service/spawn/SpawnServiceProvider.ts";
import FetchServiceProvider from "../service/fetch/FetchServiceProvider.ts";
import UpgradeServiceProvider, {
  createAutoUpgradeStartupTask,
  createUpgradeCheckStartupTask,
} from "../service/upgrade/UpgradeServiceProvider.ts";
import PluginServiceProvider from "../service/plugin/PluginServiceProvider.ts";
import { PluginGroupCommand } from "../service/plugin/command/PluginGroupCommand.ts";
import ReplSubCommand from "../service/script/ReplSubCommand.ts";
import ScriptSubCommand from "../service/script/ScriptSubCommand.ts";
import { registerInstallDirResolver } from "../service/script/installDirResolver.ts";
import {
  ARGUMENT_PROMPTER_SERVICE_PRIORITY,
  AUTO_UPGRADE_STARTUP_TASK_PRIORITY,
  COMPLETION_SERVICE_PRIORITY,
  CONFIGURATION_SERVICE_PRIORITY,
  FETCH_SERVICE_PRIORITY,
  IMAGE_PRINTER_SERVICE_PRIORITY,
  KEY_VALUE_SERVICE_PRIORITY,
  PLUGIN_SERVICE_PRIORITY,
  PRINTER_SERVICE_PRIORITY,
  PROMPTER_SERVICE_PRIORITY,
  SHUTDOWN_SERVICE_PRIORITY,
  SPAWN_SERVICE_PRIORITY,
  STARTUP_SERVICE_PRIORITY,
  TABLE_GENERATOR_SERVICE_PRIORITY,
  UPGRADE_CHECK_STARTUP_TASK_PRIORITY,
  UPGRADE_SERVICE_PRIORITY,
} from "../runtime/lifecycle/priorities.ts";
const logger = getLogger("BaseCLI");

/**
 * Base implementation of a {@link CLI}.
 *
 * By default the following service providers are added:
 *
 * * {@link ShutdownServiceProvider}
 * * {@link PrinterServiceProvider}
 * * {@link ConfigurationServiceProvider}
 * * {@link TableGeneratorServiceProvider}
 *
 * NOTE: The `ConfigurationServiceProvider` will not be added if the required `allow-read` and `allow-write`
 * permissions are not granted. It can also be excluded if desired via a constructor argument.
 *
 * Optionally enabled via {@link BaseCLIFeatureOptions}:
 *
 * * {@link ImagePrinterServiceProvider}
 * * {@link SpawnServiceProvider}
 * * {@link FetchServiceProvider}
 * * {@link CompletionServiceProvider}
 * * {@link UpgradeServiceProvider}
 * * {@link PluginServiceProvider}
 *
 * Enabling the plugin service also registers {@link SpawnServiceProvider}, as plugin installation
 * spawns the package manager via the spawn service.
 *
 * `keyReader` is optional. If omitted, or if the stderr {@link Terminal} is not a TTY, prompting is
 * unavailable: {@link PrompterServiceProvider} (and {@link ArgumentPrompterServiceProvider}, if
 * enabled) are simply not registered. If `promptingEnabled` is `true` in that situation, {@link run}
 * throws rather than failing later inside a prompt. Similarly {@link ImagePrinterServiceProvider} is
 * only registered if the stdout {@link Terminal} is a TTY.
 *
 * By default the following commands are added:
 *
 * * {@link SingleCommandCliHelpSubCommand} or {@link MultiCommandCliHelpSubCommand}
 * * {@link SingleCommandCliHelpGlobalCommand} or {@link MultiCommandCliHelpGlobalCommand}
 *
 * A multi-command CLI can supply its own help commands via the `helpCommandsFactory` option.
 * * commands provided by the {@link ConfigurationServiceProvider}.
 * * commands provided by the {@link PrinterServiceProvider}.
 */
export default class BaseCLI implements CLI {
  readonly #cliConfig: CLIConfig;
  readonly #options: Required<
    Omit<BaseCLIFeatureOptions, "scriptSourceReader">
  > &
    Pick<BaseCLIFeatureOptions, "scriptSourceReader">;
  readonly #keyReader: KeyReader | undefined;
  readonly #stderrTerminal: Terminal;
  readonly #addedNonModifierCommands: Array<Command>;
  readonly #serviceProviderRegistry: DefaultServiceProviderRegistry;
  readonly #commandRegistry: DefaultCommandRegistry;
  readonly #context: DefaultContext;
  readonly #printerService: PrinterService;
  readonly #stdoutTerminal: Terminal;
  readonly #startupServiceProvider: StartupServiceProvider;

  constructor(
    cliConfig: CLIConfig,
    stdoutWritableStream: WritableStream,
    stderrWritableStream: WritableStream,
    stdoutIsColor: boolean,
    stderrIsColor: boolean,
    stdoutTerminal: Terminal,
    stderrTerminal: Terminal,
    styler: Styler,
    keyReader: KeyReader | undefined,
    options?: BaseCLIFeatureOptions,
  ) {
    if (cliConfig.name.length === 0) {
      throw new Error("Invalid empty CLI name provided");
    }
    if (cliConfig.name[0]!.match(/[0-9\-_]/)) {
      throw new Error(
        `Invalid CLI name starting with a digit or dash provided: '${cliConfig.name}'`,
      );
    }
    if (
      cliConfig.description !== undefined &&
      cliConfig.description.length === 0
    ) {
      throw new Error("Invalid empty CLI description provided");
    }
    if (cliConfig.version !== undefined && cliConfig.version.length === 0) {
      throw new Error("Invalid empty CLI version provided");
    }
    this.#cliConfig = cliConfig;
    this.#options = {
      configFormat: jsonFormat,
      configFileSupportEnabled: false,
      envVarsSupportEnabled: false,
      keyValueServiceEnabled: false,
      secretServiceEnabled: false,
      argumentPrompterServiceEnabled: false,
      completionServiceEnabled: false,
      imagePrinterServiceEnabled: false,
      spawnServiceEnabled: false,
      fetchServiceEnabled: false,
      upgradeServiceEnabled: false,
      upgradeLocationsConfig: { supportedPlatforms: [] },
      restartAfterAutoUpgrade: false,
      upgradeMessageLines: () => [],
      pluginServiceEnabled: false,
      pluginServiceRemoteConfig: {
        name: "",
        registryUrl: "",
        packageJsonNamespace: "",
      },
      pluginServiceLocalConfig: {
        nodeModulesPath: "",
        packageJsonNamespace: "",
      },
      pluginCommandsFactory: () => [new PluginGroupCommand()],
      replCommandEnabled: false,
      scriptCommandEnabled: false,
      validateAllCommands: false,
      promptingEnabled: true,
      helpCommandsFactory: (commandRegistry, includeEnvVars) => ({
        subCommand: new MultiCommandCliHelpSubCommand(
          includeEnvVars,
          commandRegistry,
        ),
        globalCommand: new MultiCommandCliHelpGlobalCommand(
          includeEnvVars,
          commandRegistry,
        ),
      }),
      ...options,
    };
    this.#keyReader = keyReader;
    this.#stderrTerminal = stderrTerminal;
    this.#addedNonModifierCommands = [];

    let commandValidator: CommandValidator | undefined;
    if (this.#options.validateAllCommands) {
      commandValidator = new CommandValidator(this.#cliConfig);
    }

    // create a service provider registry
    this.#serviceProviderRegistry = new DefaultServiceProviderRegistry();

    // create a command registry
    this.#commandRegistry = new DefaultCommandRegistry([], commandValidator);

    // create a context
    this.#context = new DefaultContext(this.#cliConfig, {
      stdin: keyReader !== undefined,
      stdout: stdoutTerminal.isTty(),
      stderr: stderrTerminal.isTty(),
    });

    this.#startupServiceProvider = new StartupServiceProvider(
      STARTUP_SERVICE_PRIORITY,
    );

    this.#stdoutTerminal = stdoutTerminal;
    this.#printerService = new DefaultPrinterService(
      stdoutWritableStream,
      stderrWritableStream,
      stdoutIsColor,
      stderrIsColor,
      stdoutTerminal,
      stderrTerminal,
      styler,
    );
  }

  /**
   * Add a {@link ServiceProvider} to the CLI's {@link ServiceProviderRegistry}.
   *
   * This will register the {@link ServiceProvider}, add any provided services to the {@link Context} and register
   * any provided {@link Command} instances.
   *
   * @param serviceProvider the {@link ServiceProvider} to add.
   */
  public addServiceProvider(serviceProvider: ServiceProvider) {
    this.#serviceProviderRegistry.addServiceProvider(serviceProvider);
  }

  /**
   * Add a {@link Command} to the CLI's {@link CommandRegistry}.
   *
   * If only one non-modifier {@link Command} is added, the CLI will operate as a single command CLI and the provided
   * command will be set as a default command. If more than one command is added, the CLI will operate as a
   * multi-command CLI. In this case the default command will be set to a help command.
   *
   * @param command the {@link Command} to add.
   */
  /**
   * Register a {@link StartupTask} to run once during CLI startup, in priority order alongside
   * every registered {@link ServiceProvider}'s `initService()` call.
   *
   * @param task the {@link StartupTask} to register.
   */
  public addStartupTask(task: StartupTask) {
    this.#startupServiceProvider.startupService.registerTask(task);
  }

  public addCommand(command: Command) {
    if (!isGlobalModifierCommand(command)) {
      // store the command locally to help determine if this CLI will be a single or multi-command CLI
      this.#addedNonModifierCommands.push(command);
    }

    // register the command
    this.#commandRegistry.addCommand(command);
  }

  async run(args: ReadonlyArray<string>): Promise<RunResult> {
    if (this.#addedNonModifierCommands.length === 0) {
      throw new Error(
        "No non-modifier commands added to the CLI, nothing to run!",
      );
    }

    if (
      this.#addedNonModifierCommands.length === 1 &&
      !isSubCommand(this.#addedNonModifierCommands[0]!) &&
      !isGlobalCommand(this.#addedNonModifierCommands[0]!) &&
      !isGroupCommand(this.#addedNonModifierCommands[0]!)
    ) {
      throw new Error(
        "If only one command is added, it must be a global command, sub-command, or group command!",
      );
    }

    // create and add core services
    this.addServiceProvider(
      new ShutdownServiceProvider(SHUTDOWN_SERVICE_PRIORITY),
    );
    this.addServiceProvider(this.#startupServiceProvider);
    const canPrompt = this.#context.isTty.stdin && this.#context.isTty.stderr;

    this.addServiceProvider(
      new PrinterServiceProvider(
        PRINTER_SERVICE_PRIORITY,
        this.#printerService,
        canPrompt && this.#keyReader !== undefined
          ? () => detectDarkBackground(this.#keyReader!, this.#stderrTerminal)
          : undefined,
      ),
    );
    this.addServiceProvider(
      new TableGeneratorServiceProvider(TABLE_GENERATOR_SERVICE_PRIORITY),
    );

    if (this.#options.promptingEnabled && !canPrompt) {
      throw new Error(
        "promptingEnabled requires a keyReader and a TTY stderr terminal",
      );
    }

    let prompterService: DefaultPrompterService | undefined;
    if (canPrompt) {
      prompterService = new DefaultPrompterService(
        DEFAULT_PROMPTER_CONFIG,
        this.#stderrTerminal,
        this.#keyReader!,
        this.#printerService,
      );
      prompterService.promptEnabled = this.#options.promptingEnabled;
      this.addServiceProvider(
        new PrompterServiceProvider(PROMPTER_SERVICE_PRIORITY, prompterService),
      );
    } else {
      logger.debug(
        () =>
          `Skipping PrompterServiceProvider: keyReader present: ${
            this.#keyReader !== undefined
          }, stderr isTty: ${this.#stderrTerminal.isTty()}`,
      );
    }

    if (this.#options.argumentPrompterServiceEnabled) {
      if (prompterService !== undefined) {
        const argumentPrompterService = new DefaultArgumentPrompterService(
          prompterService,
        );
        this.addServiceProvider(
          new ArgumentPrompterServiceProvider(
            ARGUMENT_PROMPTER_SERVICE_PRIORITY,
            argumentPrompterService,
          ),
        );
      } else {
        logger.debug(
          "Skipping ArgumentPrompterServiceProvider: argumentPrompterServiceEnabled is true but prompting is unavailable",
        );
      }
    }

    if (this.#options.imagePrinterServiceEnabled) {
      if (this.#stdoutTerminal.isTty()) {
        this.addServiceProvider(
          new ImagePrinterServiceProvider(
            IMAGE_PRINTER_SERVICE_PRIORITY,
            this.#stdoutTerminal,
          ),
        );
      } else {
        logger.debug(
          "Skipping ImagePrinterServiceProvider: imagePrinterServiceEnabled is true but stdout is not a TTY",
        );
      }
    }

    // The plugin service routes package manager output through SpawnService so that it is
    // quoted, marked and cleared on success; enabling plugins therefore also enables spawning.
    if (
      this.#options.spawnServiceEnabled ||
      this.#options.pluginServiceEnabled
    ) {
      this.addServiceProvider(new SpawnServiceProvider(SPAWN_SERVICE_PRIORITY));
    }

    if (this.#options.fetchServiceEnabled) {
      this.addServiceProvider(new FetchServiceProvider(FETCH_SERVICE_PRIORITY));
    }

    if (this.#options.completionServiceEnabled) {
      const completionService = new DefaultCompletionService();
      this.addServiceProvider(
        new CompletionServiceProvider(
          COMPLETION_SERVICE_PRIORITY,
          completionService,
          this.#commandRegistry,
        ),
      );
    }

    let upgradeServiceProvider: UpgradeServiceProvider | undefined;
    if (this.#options.upgradeServiceEnabled) {
      upgradeServiceProvider = new UpgradeServiceProvider(
        UPGRADE_SERVICE_PRIORITY,
        this.#options.upgradeLocationsConfig,
        this.#options.restartAfterAutoUpgrade,
        this.#options.upgradeMessageLines,
      );
      upgradeServiceProvider.setRestartArgs(args);
      this.addServiceProvider(upgradeServiceProvider);
    }

    if (this.#options.pluginServiceEnabled) {
      this.addServiceProvider(
        new PluginServiceProvider(
          PLUGIN_SERVICE_PRIORITY,
          this.#options.pluginServiceRemoteConfig,
          this.#options.pluginServiceLocalConfig,
          this.#commandRegistry,
          this.#serviceProviderRegistry,
          {},
          {},
          this.#options.pluginCommandsFactory,
        ),
      );
    }

    if (
      this.#options.replCommandEnabled ||
      this.#options.scriptCommandEnabled
    ) {
      if (this.#options.pluginServiceEnabled) {
        registerInstallDirResolver(
          this.#options.pluginServiceLocalConfig.nodeModulesPath,
        );
      }
      if (this.#options.replCommandEnabled) {
        this.#commandRegistry.addCommand(new ReplSubCommand());
      }
      if (this.#options.scriptCommandEnabled) {
        const custom = this.#options.scriptSourceReader;
        this.#commandRegistry.addCommand(
          custom === undefined
            ? new ScriptSubCommand()
            : new ScriptSubCommand(custom.reader, custom.locationDescription),
        );
      }
    }

    const configurationServiceProvider = new ConfigurationServiceProvider(
      CONFIGURATION_SERVICE_PRIORITY,
      this.#options.envVarsSupportEnabled,
      this.#options.configFileSupportEnabled,
      this.#options.secretServiceEnabled,
      this.#options.configFormat,
      this.#commandRegistry,
    );
    this.addServiceProvider(configurationServiceProvider);
    const keyValueServiceProvider = new KeyValueServiceProvider(
      KEY_VALUE_SERVICE_PRIORITY,
      configurationServiceProvider,
      this.#options.keyValueServiceEnabled,
      this.#options.secretServiceEnabled,
    );
    this.addServiceProvider(keyValueServiceProvider);

    for (const serviceProvider of this.#serviceProviderRegistry.getServiceProviders()) {
      const serviceInfo = await serviceProvider.getServiceInfo(this.#cliConfig);

      if (serviceInfo.service) {
        this.#context.addServiceInstance(
          serviceProvider.serviceId,
          serviceInfo.service,
        );
      }

      serviceInfo.commands.forEach((command) => {
        this.#commandRegistry.addCommand(command, serviceProvider.serviceId);
      });
    }

    if (upgradeServiceProvider?.upgradeService) {
      this.addStartupTask(
        createUpgradeCheckStartupTask(
          upgradeServiceProvider.upgradeService,
          UPGRADE_CHECK_STARTUP_TASK_PRIORITY,
        ),
      );
      this.addStartupTask(
        createAutoUpgradeStartupTask(
          upgradeServiceProvider,
          AUTO_UPGRADE_STARTUP_TASK_PRIORITY,
        ),
      );
    }

    // directly-registered StartupTasks (e.g. the banner task) aren't backed by a ServiceProvider,
    // so their modifierCommands need to be added to the command registry here instead, keyed by
    // the task's own ID.
    for (const task of this.#startupServiceProvider.startupService.getTasks()) {
      (task.modifierCommands ?? []).forEach((command) => {
        this.#commandRegistry.addCommand(command, task.id);
      });
    }

    logger.debug(() => `Running with args: ${args.join(" ")}`);

    let helpSubCommand: SubCommand | undefined;
    let helpGlobalCommand: GlobalCommand | undefined;
    let defaultCommand: Command | undefined;

    try {
      // setup help commands and default command based on the number of commands explicitly added via {@link addCommand)
      if (
        this.#addedNonModifierCommands.length === 1 &&
        !isGroupCommand(this.#addedNonModifierCommands[0]!)
      ) {
        // a single-command CLI
        defaultCommand = this.#addedNonModifierCommands[0];
        helpSubCommand = new SingleCommandCliHelpSubCommand(
          this.#options.envVarsSupportEnabled,
          defaultCommand as SubCommand,
          this.#commandRegistry,
        );
        helpGlobalCommand = new SingleCommandCliHelpGlobalCommand(
          this.#options.envVarsSupportEnabled,
          defaultCommand as SubCommand,
          this.#commandRegistry,
        );
      } else {
        // a multi-command CLI
        const helpCommands = this.#options.helpCommandsFactory(
          this.#commandRegistry,
          this.#options.envVarsSupportEnabled,
        );
        helpSubCommand = helpCommands.subCommand;
        helpGlobalCommand = helpCommands.globalCommand;
      }

      // register the help commands
      this.#commandRegistry.addCommand(helpSubCommand);
      this.#commandRegistry.addCommand(helpGlobalCommand);

      // register the version command
      this.#commandRegistry.addCommand(new VersionCommand());

      // run...
      const runResult = await run(
        args,
        this.#commandRegistry,
        this.#serviceProviderRegistry,
        configurationServiceProvider,
        keyValueServiceProvider,
        this.#context,
        defaultCommand,
        this.#startupServiceProvider.startupService,
      );
      // a startup task ended the run, having already handled its outcome itself
      if (runResult.exitRequested) {
        return { runState: runResult.runState };
      }
      // then handle the result...
      if (runResult.runState === RunState.NO_COMMAND) {
        // print usage
        await new UsageCommand(helpGlobalCommand).execute(this.#context);
      } else if (runResult.runState === RunState.PARSE_ERROR) {
        if (
          runResult.command !== undefined &&
          (isSubCommand(runResult.command) ||
            isGlobalCommand(runResult.command))
        ) {
          // print help on specific command
          await helpSubCommand.execute(this.#context, {
            command: runResult.command!.name,
          });
        } else {
          // print usage
          await new UsageCommand(helpGlobalCommand).execute(this.#context);
        }
      }
      return runResult;
    } catch (error) {
      if (
        shutdownState.shutdownRequested ||
        (error as Error).message === "Interrupted"
      ) {
        return { runState: RunState.INTERRUPTED };
      }
      await printRuntimeError(this.#context, error as Error);
      return {
        runState: RunState.RUNTIME_ERROR,
        error: error as Error,
      };
    } finally {
      await awaitBackgroundTasks();
      await ShutdownServiceProvider.shutdown();
    }
  }
}
