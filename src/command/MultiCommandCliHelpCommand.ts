import type { Positional } from "@flowscripter/dynamic-cli-framework-api";
import type { Option } from "@flowscripter/dynamic-cli-framework-api";
import type { SubCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { GlobalCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { GroupCommand } from "@flowscripter/dynamic-cli-framework-api";
import {
  type SingleValueType,
  type Values,
  ValueTypeName,
} from "@flowscripter/dynamic-cli-framework-api";
import type { Context } from "@flowscripter/dynamic-cli-framework-api";
import type { HelpSection } from "../util/helpHelper.ts";
import {
  findPossibleCommandNames,
  getCommandArgsHelpSections,
  getCommandExamplesHelpSections,
  getGlobalArgumentHelpEntry,
  getMultiCommandAppSyntax,
  getSubCommandArgumentsSyntax,
  printHelpSections,
} from "../util/helpHelper.ts";
import type { GlobalModifierCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { CommandRegistry } from "@flowscripter/dynamic-cli-framework-api";
import type { PrinterService } from "@flowscripter/dynamic-cli-framework-api";
import {
  Icon,
  PRINTER_SERVICE_ID,
} from "@flowscripter/dynamic-cli-framework-api";
import type { TableGeneratorService } from "@flowscripter/dynamic-cli-framework-api";
import { TABLE_GENERATOR_SERVICE_ID } from "@flowscripter/dynamic-cli-framework-api";

/**
 * Provides common implementation for both {@link MultiCommandCliHelpGlobalCommand} and {@link MultiCommandCliHelpSubCommand}.
 */
abstract class MultiCommandCliAbstractHelpCommand {
  readonly name = "help";
  readonly description = "Display application help";
  readonly #includeEnvVars: boolean;
  readonly #commandRegistry: CommandRegistry;

  constructor(includeEnvVars: boolean, commandRegistry: CommandRegistry) {
    this.#includeEnvVars = includeEnvVars;
    this.#commandRegistry = commandRegistry;
  }

  #getGlobalCommandsHelpSection(
    context: Context,
    title: string,
    globalCommands: ReadonlyArray<GlobalCommand>,
  ): HelpSection {
    const globalCommandsSection: HelpSection = {
      title,
      helpEntries: [],
    };
    globalCommands.forEach((globalCommand) => {
      const { syntax, description } = getGlobalArgumentHelpEntry(
        context.cliConfig,
        this.#includeEnvVars,
        globalCommand,
      );
      globalCommandsSection.helpEntries.push({
        syntax: `--${globalCommand.name} ${syntax}`,
        description,
      });
      if (globalCommand.shortAlias !== undefined) {
        globalCommandsSection.helpEntries.push({
          syntax: `-${globalCommand.shortAlias} ${syntax}`,
          description,
        });
      }
    });
    globalCommandsSection.helpEntries.sort((a, b) =>
      a.syntax.localeCompare(b.syntax),
    );
    return globalCommandsSection;
  }

  /**
   * Builds the help sections listing the given commands, in the order: options, global commands,
   * then one section per group command and help topic. Override to change or regroup the sections.
   */
  protected getGenericHelpSections(
    context: Context,
    globalModifierCommands: ReadonlyArray<GlobalModifierCommand>,
    globalCommands: ReadonlyArray<GlobalCommand>,
    groupCommands: ReadonlyArray<GroupCommand>,
    subCommands: ReadonlyArray<SubCommand>,
  ): Array<HelpSection> {
    const globalPrefix =
      groupCommands.length > 0 || subCommands.length > 0 ? "Global " : "";
    const helpSections: HelpSection[] = [];
    if (globalModifierCommands.length > 0) {
      helpSections.push(
        this.#getGlobalCommandsHelpSection(
          context,
          `${globalPrefix}Options`,
          globalModifierCommands,
        ),
      );
    }
    if (globalCommands.length > 0) {
      helpSections.push(
        this.#getGlobalCommandsHelpSection(
          context,
          `${globalPrefix}Commands`,
          globalCommands,
        ),
      );
    }
    groupCommands.forEach((groupCommand) => {
      const visibleMemberSubCommands = groupCommand.memberSubCommands.filter(
        (memberCommand) => !memberCommand.disableGenericHelpDisplay,
      );
      if (visibleMemberSubCommands.length === 0) return;
      const topicSection: HelpSection = {
        title: `${groupCommand.name.charAt(0).toUpperCase() + groupCommand.name.slice(1)} Commands`,
        helpEntries: [],
      };
      visibleMemberSubCommands.forEach((memberCommand) => {
        topicSection.helpEntries.push({
          syntax: `${groupCommand.name}:${memberCommand.name}`,
          description: memberCommand.description,
        });
      });
      topicSection.helpEntries.sort((a, b) => a.syntax.localeCompare(b.syntax));
      helpSections.push(topicSection);
    });
    if (subCommands.length > 0) {
      const subCommandsByTopic = new Map<string, SubCommand[]>();
      const otherSubCommands: SubCommand[] = [];

      subCommands.forEach((subCommand) => {
        if (subCommand.helpTopic === undefined) {
          otherSubCommands.push(subCommand);
        } else {
          const commands = subCommandsByTopic.get(subCommand.helpTopic) || [];
          commands.push(subCommand);
          subCommandsByTopic.set(subCommand.helpTopic, commands);
        }
      });

      for (const key of subCommandsByTopic.keys()) {
        const topicCommands = subCommandsByTopic.get(key);
        if (topicCommands !== undefined) {
          const topicSection: HelpSection = {
            title: `${key.charAt(0).toUpperCase() + key.slice(1)} Commands`,
            helpEntries: [],
          };
          topicCommands.sort((a, b) => a.name.localeCompare(b.name));
          topicCommands.forEach((subCommand) => {
            topicSection.helpEntries.push({
              syntax: subCommand.name,
              description: subCommand.description,
            });
          });
          helpSections.push(topicSection);
        }
      }

      if (otherSubCommands.length > 0) {
        const topicSection: HelpSection = {
          title:
            subCommandsByTopic.size > 0 || groupCommands.length > 0
              ? "Other Commands"
              : "Sub-Commands",
          helpEntries: [],
        };
        otherSubCommands.sort((a, b) => a.name.localeCompare(b.name));
        otherSubCommands.forEach((subCommand) => {
          topicSection.helpEntries.push({
            syntax: subCommand.name,
            description: subCommand.description,
          });
        });
        helpSections.push(topicSection);
      }
    }
    return helpSections;
  }

  protected async printGenericHelp(context: Context): Promise<void> {
    const printerService = context.getServiceById(
      PRINTER_SERVICE_ID,
    ) as PrinterService;
    const tableGeneratorService = context.getServiceById(
      TABLE_GENERATOR_SERVICE_ID,
    ) as TableGeneratorService;

    const globalModifierCommands = this.#commandRegistry
      .getGlobalModifierCommands()
      .filter((command) => !command.disableGenericHelpDisplay);
    const globalCommands = this.#commandRegistry
      .getGlobalCommands()
      .filter((command) => !command.disableGenericHelpDisplay);
    const groupCommands = this.#commandRegistry
      .getGroupCommands()
      .filter((command) => !command.disableGenericHelpDisplay);
    const subCommands = this.#commandRegistry
      .getSubCommands()
      .filter((command) => !command.disableGenericHelpDisplay);
    const helpSections: Array<HelpSection> = [];
    helpSections.push({
      title: "Usage",
      helpEntries: [
        {
          syntax: getMultiCommandAppSyntax(
            context,
            globalModifierCommands,
            globalCommands,
            groupCommands,
            subCommands,
          ),
        },
      ],
    });

    helpSections.push(
      ...this.getGenericHelpSections(
        context,
        globalModifierCommands,
        globalCommands,
        groupCommands,
        subCommands,
      ),
    );

    await printHelpSections(
      printerService,
      tableGeneratorService,
      helpSections,
    );
  }

  protected async printUsageHelp(
    context: Context,
    commandName: string,
  ): Promise<void> {
    const printerService = context.getServiceById(
      PRINTER_SERVICE_ID,
    ) as PrinterService;
    const tableGeneratorService = context.getServiceById(
      TABLE_GENERATOR_SERVICE_ID,
    ) as TableGeneratorService;

    const groupCommands = this.#commandRegistry
      .getGroupCommands()
      .filter((command) => !command.disableGenericHelpDisplay);
    const subCommands = this.#commandRegistry
      .getSubCommands()
      .filter((command) => !command.disableGenericHelpDisplay);

    // find sub-command or group sub-command
    let subCommand = this.#commandRegistry.getSubCommandByName(commandName);

    let groupCommand: GroupCommand | undefined;

    if (subCommand === undefined) {
      const result =
        this.#commandRegistry.getGroupCommandAndMemberSubCommandByJoinedName(
          commandName,
        );
      if (result !== undefined) {
        groupCommand = result.groupCommand;
        subCommand = result.command;
      }
    }

    if (subCommand === undefined) {
      await printerService.print(
        `Unknown command: ${printerService.red(commandName)}\n\n`,
        Icon.FAILURE,
      );

      // look for other possible matches
      const possibleCommandNames = findPossibleCommandNames(
        commandName,
        groupCommands,
        subCommands,
      );
      if (possibleCommandNames.length > 0) {
        await printerService.print(
          `Possible matches: ${possibleCommandNames.join(", ")}\n\n`,
          Icon.INFORMATION,
        );
      }
      await this.printGenericHelp(context);
      return;
    }

    // display command help
    const name =
      groupCommand === undefined
        ? subCommand.name
        : `${groupCommand.name}:${subCommand.name}`;
    const helpSections: HelpSection[] = [];

    if (
      subCommand.description !== undefined &&
      subCommand.description.length > 0
    ) {
      helpSections.push({
        title: "Command",
        helpEntries: [
          {
            syntax: subCommand.name,
            description: subCommand.description,
          },
        ],
      });
    }
    helpSections.push({
      title: "Usage",
      helpEntries: [
        {
          syntax: `${context.cliConfig.name}${
            name.length > 0 ? ` ${name}` : ""
          }${getSubCommandArgumentsSyntax(subCommand)}`,
        },
      ],
    });

    helpSections.push(
      ...getCommandArgsHelpSections(
        context.cliConfig,
        this.#includeEnvVars,
        subCommand,
        false,
        groupCommand,
      ),
    );

    helpSections.push(
      ...getCommandExamplesHelpSections(printerService, context, subCommand),
    );

    await printHelpSections(
      printerService,
      tableGeneratorService,
      helpSections,
    );
  }
}

