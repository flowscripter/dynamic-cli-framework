import { distance } from "fastest-levenshtein";
import type { GlobalCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { GlobalCommandArgument } from "@flowscripter/dynamic-cli-framework-api";
import {
  ValueTypeName,
  ComplexValueTypeName,
} from "@flowscripter/dynamic-cli-framework-api";
import type { SubCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { Context } from "@flowscripter/dynamic-cli-framework-api";
import type { UsageExample } from "@flowscripter/dynamic-cli-framework-api";
import type { Option } from "@flowscripter/dynamic-cli-framework-api";
import type { Positional } from "@flowscripter/dynamic-cli-framework-api";
import type { GlobalModifierCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { GroupCommand } from "@flowscripter/dynamic-cli-framework-api";
import {
  getGlobalCommandArgumentConfigurationKey,
  getSubCommandArgumentConfigurationKey,
} from "./configHelper.ts";
import type { Command } from "@flowscripter/dynamic-cli-framework-api";
import type { CLIConfig } from "@flowscripter/dynamic-cli-framework-api";
import type { PrinterService } from "@flowscripter/dynamic-cli-framework-api";
import type { SubCommandArgument } from "@flowscripter/dynamic-cli-framework-api";
import type { ComplexOption } from "@flowscripter/dynamic-cli-framework-api";
import type { TableGeneratorService } from "@flowscripter/dynamic-cli-framework-api";

const SYNTAX_INDENT_WIDTH = 2;
const MINIMUM_SYNTAX_COLUMN_WIDTH = 15;
const HELP_SYNTAX_INDENT = " ".repeat(SYNTAX_INDENT_WIDTH);
const USER_INPUT_START = "\uE000";
const USER_INPUT_END = "\uE001";
const USER_INPUT_PATTERN = new RegExp(
  `${USER_INPUT_START}(.*?)${USER_INPUT_END}`,
  "gs",
);

function userInput(value: string): string {
  return `${USER_INPUT_START}${value}${USER_INPUT_END}`;
}

function userInputList(
  values: ReadonlyArray<unknown>,
  separator: string,
): string {
  return values.map((value) => userInput(`${value}`)).join(separator);
}

function renderDescription(
  printerService: PrinterService,
  description: string,
): string {
  let rendered = "";
  let last = 0;
  for (const match of description.matchAll(USER_INPUT_PATTERN)) {
    if (match.index > last) {
      rendered += printerService.secondary(
        description.slice(last, match.index),
      );
    }
    rendered += printerService.primary(match[1]!);
    last = match.index + match[0].length;
  }
  if (last < description.length) {
    rendered += printerService.secondary(description.slice(last));
  }
  return rendered;
}

export interface HelpEntry {
  readonly syntax: string;
  readonly description?: string;
  readonly subEntryIndent?: number;
  readonly helpSubEntries?: Array<HelpEntry>;
}

export interface HelpSection {
  readonly title: string;
  readonly helpEntries: Array<HelpEntry>;
}

interface FlattenedRow {
  syntax: string;
  description?: string;
}

function flattenHelpEntry(
  printerService: PrinterService,
  helpEntry: HelpEntry,
  indentText: string,
  isRoot: boolean,
  isLastSibling: boolean,
  rows: FlattenedRow[],
): void {
  let syntax = "";
  if (helpEntry.syntax) {
    if (isRoot) {
      syntax = HELP_SYNTAX_INDENT + printerService.primary(helpEntry.syntax);
    } else {
      let syntaxTreeChars = "";
      if (indentText.length > 0) {
        syntaxTreeChars = isLastSibling ? "└╴" : "├╴";
      }
      syntax =
        HELP_SYNTAX_INDENT +
        printerService.secondary(indentText + syntaxTreeChars) +
        printerService.primary(helpEntry.syntax);
    }
  }

  const description = helpEntry.description
    ? renderDescription(printerService, helpEntry.description)
    : undefined;

  rows.push({ syntax, description });

  if (helpEntry.helpSubEntries !== undefined) {
    const nextIndent =
      indentText +
      (isLastSibling ? "  " : "│ ") +
      " ".repeat(helpEntry.subEntryIndent || 0);
    for (let i = 0; i < helpEntry.helpSubEntries.length; i++) {
      const sub = helpEntry.helpSubEntries[i]!;
      flattenHelpEntry(
        printerService,
        sub,
        nextIndent,
        false,
        i === helpEntry.helpSubEntries.length - 1,
        rows,
      );
    }
  }
}

export async function printHelpSections(
  printerService: PrinterService,
  tableGeneratorService: TableGeneratorService,
  sections: Array<HelpSection>,
): Promise<void> {
  const terminalWidth = printerService.stdoutColumns();

  for (let i = 0; i < sections.length; i++) {
    const section = sections[i]!;
    if (section.title.length > 0) {
      await printerService.print(
        `${printerService.emphasised(section.title)}\n\n`,
      );
    }

    if (section.helpEntries.length === 0) continue;

    const rows: FlattenedRow[] = [];
    for (const helpEntry of section.helpEntries) {
      flattenHelpEntry(printerService, helpEntry, "", true, true, rows);
    }

    const hasDescriptions = rows.some((r) => r.description !== undefined);

    if (hasDescriptions) {
      const table = tableGeneratorService.createTable(rows.length, 2, {
        border: false,
        padding: 1,
        maxWidth: terminalWidth,
      });
      table.column(0, { minWidth: MINIMUM_SYNTAX_COLUMN_WIDTH });
      table.column(1, { flexWeight: 1 });

      for (let r = 0; r < rows.length; r++) {
        const row = rows[r]!;
        table.cell(r, 0, row.syntax);
        table.cell(r, 1, row.description ?? "");
      }

      const rendered = tableGeneratorService.render(table);
      await printerService.print(rendered + "\n");
    } else {
      for (const row of rows) {
        await printerService.print(row.syntax + "\n");
      }
    }

    await printerService.print("\n");
  }
}

function getGlobalCommandArgumentForm(
  globalCommandArgument: GlobalCommandArgument,
): string {
  let argumentSyntax = "";

  switch (globalCommandArgument.type) {
    case ValueTypeName.BOOLEAN:
      argumentSyntax = "true|false";
      break;
    case ValueTypeName.INTEGER:
      argumentSyntax = "<integer_value>";
      break;
    case ValueTypeName.NUMBER:
      argumentSyntax = "<number_value>";
      break;
    case ValueTypeName.STRING:
      argumentSyntax = "<string_value>";
      break;
  }

  if (
    globalCommandArgument.isOptional ||
    globalCommandArgument.type === ValueTypeName.BOOLEAN
  ) {
    argumentSyntax = `[${argumentSyntax}]`;
  }

  return argumentSyntax;
}

export function getGlobalArgumentHelpEntry(
  cliConfig: CLIConfig,
  includeEnvVars: boolean,
  globalCommand: GlobalCommand,
): HelpEntry {
  const { argument } = globalCommand;

  let description = globalCommand.description || "";
  if (argument === undefined) {
    return { syntax: "", description };
  }

  const syntax = getGlobalCommandArgumentForm(argument);

  const notesItems: Array<string> = [];
  if (
    argument.allowableValues !== undefined &&
    argument.allowableValues.length > 0
  ) {
    notesItems.push(
      `valid values: ${userInputList(argument.allowableValues, "|")}`,
    );
  } else {
    switch (argument.type) {
      case ValueTypeName.STRING:
        notesItems.push("string value");
        break;
      case ValueTypeName.INTEGER:
        notesItems.push("integer value");
        break;
      case ValueTypeName.NUMBER:
        notesItems.push("number value");
        break;
    }
    if (
      argument.minValueInclusive !== undefined ||
      argument.maxValueInclusive !== undefined
    ) {
      let range = "..";

      if (argument.minValueInclusive !== undefined) {
        range = argument.minValueInclusive + range;
      }
      if (argument.maxValueInclusive !== undefined) {
        range += argument.maxValueInclusive;
      }
      notesItems.push(range);
    }
  }

  if (argument.defaultValue !== undefined) {
    notesItems.push(`default: ${userInput(String(argument.defaultValue))}`);
  }

  if (includeEnvVars) {
    const configurationKey = getGlobalCommandArgumentConfigurationKey(
      cliConfig,
      globalCommand,
      argument,
    );
    if (configurationKey !== undefined) {
      notesItems.push(`env var: ${configurationKey}`);
    }
  }

  if (notesItems.length > 0) {
    if (description.length === 0) {
      description = `(${notesItems.join(", ")})`;
    } else {
      description = `${description} (${notesItems.join(", ")})`;
    }
  }
  return { syntax, description };
}

export function getSubCommandArgumentsSyntax(subCommand: SubCommand): string {
  let syntax = "";

  subCommand.options.forEach((option) => {
    let optionSyntax = `--${option.name}`;
    switch (option.type as ValueTypeName | ComplexValueTypeName) {
      case ValueTypeName.BOOLEAN:
        optionSyntax = `${optionSyntax} [true|false]`;
        break;
      case ValueTypeName.INTEGER:
        optionSyntax = `${optionSyntax} <integer_value>`;
        break;
      case ValueTypeName.NUMBER:
        optionSyntax = `${optionSyntax} <number_value>`;
        break;
      case ValueTypeName.STRING:
        optionSyntax = `${optionSyntax} <string_value>`;
        break;
      case ComplexValueTypeName.COMPLEX:
        optionSyntax = `${optionSyntax} <complex_value>`;
        break;
    }
    if (option.isOptional || option.defaultValue !== undefined) {
      optionSyntax = ` [${optionSyntax}]`;
    } else {
      optionSyntax = ` ${optionSyntax}`;
    }
    if (option.isArray) {
      optionSyntax = `${optionSyntax}...`;
    }
    syntax = `${syntax}${optionSyntax}`;
  });

  subCommand.positionals.forEach((positional) => {
    let positionalSyntax = `<${positional.name}>`;
    if (positional.isVarargOptional) {
      positionalSyntax = ` [${positionalSyntax}]`;
    } else {
      positionalSyntax = ` ${positionalSyntax}`;
    }
    if (positional.isVarargMultiple) {
      positionalSyntax = `${positionalSyntax}...`;
    }
    syntax = `${syntax}${positionalSyntax}`;
  });

  return syntax;
}

function getOptionHelpEntry(
  cliConfig: CLIConfig,
  includeEnvVars: boolean,
  command: Command,
  option: Option | ComplexOption,
  subEntryIndent = 0,
  optionAncestry: Array<Option | ComplexOption> = [],
  groupCommand?: GroupCommand,
  discriminatorLabel?: string,
): HelpEntry {
  let subEntries: Array<HelpEntry> | undefined;
  let optionCharacters = "--";
  let aliasCharacter = "-";
  let newSubEntryIndent = option.name.length;
  if (subEntryIndent > 0) {
    optionCharacters = ".";
    aliasCharacter = ".";
    newSubEntryIndent += 1;
  }

  const notesItems: Array<string> = [];
  if (discriminatorLabel !== undefined) {
    notesItems.push(discriminatorLabel);
  }
  if (option.type === ComplexValueTypeName.COMPLEX) {
    subEntries = [];
    let groupNames: Array<string> = [];
    if (option.discriminator !== undefined) {
      const discriminator = option.properties.find(
        (p) => p.name === option.discriminator,
      );
      groupNames = (
        (discriminator as Option | undefined)?.allowableValues ?? []
      ).map(String);
      notesItems.push(
        groupNames.length > 0
          ? `one of: ${userInputList(groupNames, "|")} selected by ${option.discriminator}`
          : "no available values",
      );
    }
    option.properties.forEach((property) => {
      subEntries!.push(
        getOptionHelpEntry(
          cliConfig,
          includeEnvVars,
          command,
          property,
          newSubEntryIndent,
          [...optionAncestry, option],
          groupCommand,
          groupNames.includes(property.name)
            ? `when ${option.discriminator}=${property.name}`
            : undefined,
        ),
      );
    });
  } else {
    if (
      option.allowableValues !== undefined &&
      option.allowableValues.length > 0
    ) {
      notesItems.push(
        `valid values: ${userInputList(option.allowableValues, "|")}`,
      );
    } else {
      switch (option.type) {
        case ValueTypeName.STRING:
          notesItems.push(`string value`);
          break;
        case ValueTypeName.INTEGER:
          notesItems.push(`integer value`);
          break;
        case ValueTypeName.NUMBER:
          notesItems.push(`number value`);
          break;
        case ValueTypeName.BOOLEAN:
          notesItems.push(`boolean value`);
          break;
      }
    }
  }
  if (
    option.minValueInclusive !== undefined ||
    option.maxValueInclusive !== undefined
  ) {
    let range = "..";

    if (option.minValueInclusive !== undefined) {
      range = option.minValueInclusive + range;
    }
    if (option.maxValueInclusive !== undefined) {
      range += option.maxValueInclusive;
    }
    notesItems.push(range);
  }

  if (option.defaultValue !== undefined) {
    notesItems.push(
      `default: ${
        Array.isArray(option.defaultValue)
          ? userInputList(option.defaultValue, ", ")
          : userInput(`${option.defaultValue}`)
      }`,
    );
  }

  if (option.isOptional && discriminatorLabel === undefined) {
    notesItems.push("optional");
  }
  if (option.isArray) {
    notesItems.push("array");
  }

  if (includeEnvVars && option.type !== ComplexValueTypeName.COMPLEX) {
    const configurationKey = getSubCommandArgumentConfigurationKey(
      cliConfig,
      command,
      [
        ...(optionAncestry as Array<SubCommandArgument>),
        option as unknown as SubCommandArgument,
      ],
      groupCommand,
    );
    if (configurationKey !== undefined) {
      notesItems.push(`env var: ${configurationKey}`);
    }
  }

  let description = option.description || "";

  if (description.length > 0) {
    if (notesItems.length > 0) {
      description = `${description} (${notesItems.join(", ")})`;
    }
  } else if (notesItems.length > 0) {
    description = "(" + notesItems.join(", ") + ")";
  }

  return {
    syntax: `${optionCharacters}${option.name}${
      option.shortAlias !== undefined
        ? `, ${aliasCharacter}${option.shortAlias}`
        : ""
    }`,
    description,
    subEntryIndent: newSubEntryIndent,
    helpSubEntries: subEntries,
  };
}

function getPositionalHelpEntry(
  cliConfig: CLIConfig,
  includeEnvVars: boolean,
  command: Command,
  positional: Positional,
  groupCommand?: GroupCommand,
): HelpEntry {
  const notesItems: Array<string> = [];
  if (
    positional.allowableValues !== undefined &&
    positional.allowableValues.length > 0
  ) {
    notesItems.push(
      `valid values: ${userInputList(positional.allowableValues, "|")}`,
    );
  } else {
    switch (positional.type) {
      case ValueTypeName.STRING:
        notesItems.push(`string value`);
        break;
      case ValueTypeName.INTEGER:
        notesItems.push(`integer value`);
        break;
      case ValueTypeName.NUMBER:
        notesItems.push(`number value`);
        break;
      case ValueTypeName.BOOLEAN:
        notesItems.push(`boolean value`);
        break;
    }
  }
  if (
    positional.minValueInclusive !== undefined ||
    positional.maxValueInclusive !== undefined
  ) {
    let range = "..";

    if (positional.minValueInclusive !== undefined) {
      range = positional.minValueInclusive + range;
    }
    if (positional.maxValueInclusive !== undefined) {
      range += positional.maxValueInclusive;
    }
    notesItems.push(range);
  }

  if (positional.isVarargOptional) {
    notesItems.push("optional");
  }
  if (positional.isVarargMultiple) {
    notesItems.push("array");
  }

  if (includeEnvVars) {
    const configurationKey = getSubCommandArgumentConfigurationKey(
      cliConfig,
      command,
      [positional],
      groupCommand,
    );
    if (configurationKey !== undefined) {
      notesItems.push(`env var: ${configurationKey}`);
    }
  }

  let description = positional.description || "";

  if (description.length > 0) {
    if (notesItems.length > 0) {
      description = `${description} (${notesItems.join(", ")})`;
    }
  } else if (notesItems.length > 0) {
    description = "(" + notesItems.join(", ") + ")";
  }
  return {
    syntax: `<${positional.name}>`,
    description,
  };
}

export function getCommandArgsHelpSections(
  cliConfig: CLIConfig,
  includeEnvVars: boolean,
  subCommand: SubCommand,
  isSingleCommandApp: boolean,
  groupCommand?: GroupCommand,
): Array<HelpSection> {
  const helpSections: Array<HelpSection> = [];
  if (subCommand.options.length > 0 || subCommand.positionals.length > 0) {
    const argumentsSection: HelpSection = {
      title: `${isSingleCommandApp ? "Command " : ""}Arguments`,
      helpEntries: [],
    };
    subCommand.options.forEach((option) => {
      argumentsSection.helpEntries.push(
        getOptionHelpEntry(
          cliConfig,
          includeEnvVars,
          subCommand,
          option as Option,
          0,
          [],
          groupCommand,
        ),
      );
    });
    subCommand.positionals.forEach((positional) => {
      argumentsSection.helpEntries.push(
        getPositionalHelpEntry(
          cliConfig,
          includeEnvVars,
          subCommand,
          positional,
          groupCommand,
        ),
      );
    });
    helpSections.push(argumentsSection);
  }
  return helpSections;
}
export function getCommandExamplesHelpSections(
  printerService: PrinterService,
  context: Context,
  subCommand: SubCommand,
): Array<HelpSection> {
  const helpSections: Array<HelpSection> = [];
  if (
    subCommand.usageExamples !== undefined &&
    subCommand.usageExamples.length > 0
  ) {
    const usageSection: HelpSection = {
      title: subCommand.usageExamples.length > 1 ? "Examples" : "Example",
      helpEntries: [],
    };
    helpSections.push(usageSection);
    subCommand.usageExamples.forEach((usageExample: UsageExample, index) => {
      if (
        usageExample.description != null &&
        usageExample.description.length > 0
      ) {
        usageSection.helpEntries.push({
          syntax: `${printerService.italic(usageExample.description)}:\n`,
        });
      }
      usageSection.helpEntries.push({
        syntax: `$ ${context.cliConfig.name} ${subCommand.name} ${usageExample.exampleArguments}`,
      });
      if (usageExample.output !== undefined) {
        usageExample.output.forEach((output) => {
          usageSection.helpEntries.push({
            syntax: printerService.secondary(output),
          });
        });
      }
      if (index < subCommand.usageExamples!.length - 1) {
        usageSection.helpEntries.push({
          syntax: "",
        });
      }
    });
  }
  return helpSections;
}

export function getMultiCommandAppSyntax(
  context: Context,
  globalModifierCommands: ReadonlyArray<GlobalModifierCommand>,
  globalCommands: ReadonlyArray<GlobalCommand>,
  groupCommands: ReadonlyArray<GroupCommand>,
  subCommands: ReadonlyArray<SubCommand>,
): string {
  const globalPrefix =
    groupCommands.length > 0 || subCommands.length > 0 ? "global_" : "";
  let syntax = context.cliConfig.name || "";
  if (globalModifierCommands.length > 0) {
    syntax += ` [<${globalPrefix}option>`;
    // dont render global_option arg if none defined
    const noArg = globalModifierCommands.every(
      (modifier) => modifier.argument === undefined,
    );
    if (!noArg) {
      // render global_option arg in [] if all modifiers have non-optional, non-boolean arg with no default
      const optionArgMandatory = globalModifierCommands.every(
        (modifier) =>
          modifier.argument !== undefined &&
          !modifier.argument.isOptional &&
          modifier.argument.defaultValue === undefined &&
          modifier.argument.type !== ValueTypeName.BOOLEAN,
      );
      syntax += optionArgMandatory ? " <value>" : " [<value>]";
    }
    syntax += "]";
  }
  if (globalModifierCommands.length > 1) {
    syntax += "...";
  }
  let arg = false;
  let argOptional = false;
  let argValueOptional = false;
  let multipleArg = false;
  const commandClauses: string[] = [];
  if (globalCommands.length > 0) {
    commandClauses.push(`<${globalPrefix}command>`);
    arg = globalCommands.some(
      (globalCommand) => globalCommand.argument !== undefined,
    );
    if (arg) {
      argOptional = globalCommands.some(
        (globalCommand) =>
          globalCommand.argument !== undefined &&
          ((globalCommand.argument.isOptional !== undefined &&
            globalCommand.argument.isOptional) ||
            globalCommand.argument.defaultValue !== undefined),
      );
      argValueOptional = globalCommands.some(
        (globalCommand) =>
          globalCommand.argument !== undefined &&
          globalCommand.argument.type === ValueTypeName.BOOLEAN,
      );
    }
  }
  if (groupCommands.length > 0 || subCommands.length > 0) {
    commandClauses.push("<command>");
    arg =
      arg ||
      groupCommands.some((groupCommand) =>
        groupCommand.memberSubCommands.some(
          (memberCommand) =>
            memberCommand.options.length > 0 ||
            memberCommand.positionals.length > 0,
        ),
      ) ||
      subCommands.some(
        (subCommand) =>
          subCommand.options.length > 0 || subCommand.positionals.length > 0,
      );
    if (arg) {
      argOptional =
        argOptional ||
        groupCommands.some((groupCommand) =>
          groupCommand.memberSubCommands.some(
            (memberCommand) =>
              memberCommand.options.some(
                (option) =>
                  (option.isOptional !== undefined && option.isOptional) ||
                  option.defaultValue !== undefined,
              ) ||
              memberCommand.positionals.some(
                (positional) =>
                  positional.isVarargOptional !== undefined &&
                  positional.isVarargOptional,
              ),
          ),
        ) ||
        subCommands.some(
          (subCommand) =>
            subCommand.options.some(
              (option) =>
                (option.isOptional !== undefined && option.isOptional) ||
                option.defaultValue !== undefined,
            ) ||
            subCommand.positionals.some(
              (positional) =>
                positional.isVarargOptional !== undefined &&
                positional.isVarargOptional,
            ),
        );
      argValueOptional =
        argValueOptional ||
        groupCommands.some((groupCommand) =>
          groupCommand.memberSubCommands.some((memberCommand) =>
            memberCommand.options.some(
              (option) =>
                option.type === ValueTypeName.BOOLEAN ||
                memberCommand.positionals.some(
                  (positional) => positional.type === ValueTypeName.BOOLEAN,
                ),
            ),
          ),
        ) ||
        subCommands.some(
          (subCommand) =>
            subCommand.options.some(
              (option) => option.type === ValueTypeName.BOOLEAN,
            ) ||
            subCommand.positionals.some(
              (positional) => positional.type === ValueTypeName.BOOLEAN,
            ),
        );
      multipleArg =
        multipleArg ||
        groupCommands.some((groupCommand) =>
          groupCommand.memberSubCommands.some(
            (memberCommand) =>
              memberCommand.options.some((option) => option.isArray) ||
              memberCommand.positionals.some(
                (positional) => positional.isVarargMultiple,
              ),
          ),
        ) ||
        subCommands.some(
          (subCommand) =>
            subCommand.options.some((option) => option.isArray) ||
            subCommand.positionals.some(
              (positional) => positional.isVarargMultiple,
            ),
        );
    }
  }
  if (commandClauses.length > 0) {
    let subSyntax = `${commandClauses.join("|")}`;
    // dont render arg if none defined (no global arg or no option/positional)
    if (arg) {
      let argSyntax = "<arg>";
      // render arg value in [] if some are optional
      argSyntax += argValueOptional ? " [<value>]" : " <value>";
      // dont render arg in [] if none are optional and have no default
      subSyntax += argOptional
        ? ` [${argSyntax}]`
        : multipleArg
          ? ` <${argSyntax}>`
          : ` ${argSyntax}`;
      // check to render multiple arg
      if (multipleArg) {
        subSyntax += "...";
      }
    }
    syntax += ` ${subSyntax}`;
  }
  return syntax;
}

export function findPossibleCommandNames(
  commandName: string,
  groupCommands: ReadonlyArray<GroupCommand>,
  subCommands: ReadonlyArray<SubCommand>,
): string[] {
  const levenCommandArray = new Array<[number, string]>();
  subCommands.forEach((subCommand) => {
    levenCommandArray.push([
      distance(subCommand.name, commandName),
      subCommand.name,
    ]);
  });
  groupCommands.forEach((groupCommand) => {
    groupCommand.memberSubCommands
      .filter((memberCommand) => !memberCommand.disableGenericHelpDisplay)
      .forEach((memberCommand) => {
        const memberName = `${groupCommand.name}:${memberCommand.name}`;
        levenCommandArray.push([distance(memberName, commandName), memberName]);
      });
  });
  return levenCommandArray
    .sort((a, b) => a[0] - b[0])
    .slice(0, 2)
    .filter((value) => value[0] < 3)
    .map((value) => value[1]);
}
