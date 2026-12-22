import type { ArgumentPrompterService } from "@flowscripter/dynamic-cli-framework-api";
import type { ParseResult } from "../../runtime/parser.ts";
import type { PrompterService } from "@flowscripter/dynamic-cli-framework-api";
import {
  type Prompt,
  type PromptOption,
  PromptType,
} from "@flowscripter/dynamic-cli-framework-api";
import { InvalidArgumentReason } from "@flowscripter/dynamic-cli-framework-api";
import type { InvalidArgument } from "@flowscripter/dynamic-cli-framework-api";
import {
  type SingleValueType,
  ValueTypeName,
  ComplexValueTypeName,
  type PopulatedSingleValueType,
  type PopulatedValues,
  type Values,
} from "@flowscripter/dynamic-cli-framework-api";
import type { Command } from "@flowscripter/dynamic-cli-framework-api";
import type { Argument } from "@flowscripter/dynamic-cli-framework-api";
import type { Option } from "@flowscripter/dynamic-cli-framework-api";
import type { Positional } from "@flowscripter/dynamic-cli-framework-api";
import type { ComplexOption } from "@flowscripter/dynamic-cli-framework-api";
import type { SubCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { GlobalCommand } from "@flowscripter/dynamic-cli-framework-api";
import {
  isGlobalCommand,
  isSubCommand,
} from "../../runtime/command/CommandTypeGuards.ts";

/**
 * The command and values visible to {@link Argument.validate} functions while prompting.
 */
interface PromptScope {
  readonly command: Command;
  readonly values: PopulatedValues | PopulatedSingleValueType;
}

/**
 * Used as {@link ValidationContext.command} when prompting via {@link ArgumentPrompterService.promptForArguments},
 * which is not associated with a specific command.
 */
const NO_COMMAND = { name: "" } as Command;

export default class DefaultArgumentPrompterService implements ArgumentPrompterService {
  readonly #prompterService: PrompterService;

  public constructor(prompterService: PrompterService) {
    this.#prompterService = prompterService;
  }

  async promptForMissingArguments(
    parseResult: ParseResult,
  ): Promise<ParseResult> {
    if (!this.#prompterService.promptEnabled) {
      return parseResult;
    }

    const allMissingValue = parseResult.invalidArguments.every(
      (ia) => ia.reason === InvalidArgumentReason.MISSING_VALUE,
    );
    if (!allMissingValue) {
      return parseResult;
    }

    if (parseResult.invalidArguments.length === 0) {
      return parseResult;
    }

    try {
      if (isGlobalCommand(parseResult.command)) {
        return await this.#promptForGlobalCommand(parseResult);
      }
      if (isSubCommand(parseResult.command)) {
        return await this.#promptForSubCommand(parseResult);
      }
    } catch (error) {
      if ((error as Error).message === "Interrupted") {
        throw error;
      }
      return parseResult;
    }

    return parseResult;
  }

  async promptForArguments(
    args: ReadonlyArray<Option | ComplexOption>,
    existing: Values = {},
  ): Promise<Values | undefined> {
    if (!this.#prompterService.promptEnabled) {
      return undefined;
    }
    const prompted: Record<string, Values[string]> = {};
    const merged: Record<string, Values[string]> = { ...existing };
    const scope: PromptScope = {
      command: NO_COMMAND,
      values: merged as PopulatedValues,
    };

    for (const arg of args) {
      if (arg.name in existing) {
        continue;
      }
      const value = (await this.#promptForArgument(
        arg.name,
        arg,
        scope,
      )) as Values[string];
      prompted[arg.name] = value;
      merged[arg.name] = value;
    }
    return prompted as Values;
  }

  async #promptForArgument(
    name: string,
    arg: Option | Positional | ComplexOption,
    scope: PromptScope,
  ): Promise<PopulatedValues[string]> {
    if (
      "type" in arg &&
      (arg as ComplexOption).type === ComplexValueTypeName.COMPLEX
    ) {
      return await this.#promptForComplexOption(
        name,
        arg as ComplexOption,
        scope,
      );
    }
    if (DefaultArgumentPrompterService.#isArrayArgument(arg)) {
      return await this.#promptForArrayArgument(
        name,
        arg as Option | Positional,
        scope,
      );
    }
    const prompt = DefaultArgumentPrompterService.#argumentToPrompt(
      name,
      (arg as Option | Positional).description ?? name,
      arg as Argument,
      name,
      scope,
    );
    const result = await this.#prompterService.prompt(prompt);
    return DefaultArgumentPrompterService.#coerceValue(
      result.value as SingleValueType,
      (arg as Argument).type,
    );
  }

  async #promptForGlobalCommand(
    parseResult: ParseResult,
  ): Promise<ParseResult> {
    const command = parseResult.command as GlobalCommand;
    if (!command.argument) {
      return parseResult;
    }

    const prompt = DefaultArgumentPrompterService.#argumentToPrompt(
      command.name,
      command.name,
      command.argument,
      command.name,
      { command, values: undefined },
    );
    const result = await this.#prompterService.prompt(prompt);
    const value = DefaultArgumentPrompterService.#coerceValue(
      result.value as SingleValueType,
      command.argument.type,
    );

    return {
      command: parseResult.command,
      groupCommand: parseResult.groupCommand,
      populatedArgumentValues: value as PopulatedSingleValueType,
      invalidArguments: [],
      unusedArgs: parseResult.unusedArgs,
    };
  }

  async #promptForSubCommand(parseResult: ParseResult): Promise<ParseResult> {
    const command = parseResult.command as SubCommand;
    const existingValues = (parseResult.populatedArgumentValues ??
      {}) as PopulatedValues;
    const newValues: Record<string, PopulatedValues[string]> = {
      ...existingValues,
    };
    const remainingInvalid: InvalidArgument[] = [];
    const scope: PromptScope = {
      command,
      values: newValues as PopulatedValues,
    };

    for (const invalid of parseResult.invalidArguments) {
      if (
        invalid.reason !== InvalidArgumentReason.MISSING_VALUE ||
        !invalid.name
      ) {
        remainingInvalid.push(invalid);
        continue;
      }

      const arg = DefaultArgumentPrompterService.#findArgument(
        command,
        invalid.name,
      );
      if (!arg) {
        remainingInvalid.push(invalid);
        continue;
      }

      newValues[invalid.name] = await this.#promptForArgument(
        invalid.name,
        arg,
        scope,
      );
    }

    return {
      command: parseResult.command,
      groupCommand: parseResult.groupCommand,
      populatedArgumentValues: newValues as PopulatedValues,
      invalidArguments: remainingInvalid,
      unusedArgs: parseResult.unusedArgs,
    };
  }

  async #promptForComplexOption(
    name: string,
    complexOption: ComplexOption,
    scope: PromptScope,
  ): Promise<PopulatedValues> {
    const values: Record<string, PopulatedValues[string]> = {};
    let properties = complexOption.properties;
    let groupNames: ReadonlyArray<string> = [];

    if (complexOption.discriminator !== undefined) {
      const discriminator = complexOption.properties.find(
        (p) => p.name === complexOption.discriminator,
      ) as Option;
      groupNames = (discriminator.allowableValues ?? []).map(String);
      // nothing can be selected, so ask nothing and leave validation to report the option has no available values
      if (groupNames.length === 0) {
        return values as PopulatedValues;
      }
      const selected = await this.#promptForProperty(
        name,
        discriminator,
        false,
        scope,
      );
      values[discriminator.name] = selected;
      const group = complexOption.properties.find(
        (p) => p.name === String(selected),
      )!;
      values[group.name] = await this.#promptForProperty(
        name,
        group,
        false,
        scope,
      );
      properties = complexOption.properties.filter(
        (p) => p !== discriminator && !groupNames.includes(p.name),
      );
    }

    for (const prop of properties) {
      const value = await this.#promptForProperty(
        name,
        prop,
        prop.isOptional === true,
        scope,
      );
      if (value !== undefined) {
        values[prop.name] = value;
      }
    }

    return values as PopulatedValues;
  }

  /**
   * Prompts for one property of a complex option. An optional property may be left unset, in which case undefined is
   * returned. A property with a default value is always prompted, with the default preselected.
   */
  async #promptForProperty(
    name: string,
    prop: Option | ComplexOption,
    isOptional: boolean,
    scope: PromptScope,
  ): Promise<PopulatedValues[string] | undefined> {
    const propName = `${name}.${prop.name}`;
    if (
      "type" in prop &&
      (prop as ComplexOption).type === ComplexValueTypeName.COMPLEX
    ) {
      const nested = prop as ComplexOption;
      if (isOptional) {
        const include = await this.#prompterService.prompt({
          name: `${propName}_specify`,
          promptText: `Specify ${propName}?`,
          description: nested.description,
          type: PromptType.ACKNOWLEDGE,
          options: [],
        });
        if (include.value !== true) {
          return undefined;
        }
      }
      return await this.#promptForComplexOption(propName, nested, scope);
    }
    const option = prop as Option;
    const hasSingleDefault =
      option.defaultValue !== undefined && !Array.isArray(option.defaultValue);
    if (isOptional && option.defaultValue !== undefined && !hasSingleDefault) {
      return undefined;
    }
    let prompt = DefaultArgumentPrompterService.#argumentToPrompt(
      propName,
      option.description ?? propName,
      option,
      propName,
      scope,
    );
    if (hasSingleDefault) {
      const defaultValue = option.defaultValue as SingleValueType;
      prompt = {
        ...prompt,
        defaultOption: {
          displayValue: String(defaultValue),
          returnedValue: defaultValue,
        },
      };
    } else if (isOptional) {
      prompt = DefaultArgumentPrompterService.#toSkippablePrompt(prompt);
    }
    const result = await this.#prompterService.prompt(prompt);
    if (isOptional && !hasSingleDefault && result.value === "") {
      return undefined;
    }
    return DefaultArgumentPrompterService.#coerceValue(
      result.value as SingleValueType,
      option.type,
    );
  }

  async #promptForArrayArgument(
    name: string,
    arg: Option | Positional,
    scope: PromptScope,
  ): Promise<Array<SingleValueType>> {
    const values: SingleValueType[] = [];

    while (true) {
      const prompt = DefaultArgumentPrompterService.#argumentToPrompt(
        name,
        `${arg.description ?? name}${values.length > 0 ? ` [${values.length + 1}]` : ""}`,
        arg as Argument,
        name,
        scope,
      );
      const result = await this.#prompterService.prompt(prompt);
      values.push(
        DefaultArgumentPrompterService.#coerceValue(
          result.value as SingleValueType,
          (arg as Argument).type,
        ),
      );

      const addAnother: Prompt = {
        name: `${name}_more`,
        promptText: `Add another value for ${name}?`,
        type: PromptType.ACKNOWLEDGE,
        options: [],
      };
      const moreResult = await this.#prompterService.prompt(addAnother);
      if (moreResult.value !== true) {
        break;
      }
    }

    return values;
  }

  static #argumentToPrompt(
    name: string,
    description: string,
    arg: Argument,
    path: string,
    scope: PromptScope,
  ): Prompt {
    if (arg.type === ValueTypeName.BOOLEAN) {
      return {
        name,
        promptText: description,
        type: PromptType.TOGGLE,
        options: [],
      };
    }

    if (arg.allowableValues && arg.allowableValues.length > 0) {
      const options: PromptOption[] = arg.allowableValues.map((v) => ({
        displayValue: String(v),
        returnedValue: v,
      }));
      return {
        name,
        promptText: description,
        type: PromptType.SINGLE_SELECT,
        options,
      };
    }

    const validationOption: PromptOption = {
      displayValue: arg.type === ValueTypeName.SECRET ? "__SECRET__" : name,
      returnedValue: "",
      min: arg.minValueInclusive,
      max: arg.maxValueInclusive,
      validate: arg.validate
        ? (v) => {
            const value = DefaultArgumentPrompterService.#coerceValue(
              v,
              arg.type,
            );
            return arg.validate!(value, {
              argument: arg,
              path,
              values: scope.values === undefined ? value : scope.values,
              command: scope.command,
            });
          }
        : undefined,
    };

    return {
      name,
      promptText: description,
      type: PromptType.TEXT,
      options: [validationOption],
    };
  }

  /**
   * Lets an optional property's prompt be answered with an empty value (`""`), which leaves the
   * property unset: an empty default for text, an extra "(skip)" choice for a selection.
   */
  static #toSkippablePrompt(prompt: Prompt): Prompt {
    const skip: PromptOption = { displayValue: "(skip)", returnedValue: "" };
    switch (prompt.type) {
      case PromptType.TEXT:
        return {
          ...prompt,
          description: "Optional, press Enter to skip",
          defaultOption: { ...skip, displayValue: "" },
        };
      case PromptType.SINGLE_SELECT:
        return {
          ...prompt,
          defaultOption: skip,
          options: [skip, ...prompt.options],
        };
      default:
        return prompt;
    }
  }

  static #coerceValue(
    value: SingleValueType,
    type: ValueTypeName,
  ): SingleValueType {
    if (typeof value === "string") {
      switch (type) {
        case ValueTypeName.INTEGER:
          return parseInt(value, 10);
        case ValueTypeName.NUMBER:
          return parseFloat(value);
        case ValueTypeName.BOOLEAN:
          return value.toLowerCase() === "true";
      }
    }
    return value;
  }

  static #findArgument(
    command: SubCommand,
    name: string,
  ): Option | Positional | ComplexOption | undefined {
    for (const opt of command.options) {
      if (opt.name === name) return opt;
    }
    for (const pos of command.positionals) {
      if (pos.name === name) return pos;
    }
    return undefined;
  }

  static #isArrayArgument(arg: Option | Positional | ComplexOption): boolean {
    if ("isArray" in arg && (arg as Option).isArray) {
      return true;
    }
    if ("isVarargMultiple" in arg && (arg as Positional).isVarargMultiple) {
      return true;
    }
    return false;
  }
}
