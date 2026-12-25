import { describe, expect, test } from "bun:test";
import PluginServiceProvider from "../../../src/service/plugin/PluginServiceProvider.ts";
import {
  PLUGIN_SERVICE_ID,
  PRINTER_SERVICE_ID,
  SPAWN_SERVICE_ID,
  KEY_VALUE_SERVICE_ID,
  DYNAMIC_CLI_FRAMEWORK_COMMAND_FACTORY_EXTENSION_POINT,
  DYNAMIC_CLI_FRAMEWORK_SERVICE_PROVIDER_FACTORY_EXTENSION_POINT,
  ValueTypeName,
} from "@flowscripter/dynamic-cli-framework-api";
import type {
  CLIConfig,
  Context,
  Values,
  SubCommand,
  ServiceProvider,
  ServiceInfo,
  CommandFactory,
  ServiceProviderFactory,
  KeyValueService,
} from "@flowscripter/dynamic-cli-framework-api";
import type {
  NpmjsPluginRepositoryConfig,
  NpmPluginRepositoryConfig,
} from "@flowscripter/dynamic-plugin-framework";
import DefaultContext from "../../../src/runtime/DefaultContext.ts";
import DefaultCommandRegistry from "../../../src/runtime/registry/DefaultCommandRegistry.ts";
import DefaultServiceProviderRegistry from "../../../src/runtime/registry/DefaultServiceProviderRegistry.ts";
import DefaultPluginService from "../../../src/service/plugin/DefaultPluginService.ts";
import { PluginGroupCommand } from "../../../src/service/plugin/command/PluginGroupCommand.ts";

function getCLIConfig(): CLIConfig {
  return { name: "testcli", description: "Test CLI", version: "1.0.0" };
}

function getRemoteConfig(): NpmjsPluginRepositoryConfig {
  return {
    name: "remote",
    registryUrl: "https://registry.npmjs.org",
    packageJsonNamespace: "ns",
  };
}

function getLocalConfig(): NpmPluginRepositoryConfig {
  return { nodeModulesPath: "/tmp/node_modules", packageJsonNamespace: "ns" };
}

const pluginSubCommand: SubCommand = {
  name: "plugin-demo",
  description: "Demo command from plugin",
  enableConfiguration: false,
  options: [],
  positionals: [
    {
      name: "val",
      description: "value",
      type: ValueTypeName.STRING,
      isVarargOptional: true,
    },
  ],
  execute: (_context: Context, _argumentValues: Values) => Promise.resolve(),
};

const pluginCommandFactory: CommandFactory = {
  getCommands: () => [pluginSubCommand],
};

function makePluginServiceProviderFactory(): ServiceProviderFactory {
  const demoServiceProvider: ServiceProvider = {
    serviceId: "PLUGIN_DEMO_SERVICE",
    servicePriority: 10,
    getServiceInfo: (_cliConfig: CLIConfig): Promise<ServiceInfo> =>
      Promise.resolve({ service: { demo: true }, commands: [] }),
    initService: (_context: Context) => Promise.resolve(),
  };
  return { getServiceProviders: () => [demoServiceProvider] };
}