/**
 * Implementation of multi-command CLI help available via `myCli --help`, `myCli -h`, `myCli --help <command>` or `myCli -h <command>`.
 */
export class MultiCommandCliHelpGlobalCommand
  extends MultiCommandCliAbstractHelpCommand
  implements GlobalCommand
{
  readonly shortAlias = "h";

  readonly argument = {
    name: "command",
    type: ValueTypeName.STRING,
    isOptional: true,
  };

  public async execute(
    context: Context,
    argumentValue?: SingleValueType,
  ): Promise<void> {
    const commandName = argumentValue as string | undefined;
    if (commandName !== undefined) {
      await this.printUsageHelp(context, commandName);
    } else {
      await this.printGenericHelp(context);
    }
  }
}

/**
 * Implementation of multi-command CLI help available via `myCli help` or `myCli help <command>`.
 */
export class MultiCommandCliHelpSubCommand
  extends MultiCommandCliAbstractHelpCommand
  implements SubCommand
{
  public readonly options: ReadonlyArray<Option> = [];

  public readonly positionals: ReadonlyArray<Positional> = [
    {
      name: "command",
      type: ValueTypeName.STRING,
      isVarargOptional: true,
      description: "Display help for the specific <command>",
    },
  ];

  public async execute(
    context: Context,
    argumentValues: Values,
  ): Promise<void> {
    const commandName = argumentValues["command"] as string | undefined;
    if (commandName !== undefined) {
      await this.printUsageHelp(context, commandName);
    } else {
      await this.printGenericHelp(context);
    }
  }
}
