import type {
  ServiceInfo,
  ServiceProvider,
} from "@flowscripter/dynamic-cli-framework-api";
import type { Context } from "@flowscripter/dynamic-cli-framework-api";
import type { CLIConfig } from "@flowscripter/dynamic-cli-framework-api";
import type {
  PrinterService,
  SpawnService,
} from "@flowscripter/dynamic-cli-framework-api";
import {
  PRINTER_SERVICE_ID,
  SPAWN_SERVICE_ID,
} from "@flowscripter/dynamic-cli-framework-api";
import type { FetchService } from "@flowscripter/dynamic-cli-framework-api";
import { FETCH_SERVICE_ID } from "@flowscripter/dynamic-cli-framework-api";
import { KEY_VALUE_SERVICE_ID } from "@flowscripter/dynamic-cli-framework-api";
import type { KeyValueService } from "@flowscripter/dynamic-cli-framework-api";
import { DYNAMIC_CLI_FRAMEWORK_COMMAND_FACTORY_EXTENSION_POINT } from "@flowscripter/dynamic-cli-framework-api";
import { DYNAMIC_CLI_FRAMEWORK_SERVICE_PROVIDER_FACTORY_EXTENSION_POINT } from "@flowscripter/dynamic-cli-framework-api";
import type {
  Command,
  CommandFactory,
} from "@flowscripter/dynamic-cli-framework-api";
import type { ServiceProviderFactory } from "@flowscripter/dynamic-cli-framework-api";
import type {
  NpmjsPluginRepositoryConfig,
  NpmPluginRepositoryConfig,
  SpawnCapable,
} from "@flowscripter/dynamic-plugin-framework";
import { PLUGIN_SERVICE_ID } from "@flowscripter/dynamic-cli-framework-api";
import DefaultPluginService from "./DefaultPluginService.ts";
import { PluginGroupCommand } from "./command/PluginGroupCommand.ts";
import SpawnInterfaceAdapter, {
  type SpawnInterfaceAdapterOptions,
} from "./SpawnInterfaceAdapter.ts";
import FetchInterfaceAdapter, {
  type FetchInterfaceAdapterOptions,
} from "./FetchInterfaceAdapter.ts";
import DefaultCommandRegistry from "../../runtime/registry/DefaultCommandRegistry.ts";
import DefaultServiceProviderRegistry from "../../runtime/registry/DefaultServiceProviderRegistry.ts";
import type DefaultContext from "../../runtime/DefaultContext.ts";
import getLogger from "../../util/logger.ts";

const logger = getLogger("PluginServiceProvider");

/**
 * Extension handles from the plugin manager have the form `<repositoryIndex>:<pluginId>:<extensionId>`.
 */
function getPluginIdFromExtensionHandle(extensionHandle: string): string {
  return extensionHandle.slice(
    extensionHandle.indexOf(":") + 1,
    extensionHandle.lastIndexOf(":"),
  );
}

export default class PluginServiceProvider implements ServiceProvider {
  readonly serviceId = PLUGIN_SERVICE_ID;
  readonly servicePriority: number;
  readonly #remoteConfig: NpmjsPluginRepositoryConfig;
  readonly #localConfig: NpmPluginRepositoryConfig;
  readonly #commandRegistry: DefaultCommandRegistry;
  readonly #serviceProviderRegistry: DefaultServiceProviderRegistry;
  readonly #spawnInterfaceAdapterOptions: SpawnInterfaceAdapterOptions;
  readonly #fetchInterfaceAdapterOptions: FetchInterfaceAdapterOptions;
  readonly #pluginCommandsFactory: () => ReadonlyArray<Command>;
  readonly #loadedExtensionHandles = new Set<string>();
  #pluginService: DefaultPluginService | undefined;
  #cliConfig: CLIConfig | undefined;
  #context: Context | undefined;