// Monkey-patches the real pluginManager underlying a DefaultPluginService so that
// registerExtensions/getRegisteredExtensions/instantiate return fake plugin extensions,
// without needing to add a way to inject a custom MarketplacePluginManager.
function stubPluginManager(
  pluginService: DefaultPluginService,
  opts: {
    commandFactoryHandle?: string;
    spFactoryHandle?: string;
    failingHandle?: string;
  },
): void {
  const pluginManager = pluginService.pluginManager as unknown as Record<
    string,
    unknown
  >;
  pluginManager["registerExtensions"] = async () => {};
  pluginManager["getRegisteredExtensions"] = async (ep: string) => {
    if (ep === DYNAMIC_CLI_FRAMEWORK_COMMAND_FACTORY_EXTENSION_POINT) {
      return [opts.failingHandle, opts.commandFactoryHandle]
        .filter((handle) => handle !== undefined)
        .map((extensionHandle) => ({ extensionHandle }));
    }
    if (
      ep === DYNAMIC_CLI_FRAMEWORK_SERVICE_PROVIDER_FACTORY_EXTENSION_POINT &&
      opts.spFactoryHandle
    ) {
      return [{ extensionHandle: opts.spFactoryHandle }];
    }
    return [];
  };
  pluginManager["instantiate"] = async (handle: string) => {
    if (handle === opts.commandFactoryHandle) return pluginCommandFactory;
    if (handle === opts.spFactoryHandle)
      return makePluginServiceProviderFactory();
    if (handle === opts.failingHandle) throw new Error("plugin is broken");
    throw new Error(`Unknown handle: ${handle}`);
  };
}

function commandFactoryNamed(name: string): CommandFactory {
  return { getCommands: () => [{ ...pluginSubCommand, name }] };
}

// Stubs the pluginManager with lists of extension handles that a test can add to before calling
// refresh(), to stand in for plugins installed after startup.
function stubRefreshablePluginManager(
  pluginService: DefaultPluginService,
  extensions: {
    commandFactories: Map<string, CommandFactory | Error>;
    spFactories: Map<string, ServiceProviderFactory>;
  },
): { refreshCount: () => number } {
  let refreshCount = 0;
  const pluginManager = pluginService.pluginManager as unknown as Record<
    string,
    unknown
  >;
  pluginManager["registerExtensions"] = async () => {};
  pluginManager["refresh"] = async () => {
    refreshCount++;
  };
  pluginManager["getRegisteredExtensions"] = async (ep: string) => {
    const handles =
      ep === DYNAMIC_CLI_FRAMEWORK_COMMAND_FACTORY_EXTENSION_POINT
        ? [...extensions.commandFactories.keys()]
        : ep === DYNAMIC_CLI_FRAMEWORK_SERVICE_PROVIDER_FACTORY_EXTENSION_POINT
          ? [...extensions.spFactories.keys()]
          : [];
    return handles.map((extensionHandle) => ({ extensionHandle }));
  };
  pluginManager["instantiate"] = async (handle: string) => {
    const factory =
      extensions.commandFactories.get(handle) ??
      extensions.spFactories.get(handle);
    if (factory === undefined) throw new Error(`Unknown handle: ${handle}`);
    if (factory instanceof Error) throw factory;
    return factory;
  };
  return { refreshCount: () => refreshCount };
}

