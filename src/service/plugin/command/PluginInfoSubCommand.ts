import type { SubCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { Context } from "@flowscripter/dynamic-cli-framework-api";
import type { Values } from "@flowscripter/dynamic-cli-framework-api";
import { ValueTypeName } from "@flowscripter/dynamic-cli-framework-api";
import type { PrinterService } from "@flowscripter/dynamic-cli-framework-api";
import { PRINTER_SERVICE_ID } from "@flowscripter/dynamic-cli-framework-api";
import { PLUGIN_SERVICE_ID } from "@flowscripter/dynamic-cli-framework-api";
import type { PluginService } from "@flowscripter/dynamic-cli-framework-api";
import { DYNAMIC_CLI_FRAMEWORK_COMMAND_FACTORY_EXTENSION_POINT } from "@flowscripter/dynamic-cli-framework-api";
import { DYNAMIC_CLI_FRAMEWORK_SERVICE_PROVIDER_FACTORY_EXTENSION_POINT } from "@flowscripter/dynamic-cli-framework-api";
import type { VersionedPluginDescriptor } from "@flowscripter/dynamic-plugin-framework";
import type DefaultPluginService from "../DefaultPluginService.ts";
import { getPluginId } from "./getPluginId.ts";

function formatNames(names: string[] | undefined): string {
  if (names === undefined) {
    return "not loaded";
  }
  return names.length > 0 ? names.join(", ") : "none";
}

/**
 * Prints the details of one locally installed plugin, looked up by plugin ID (e.g. `@scope/name`)
 * or, when no ID matches, by unscoped name. Throws when no installed plugin matches, or when a name
 * matches more than one installed plugin.
 *
 * The command names and service IDs come from what the CLI loaded from the plugin at startup, which
 * the {@link PluginService} reports when it has a `getLoadedExtensions()` method (as
 * `DefaultPluginService` does). The errors of extensions that failed to load are printed too, and
 * the command still succeeds: it has shown the plugin's details.
 */
export class PluginInfoSubCommand implements SubCommand {
  readonly name = "info";
  readonly description = "Show details of a locally installed plugin";
  readonly enableConfiguration = false;
  readonly options = [];
  readonly positionals = [
    {
      name: "plugin",
      description: "Plugin ID or name (e.g. @scope/name or name)",
      type: ValueTypeName.STRING,
    },
  ];

  async execute(context: Context, argumentValues: Values): Promise<void> {
    const printerService = context.getServiceById(
      PRINTER_SERVICE_ID,
    ) as PrinterService;
    const pluginService = context.getServiceById(
      PLUGIN_SERVICE_ID,
    ) as PluginService;

    const plugin = argumentValues["plugin"] as string;
    const installed: Readonly<VersionedPluginDescriptor>[] = [];
    for await (const descriptor of pluginService.listInstalled()) {
      installed.push(descriptor);
    }

    let matches = installed.filter(
      (d) => d.pluginId === plugin || getPluginId(d) === plugin,
    );
    if (matches.length === 0) {
      matches = installed.filter((d) => d.name === plugin);
    }
    if (matches.length === 0) {
      throw new Error(`Plugin ${plugin} is not installed`);
    }
    if (matches.length > 1) {
      throw new Error(
        `Plugin name ${plugin} matches more than one installed plugin, use the plugin ID: ${matches
          .map((d) => getPluginId(d))
          .join(", ")}`,
      );
    }

    const descriptor = matches[0]!;
    const loaded =
      "getLoadedExtensions" in pluginService
        ? (pluginService as DefaultPluginService).getLoadedExtensions(
            descriptor.pluginId,
          )
        : undefined;
    const lines = [
      `ID:       ${getPluginId(descriptor)}`,
      `Name:     ${descriptor.name}`,
      `Version:  ${descriptor.version}`,
    ];
    if (descriptor.extensionPoints.length === 0) {
      lines.push("Provides: none");
    } else {
      lines.push("Provides:");
      for (const ep of descriptor.extensionPoints) {
        if (ep === DYNAMIC_CLI_FRAMEWORK_COMMAND_FACTORY_EXTENSION_POINT) {
          lines.push(`  commands: ${formatNames(loaded?.commands)}`);
        } else if (
          ep === DYNAMIC_CLI_FRAMEWORK_SERVICE_PROVIDER_FACTORY_EXTENSION_POINT
        ) {
          lines.push(`  services: ${formatNames(loaded?.services)}`);
        } else {
          lines.push(`  ${ep}`);
        }
      }
    }
    if (loaded && loaded.errors.length > 0) {
      lines.push("Errors:");
      for (const error of loaded.errors) {
        lines.push(`  ${error}`);
      }
    }
    if (descriptor.dependencies && descriptor.dependencies.length > 0) {
      lines.push(
        `Depends:  ${descriptor.dependencies
          .map(
            (dep) =>
              `${dep.scope ? `@${dep.scope}/` : ""}${dep.name}@${dep.versionRange}`,
          )
          .join(", ")}`,
      );
    }
    if (descriptor.pluginData && descriptor.pluginData.size > 0) {
      lines.push("Data:");
      for (const [key, value] of descriptor.pluginData) {
        lines.push(`  ${key}: ${value}`);
      }
    }
    await printerService.print(`${lines.join("\n")}\n`);
  }
}