  constructor(
    servicePriority: number,
    remoteConfig: NpmjsPluginRepositoryConfig,
    localConfig: NpmPluginRepositoryConfig,
    commandRegistry: DefaultCommandRegistry,
    serviceProviderRegistry: DefaultServiceProviderRegistry,
    spawnInterfaceAdapterOptions: SpawnInterfaceAdapterOptions = {},
    fetchInterfaceAdapterOptions: FetchInterfaceAdapterOptions = {},
    pluginCommandsFactory: () => ReadonlyArray<Command> = () => [
      new PluginGroupCommand(),
    ],
  ) {
    this.servicePriority = servicePriority;
    this.#remoteConfig = remoteConfig;
    this.#localConfig = localConfig;
    this.#commandRegistry = commandRegistry;
    this.#serviceProviderRegistry = serviceProviderRegistry;
    this.#spawnInterfaceAdapterOptions = spawnInterfaceAdapterOptions;
    this.#fetchInterfaceAdapterOptions = fetchInterfaceAdapterOptions;
    this.#pluginCommandsFactory = pluginCommandsFactory;
  }

  async getServiceInfo(cliConfig: CLIConfig): Promise<ServiceInfo> {
    this.#cliConfig = cliConfig;
    this.#pluginService = new DefaultPluginService(
      this.#remoteConfig,
      this.#localConfig,
      () => this.#refresh(),
    );
    return {
      service: this.#pluginService,
      commands: this.#pluginCommandsFactory(),
    };
  }

  async initService(context: Context): Promise<void> {
    const pluginService = this.#pluginService!;

    if (context.doesServiceExist(KEY_VALUE_SERVICE_ID)) {
      const keyValueService = context.getServiceById(
        KEY_VALUE_SERVICE_ID,
      ) as KeyValueService;
      await pluginService.applyKeyValueOverrides(keyValueService);
    }

    const pluginManager = pluginService.pluginManager;

    if (!context.doesServiceExist(SPAWN_SERVICE_ID)) {
      logger.debug(
        "SpawnService not available, plugin manager will spawn processes directly",
      );
    } else if (!("setSpawn" in pluginManager)) {
      logger.debug(
        "Plugin manager does not support SpawnCapable, skipping spawn injection",
      );
    } else {
      const spawnService = context.getServiceById(
        SPAWN_SERVICE_ID,
      ) as SpawnService;
      const printerService = context.getServiceById(
        PRINTER_SERVICE_ID,
      ) as PrinterService;
      const adapter = new SpawnInterfaceAdapter(
        spawnService,
        printerService,
        this.#spawnInterfaceAdapterOptions,
      );
      (pluginManager as unknown as SpawnCapable).setSpawn(adapter);
    }

    if (!context.doesServiceExist(FETCH_SERVICE_ID)) {
      logger.debug(
        "FetchService not available, plugin service will fetch directly",
      );
    } else {
      const fetchService = context.getServiceById(
        FETCH_SERVICE_ID,
      ) as FetchService;
      const adapter = new FetchInterfaceAdapter(
        fetchService,
        this.#fetchInterfaceAdapterOptions,
      );
      pluginService.setFetch(adapter);
    }

    await pluginManager.registerExtensions(
      DYNAMIC_CLI_FRAMEWORK_COMMAND_FACTORY_EXTENSION_POINT,
    );
    await pluginManager.registerExtensions(
      DYNAMIC_CLI_FRAMEWORK_SERVICE_PROVIDER_FACTORY_EXTENSION_POINT,
    );

    this.#context = context;
    await this.#loadNewExtensions();
  }

  /**
   * Rescan the local plugin store and register the commands and service providers of extensions not
   * loaded yet. Throws one error naming each plugin that failed, after registering the others.
   */
  async #refresh(): Promise<void> {
    if (this.#context === undefined) {
      throw new Error("Plugin service has not been initialised");
    }
    await this.#pluginService!.pluginManager.refresh();
    const failedPluginIds = await this.#loadNewExtensions();
    if (failedPluginIds.length > 0) {
      throw new Error(`Failed to load plugins: ${failedPluginIds.join(", ")}`);
    }
  }

  /**
   * Instantiate the registered command factory and service provider factory extensions not loaded
   * yet, register their commands and service providers, and return the IDs of the plugins with an
   * extension that failed.
   */
  async #loadNewExtensions(): Promise<string[]> {
    const context = this.#context!;
    const pluginService = this.#pluginService!;
    const pluginManager = pluginService.pluginManager;
    const failedPluginIds = new Set<string>();

    const commandFactoryExtensions =
      await pluginManager.getRegisteredExtensions(
        DYNAMIC_CLI_FRAMEWORK_COMMAND_FACTORY_EXTENSION_POINT,
      );
    for (const ext of commandFactoryExtensions) {
      if (this.#loadedExtensionHandles.has(ext.extensionHandle)) {
        continue;
      }
      this.#loadedExtensionHandles.add(ext.extensionHandle);
      const pluginId = getPluginIdFromExtensionHandle(ext.extensionHandle);
      let commands: ReadonlyArray<Command>;
      try {
        const factory = (await pluginManager.instantiate(
          ext.extensionHandle,
        )) as CommandFactory;
        commands = factory.getCommands();
      } catch (err) {
        failedPluginIds.add(pluginId);
        await this.#recordFailure(context, pluginId, err);
        continue;
      }
      for (const command of commands) {
        this.#commandRegistry.addCommand(command);
      }
      pluginService.recordLoadedExtensions(
        pluginId,
        commands.map((command) => command.name),
        [],
      );
    }

    const spFactoryExtensions = await pluginManager.getRegisteredExtensions(
      DYNAMIC_CLI_FRAMEWORK_SERVICE_PROVIDER_FACTORY_EXTENSION_POINT,
    );
    for (const ext of spFactoryExtensions) {
      if (this.#loadedExtensionHandles.has(ext.extensionHandle)) {
        continue;
      }
      this.#loadedExtensionHandles.add(ext.extensionHandle);
      const pluginId = getPluginIdFromExtensionHandle(ext.extensionHandle);
      const loaded: { sp: ServiceProvider; info: ServiceInfo }[] = [];
      try {
        const factory = (await pluginManager.instantiate(
          ext.extensionHandle,
        )) as ServiceProviderFactory;
        for (const sp of factory.getServiceProviders()) {
          loaded.push({ sp, info: await sp.getServiceInfo(this.#cliConfig!) });
        }
      } catch (err) {
        failedPluginIds.add(pluginId);
        await this.#recordFailure(context, pluginId, err);
        continue;
      }
      for (const { sp, info } of loaded) {
        if (info.service) {
          (context as DefaultContext).addServiceInstance(
            sp.serviceId,
            info.service,
          );
        }
        info.commands.forEach((cmd) =>
          this.#commandRegistry.addCommand(cmd, sp.serviceId),
        );
        this.#serviceProviderRegistry.addServiceProvider(sp);
      }
      pluginService.recordLoadedExtensions(
        pluginId,
        loaded.flatMap(({ info }) =>
          info.commands.map((command) => command.name),
        ),
        loaded.map(({ sp }) => sp.serviceId),
      );
    }

    return [...failedPluginIds];
  }

  async #recordFailure(
    context: Context,
    pluginId: string,
    err: unknown,
  ): Promise<void> {
    const message = err instanceof Error ? err.message : String(err);
    this.#pluginService!.recordLoadFailure(pluginId, message);
    const warning = `Plugin ${pluginId} failed to load: ${message}`;
    if (context.doesServiceExist(PRINTER_SERVICE_ID)) {
      await (context.getServiceById(PRINTER_SERVICE_ID) as PrinterService).warn(
        warning,
      );
    } else {
      logger.warn(warning);
    }
  }
}