describe("PluginServiceProvider", () => {
  test("has correct serviceId and servicePriority", () => {
    const provider = new PluginServiceProvider(
      50,
      getRemoteConfig(),
      getLocalConfig(),
      new DefaultCommandRegistry(),
      new DefaultServiceProviderRegistry(),
    );
    expect(provider.serviceId).toEqual(PLUGIN_SERVICE_ID);
    expect(provider.servicePriority).toEqual(50);
  });

  test("getServiceInfo returns a PluginService instance and the plugin GroupCommand", async () => {
    const provider = new PluginServiceProvider(
      50,
      getRemoteConfig(),
      getLocalConfig(),
      new DefaultCommandRegistry(),
      new DefaultServiceProviderRegistry(),
    );
    const info = await provider.getServiceInfo(getCLIConfig());
    expect(info.service).toBeInstanceOf(DefaultPluginService);
    expect(info.commands).toHaveLength(1);
    expect(info.commands[0]).toBeInstanceOf(PluginGroupCommand);
  });

  test("initService applies KeyValueService overrides when available", async () => {
    const commandRegistry = new DefaultCommandRegistry();
    const serviceProviderRegistry = new DefaultServiceProviderRegistry();
    const provider = new PluginServiceProvider(
      50,
      getRemoteConfig(),
      getLocalConfig(),
      commandRegistry,
      serviceProviderRegistry,
    );
    const info = await provider.getServiceInfo(getCLIConfig());
    const pluginService = info.service as DefaultPluginService;
    stubPluginManager(pluginService, {});
    const originalPluginManager = pluginService.pluginManager;

    const context = new DefaultContext(getCLIConfig());
    let hasKeyCalled = false;
    const keyValueService: KeyValueService = {
      has: (key: string) => {
        if (key === "remotes-config" || key === "local-config") {
          hasKeyCalled = true;
        }
        return Promise.resolve(false);
      },
      get: () => Promise.resolve(""),
      set: () => Promise.resolve(),
      flush: () => Promise.resolve(),
    } as unknown as KeyValueService;
    context.addServiceInstance(KEY_VALUE_SERVICE_ID, keyValueService);

    await provider.initService(context);

    expect(hasKeyCalled).toBeTrue();
    // applyKeyValueOverrides always rebuilds the pluginManager
    expect(pluginService.pluginManager).not.toBe(originalPluginManager);
  });

  test("initService injects SpawnInterfaceAdapter when SpawnService is registered", async () => {
    const provider = new PluginServiceProvider(
      50,
      getRemoteConfig(),
      getLocalConfig(),
      new DefaultCommandRegistry(),
      new DefaultServiceProviderRegistry(),
    );
    const info = await provider.getServiceInfo(getCLIConfig());
    const pluginService = info.service as DefaultPluginService;
    stubPluginManager(pluginService, {});

    let injectedSpawn: unknown;
    (pluginService.pluginManager as unknown as Record<string, unknown>)[
      "setSpawn"
    ] = (spawn: unknown) => {
      injectedSpawn = spawn;
    };

    const context = new DefaultContext(getCLIConfig());
    context.addServiceInstance(SPAWN_SERVICE_ID, {
      spawn: () => Promise.resolve({ ok: true, exitCode: 0 }),
    });
    context.addServiceInstance(PRINTER_SERVICE_ID, {
      startQuote: () => {},
      endQuote: () => {},
      startMark: () => {},
      endMark: () => {},
      clearMarked: () => Promise.resolve(),
      info: () => Promise.resolve(),
    });

    await provider.initService(context);

    expect(injectedSpawn).toBeDefined();
  });

  test("initService registers discovered commands and service providers from plugin extensions", async () => {
    const commandRegistry = new DefaultCommandRegistry();
    const serviceProviderRegistry = new DefaultServiceProviderRegistry();
    const provider = new PluginServiceProvider(
      50,
      getRemoteConfig(),
      getLocalConfig(),
      commandRegistry,
      serviceProviderRegistry,
    );
    const info = await provider.getServiceInfo(getCLIConfig());
    const pluginService = info.service as DefaultPluginService;
    stubPluginManager(pluginService, {
      commandFactoryHandle: "0:test-plugin:cmd",
      spFactoryHandle: "0:test-plugin:sp",
    });

    const context = new DefaultContext(getCLIConfig());
    await provider.initService(context);

    expect(commandRegistry.getSubCommandByName("plugin-demo")).toBeDefined();
    expect(
      serviceProviderRegistry
        .getServiceProviders()
        .some((sp) => sp.serviceId === "PLUGIN_DEMO_SERVICE"),
    ).toBeTrue();
    expect(context.doesServiceExist("PLUGIN_DEMO_SERVICE")).toBeTrue();
    expect(context.getServiceById("PLUGIN_DEMO_SERVICE")).toEqual({
      demo: true,
    });
  });

  test("initService records the loaded command names and service IDs per plugin", async () => {
    const provider = new PluginServiceProvider(
      50,
      getRemoteConfig(),
      getLocalConfig(),
      new DefaultCommandRegistry(),
      new DefaultServiceProviderRegistry(),
    );
    const info = await provider.getServiceInfo(getCLIConfig());
    const pluginService = info.service as DefaultPluginService;
    stubPluginManager(pluginService, {
      commandFactoryHandle: "0:@scope/test-plugin:0",
      spFactoryHandle: "0:@scope/test-plugin:1",
    });

    await provider.initService(new DefaultContext(getCLIConfig()));

    expect(pluginService.getLoadedExtensions("@scope/test-plugin")).toEqual({
      commands: ["plugin-demo"],
      services: ["PLUGIN_DEMO_SERVICE"],
      errors: [],
    });
    expect(pluginService.getLoadedExtensions("other")).toBeUndefined();
  });

  test("initService warns about and records an extension that fails to load, and loads the rest", async () => {
    const commandRegistry = new DefaultCommandRegistry();
    const provider = new PluginServiceProvider(
      50,
      getRemoteConfig(),
      getLocalConfig(),
      commandRegistry,
      new DefaultServiceProviderRegistry(),
    );
    const info = await provider.getServiceInfo(getCLIConfig());
    const pluginService = info.service as DefaultPluginService;
    stubPluginManager(pluginService, {
      failingHandle: "0:broken-plugin:0",
      commandFactoryHandle: "0:test-plugin:0",
    });
    const context = new DefaultContext(getCLIConfig());
    const warnings: string[] = [];
    context.addServiceInstance(PRINTER_SERVICE_ID, {
      warn: (message: string) => {
        warnings.push(message);
        return Promise.resolve();
      },
    });

    await provider.initService(context);

    expect(warnings).toEqual([
      "Plugin broken-plugin failed to load: plugin is broken",
    ]);
    expect(pluginService.getLoadedExtensions("broken-plugin")).toEqual({
      commands: [],
      services: [],
      errors: ["plugin is broken"],
    });
    expect(commandRegistry.getSubCommandByName("plugin-demo")).toBeDefined();
  });
  test("refresh registers the commands of a plugin added after initService", async () => {
    const commandRegistry = new DefaultCommandRegistry();
    const provider = new PluginServiceProvider(
      50,
      getRemoteConfig(),
      getLocalConfig(),
      commandRegistry,
      new DefaultServiceProviderRegistry(),
    );
    const info = await provider.getServiceInfo(getCLIConfig());
    const pluginService = info.service as DefaultPluginService;
    const commandFactories = new Map<string, CommandFactory | Error>([
      ["0:first-plugin:0", commandFactoryNamed("first-demo")],
    ]);
    const stub = stubRefreshablePluginManager(pluginService, {
      commandFactories,
      spFactories: new Map(),
    });
    await provider.initService(new DefaultContext(getCLIConfig()));
    expect(commandRegistry.getSubCommandByName("second-demo")).toBeUndefined();

    commandFactories.set(
      "0:second-plugin:0",
      commandFactoryNamed("second-demo"),
    );
    await pluginService.refresh();

    expect(stub.refreshCount()).toEqual(1);
    expect(commandRegistry.getSubCommandByName("second-demo")).toBeDefined();
    expect(pluginService.getLoadedExtensions("second-plugin")).toEqual({
      commands: ["second-demo"],
      services: [],
      errors: [],
    });
    expect(pluginService.getLoadedExtensions("first-plugin")?.commands).toEqual(
      ["first-demo"],
    );
  });

  test("a second refresh registers nothing and throws nothing", async () => {
    const commandRegistry = new DefaultCommandRegistry();
    const provider = new PluginServiceProvider(
      50,
      getRemoteConfig(),
      getLocalConfig(),
      commandRegistry,
      new DefaultServiceProviderRegistry(),
    );
    const info = await provider.getServiceInfo(getCLIConfig());
    const pluginService = info.service as DefaultPluginService;
    const commandFactories = new Map<string, CommandFactory | Error>();
    stubRefreshablePluginManager(pluginService, {
      commandFactories,
      spFactories: new Map(),
    });
    await provider.initService(new DefaultContext(getCLIConfig()));

    commandFactories.set("0:new-plugin:0", commandFactoryNamed("new-demo"));
    await pluginService.refresh();
    await pluginService.refresh();

    expect(pluginService.getLoadedExtensions("new-plugin")?.commands).toEqual([
      "new-demo",
    ]);
    expect(commandRegistry.getSubCommandByName("new-demo")).toBeDefined();
  });

  test("refresh registers a service provider extension added after initService", async () => {
    const serviceProviderRegistry = new DefaultServiceProviderRegistry();
    const provider = new PluginServiceProvider(
      50,
      getRemoteConfig(),
      getLocalConfig(),
      new DefaultCommandRegistry(),
      serviceProviderRegistry,
    );
    const info = await provider.getServiceInfo(getCLIConfig());
    const pluginService = info.service as DefaultPluginService;
    const spFactories = new Map<string, ServiceProviderFactory>();
    stubRefreshablePluginManager(pluginService, {
      commandFactories: new Map(),
      spFactories,
    });
    const context = new DefaultContext(getCLIConfig());
    await provider.initService(context);

    spFactories.set("0:sp-plugin:0", makePluginServiceProviderFactory());
    await pluginService.refresh();

    expect(context.getServiceById("PLUGIN_DEMO_SERVICE")).toEqual({
      demo: true,
    });
    expect(
      serviceProviderRegistry
        .getServiceProviders()
        .some((sp) => sp.serviceId === "PLUGIN_DEMO_SERVICE"),
    ).toBeTrue();
  });

  test("refresh names the plugin that failed in its error and registers the other new plugin", async () => {
    const commandRegistry = new DefaultCommandRegistry();
    const provider = new PluginServiceProvider(
      50,
      getRemoteConfig(),
      getLocalConfig(),
      commandRegistry,
      new DefaultServiceProviderRegistry(),
    );
    const info = await provider.getServiceInfo(getCLIConfig());
    const pluginService = info.service as DefaultPluginService;
    const commandFactories = new Map<string, CommandFactory | Error>();
    stubRefreshablePluginManager(pluginService, {
      commandFactories,
      spFactories: new Map(),
    });
    const context = new DefaultContext(getCLIConfig());
    const warnings: string[] = [];
    context.addServiceInstance(PRINTER_SERVICE_ID, {
      warn: (message: string) => {
        warnings.push(message);
        return Promise.resolve();
      },
    });
    await provider.initService(context);

    commandFactories.set("0:broken-plugin:0", new Error("plugin is broken"));
    commandFactories.set("0:good-plugin:0", commandFactoryNamed("good-demo"));

    await expect(pluginService.refresh()).rejects.toThrow(
      "Failed to load plugins: broken-plugin",
    );

    expect(commandRegistry.getSubCommandByName("good-demo")).toBeDefined();
    expect(warnings).toEqual([
      "Plugin broken-plugin failed to load: plugin is broken",
    ]);
    expect(pluginService.getLoadedExtensions("broken-plugin")?.errors).toEqual([
      "plugin is broken",
    ]);
  });

  test("refresh before initService throws", async () => {
    const provider = new PluginServiceProvider(
      50,
      getRemoteConfig(),
      getLocalConfig(),
      new DefaultCommandRegistry(),
      new DefaultServiceProviderRegistry(),
    );
    const info = await provider.getServiceInfo(getCLIConfig());
    await expect(
      (info.service as DefaultPluginService).refresh(),
    ).rejects.toThrow("Plugin service has not been initialised");
  });

  test("getServiceInfo returns the commands of a supplied pluginCommandsFactory", async () => {
    const provider = new PluginServiceProvider(
      50,
      getRemoteConfig(),
      getLocalConfig(),
      new DefaultCommandRegistry(),
      new DefaultServiceProviderRegistry(),
      {},
      {},
      () => [pluginSubCommand],
    );
    const info = await provider.getServiceInfo(getCLIConfig());
    expect(info.commands).toEqual([pluginSubCommand]);
  });
});
