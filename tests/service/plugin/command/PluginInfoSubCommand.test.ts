import { describe, expect, test } from "bun:test";
import type { VersionedPluginDescriptor } from "@flowscripter/dynamic-plugin-framework";
import DefaultContext from "../../../../src/runtime/DefaultContext.ts";
import { PluginInfoSubCommand } from "../../../../src/service/plugin/command/PluginInfoSubCommand.ts";
import { PluginGroupCommand } from "../../../../src/service/plugin/command/PluginGroupCommand.ts";
import { PluginInfoSubCommand as ExportedPluginInfoSubCommand } from "../../../../index.ts";
import { getCLIConfig } from "../../../fixtures/CLIConfig.ts";
import {
  DYNAMIC_CLI_FRAMEWORK_COMMAND_FACTORY_EXTENSION_POINT,
  DYNAMIC_CLI_FRAMEWORK_SERVICE_PROVIDER_FACTORY_EXTENSION_POINT,
  PLUGIN_SERVICE_ID,
  PRINTER_SERVICE_ID,
} from "@flowscripter/dynamic-cli-framework-api";
import type { PluginService } from "@flowscripter/dynamic-cli-framework-api";

function buildContext(installed: VersionedPluginDescriptor[]): {
  context: DefaultContext;
  printed: string[];
} {
  const context = new DefaultContext(getCLIConfig());
  const printed: string[] = [];
  context.addServiceInstance(PRINTER_SERVICE_ID, {
    print: (msg: string) => {
      printed.push(msg);
      return Promise.resolve();
    },
  });
  const pluginService: PluginService = {
    search: async function* () {},
    checkAvailable: async () => true,
    install: async () => {},
    uninstall: async () => {},
    listInstalled: async function* () {
      yield* installed;
    },
    checkForUpdates: async function* () {},
  };
  context.addServiceInstance(PLUGIN_SERVICE_ID, pluginService);
  return { context, printed };
}

const fullPlugin: VersionedPluginDescriptor = {
  pluginId: "@scope/full",
  scope: "scope",
  name: "full",
  version: "2.1.0",
  extensionPoints: [
    DYNAMIC_CLI_FRAMEWORK_COMMAND_FACTORY_EXTENSION_POINT,
    DYNAMIC_CLI_FRAMEWORK_SERVICE_PROVIDER_FACTORY_EXTENSION_POINT,
    "other-extension-point",
  ],
  dependencies: [{ scope: "scope", name: "base", versionRange: "^1.0.0" }],
  pluginData: new Map([["homepage", "https://example.com"]]),
};

const minimalPlugin: VersionedPluginDescriptor = {
  pluginId: "minimal",
  name: "minimal",
  version: "0.1.0",
  extensionPoints: [],
};

describe("PluginInfoSubCommand", () => {
  test("is a member of the plugin group and exported from index.ts", () => {
    const group = new PluginGroupCommand();
    expect(group.memberSubCommands.some((c) => c instanceof PluginInfoSubCommand)).toBeTrue();
    expect(ExportedPluginInfoSubCommand).toBe(PluginInfoSubCommand);
    expect(new PluginInfoSubCommand().name).toEqual("info");
  });

  test("prints the details of a plugin given by ID", async () => {
    const { context, printed } = buildContext([minimalPlugin, fullPlugin]);

    await new PluginInfoSubCommand().execute(context, { plugin: "@scope/full" });

    expect(printed).toEqual([
      "ID:       @scope/full\n" +
        "Name:     full\n" +
        "Version:  2.1.0\n" +
        "Provides: commands, services, other-extension-point\n" +
        "Depends:  @scope/base@^1.0.0\n" +
        "Data:\n" +
        "  homepage: https://example.com\n",
    ]);
  });

  test("finds a plugin by unscoped name and omits empty sections", async () => {
    const { context, printed } = buildContext([fullPlugin, minimalPlugin]);

    await new PluginInfoSubCommand().execute(context, { plugin: "minimal" });

    expect(printed).toEqual([
      "ID:       minimal\nName:     minimal\nVersion:  0.1.0\nProvides: none\n",
    ]);
  });

  test("finds a scoped plugin by its unscoped name", async () => {
    const { context, printed } = buildContext([fullPlugin]);

    await new PluginInfoSubCommand().execute(context, { plugin: "full" });

    expect(printed[0]).toStartWith("ID:       @scope/full\n");
  });

  test("throws a clear error for a plugin that is not installed", async () => {
    const { context, printed } = buildContext([fullPlugin]);

    await expect(
      new PluginInfoSubCommand().execute(context, { plugin: "@scope/missing" }),
    ).rejects.toThrow("Plugin @scope/missing is not installed");
    expect(printed).toEqual([]);
  });

  test("throws when a name matches more than one installed plugin", async () => {
    const other: VersionedPluginDescriptor = {
      ...fullPlugin,
      pluginId: "@other/full",
      scope: "other",
    };
    const { context } = buildContext([fullPlugin, other]);

    await expect(new PluginInfoSubCommand().execute(context, { plugin: "full" })).rejects.toThrow(
      "Plugin name full matches more than one installed plugin, use the plugin ID: @scope/full, @other/full",
    );
  });
});
