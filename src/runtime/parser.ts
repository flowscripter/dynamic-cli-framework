import type {
  ValueType,
  PopulatedSingleValueType,
  PopulatedValues,
} from "@flowscripter/dynamic-cli-framework-api";
import type { InvalidArgument } from "@flowscripter/dynamic-cli-framework-api";
import type { ParseResult } from "@flowscripter/dynamic-cli-framework-api";
import type { CommandClause } from "./scanner.ts";
import populateGlobalCommandValue from "./values/globalCommandValuePopulation.ts";
import {
  validateGlobalCommandArgumentValue,
  validateOptionValue,
  validatePositionalValue,
  runCustomValidation,
  type DeferredCustomValidation,
} from "./values/argumentValueValidation.ts";
import getLogger from "../util/logger.ts";
import {
  redactGlobalCommandValue,
  redactInvalidArguments,
  redactSubCommandValues,
} from "../util/secretRedaction.ts";
import populateSubCommandValues from "./values/subCommandValuePopulation.ts";
import type { GlobalCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { SubCommand } from "@flowscripter/dynamic-cli-framework-api";
import { isSubCommand } from "./command/CommandTypeGuards.ts";

const logger = getLogger("parser");

export type { ParseResult } from "@flowscripter/dynamic-cli-framework-api";

/**
 * A {@link ParseResult} which also reports any SECRET arguments supplied as plain command line arguments.
 */
export type SecretAwareParseResult = ParseResult & {
  readonly secretArgumentNames?: ReadonlyArray<string>;
};

/**
 * Validates and converts the populated values of the provided {@link SubCommand} in place, including custom validation.
 */
function validateSubCommandValues(
  command: SubCommand,
  populatedArgumentValues: PopulatedValues,
  invalidArguments: Array<InvalidArgument>,
): void {
  const deferred: Array<DeferredCustomValidation> = [];
  // validate the option values
  command.options.forEach((option) => {
    const validatedValue = validateOptionValue(
      option,
      populatedArgumentValues[option.name] || option.defaultValue,
      invalidArguments,
      deferred,
    );
    if (validatedValue !== undefined) {
      populatedArgumentValues[option.name] = validatedValue;
    }
  });

  logger.debug(
    "Command arguments after options validated: %O with invalid args: %O",
    redactSubCommandValues(command, populatedArgumentValues),
    redactInvalidArguments(invalidArguments),
  );

  if (invalidArguments.length === 0) {
    // validate the positional values
    command.positionals.forEach((positional) => {
      const validatedValue = validatePositionalValue(
        positional,
        populatedArgumentValues[positional.name] as ValueType,
        invalidArguments,
        deferred,
      );
      if (validatedValue !== undefined) {
        populatedArgumentValues[positional.name] = validatedValue;
      }
    });
    if (invalidArguments.length === 0) {
      // custom validators run once all built-in validation has passed and see all values
      runCustomValidation(
        deferred,
        command,
        populatedArgumentValues,
        invalidArguments,
      );
    }
    logger.debug(
      "Command arguments after positionals validated: %O with invalid args: %O",
      redactSubCommandValues(command, populatedArgumentValues),
      redactInvalidArguments(invalidArguments),
    );
  }
}

/**
 * Validates the values of a {@link ParseResult} which has no invalid arguments, but whose values were not produced
 * by parsing (for example values gathered by prompting), in the same way as values parsed from the command line.
 *
 * @param parseResult the {@link ParseResult} to validate.
 * @returns a {@link ParseResult} with the validated and converted values and any invalid arguments found.
 */
export function validateParseResultValues(
  parseResult: ParseResult,
): ParseResult {
  const invalidArguments: Array<InvalidArgument> = [];
  if (isSubCommand(parseResult.command)) {
    const populatedArgumentValues = {
      ...((parseResult.populatedArgumentValues ?? {}) as PopulatedValues),
    };
    validateSubCommandValues(
      parseResult.command,
      populatedArgumentValues,
      invalidArguments,
    );
    return { ...parseResult, populatedArgumentValues, invalidArguments };
  }
  const command = parseResult.command as GlobalCommand;
  if (!command.argument) {
    return parseResult;
  }
  const deferred: Array<DeferredCustomValidation> = [];
  let populatedArgumentValue =
    parseResult.populatedArgumentValues as PopulatedSingleValueType;
  const validatedValue = validateGlobalCommandArgumentValue(
    command,
    populatedArgumentValue,
    invalidArguments,
    deferred,
  );
  if (validatedValue !== undefined) {
    populatedArgumentValue = validatedValue;
  }
  if (invalidArguments.length === 0) {
    runCustomValidation(
      deferred,
      command,
      populatedArgumentValue,
      invalidArguments,
    );
  }
  return {
    ...parseResult,
    populatedArgumentValues: populatedArgumentValue,
    invalidArguments,
  };
}

/**
 * Parse the arguments for the specified {@link CommandClause} assuming it contains a {@link SubCommand}.
 *
 * @param commandClause the clause to parse.
 * @param defaultValues optional default {@link PopulatedValues} to use for population before parsing the provided arguments.
 */
export function parseSubCommandClause(
  commandClause: CommandClause,
  defaultValues?: PopulatedValues,
): SecretAwareParseResult {
  const command = commandClause.command as SubCommand;
  const potentialArgs = commandClause.potentialArgs;
  const groupCommand = commandClause.groupCommand;

  const invalidArguments: Array<InvalidArgument> = [];

  // check if we need to process any arguments at all
  if (command.options.length === 0 && command.positionals.length === 0) {
    return {
      command,
      groupCommand,
      populatedArgumentValues: {},
      invalidArguments,
      unusedArgs: potentialArgs,
    };
  }

  const {
    populatedArgumentValues,
    unusedArgs,
    invalidArgument,
    secretArgumentNames,
  } = populateSubCommandValues(command, potentialArgs, defaultValues);

  if (invalidArgument) {
    invalidArguments.push(invalidArgument);
  }

  if (invalidArguments.length === 0) {
    validateSubCommandValues(
      command,
      populatedArgumentValues,
      invalidArguments,
    );
  }
  const secrets = secretArgumentNames ? { secretArgumentNames } : {};
  if (groupCommand) {
    return {
      command,
      populatedArgumentValues,
      groupCommand,
      invalidArguments,
      unusedArgs,
      ...secrets,
    };
  }
  return {
    command,
    populatedArgumentValues,
    invalidArguments,
    unusedArgs: unusedArgs,
    ...secrets,
  };
}

/**
 * Parse the arguments for the specified {@link CommandClause} assuming it contains a {@link GlobalCommand} or {@link GlobalModifierCommand}.
 *
 * @param commandClause the clause to parse.
 * @param defaultValue optional default {@link PopulatedSingleValueType} to use for population before parsing the provided arguments.
 */
export function parseGlobalCommandClause(
  commandClause: CommandClause,
  defaultValue?: PopulatedSingleValueType,
): SecretAwareParseResult {
  const command = commandClause.command as GlobalCommand;
  const potentialArgs = commandClause.potentialArgs;
  const invalidArguments: Array<InvalidArgument> = [];

  // check if we need to process an argument at all
  if (!command.argument) {
    return {
      command,
      populatedArgumentValues: undefined,
      invalidArguments,
      unusedArgs: potentialArgs,
    };
  }

  const globalCommandValue = populateGlobalCommandValue(
    command,
    potentialArgs,
    defaultValue,
  );
  let { populatedArgumentValue } = globalCommandValue;
  const { unusedArgs, invalidArgument, secretArgumentNames } =
    globalCommandValue;

  if (invalidArgument) {
    invalidArguments.push(invalidArgument);
  }

  logger.debug(
    "Command arguments for command: %s after value population: %O with invalid args: %O and unused args: %O",
    command.name,
    redactGlobalCommandValue(command, populatedArgumentValue),
    redactInvalidArguments(invalidArguments),
    unusedArgs,
  );

  // don't validate the value if the argument is already invalid
  if (invalidArguments.length === 0) {
    const deferred: Array<DeferredCustomValidation> = [];
    const validatedValue = validateGlobalCommandArgumentValue(
      command,
      populatedArgumentValue,
      invalidArguments,
      deferred,
    );
    if (validatedValue !== undefined) {
      populatedArgumentValue = validatedValue;
    }
    if (invalidArguments.length === 0) {
      runCustomValidation(
        deferred,
        command,
        populatedArgumentValue,
        invalidArguments,
      );
    }
  }

  logger.debug(
    "Command arguments for command: %s after value validation: %O with invalid args: %O",
    command.name,
    redactGlobalCommandValue(command, populatedArgumentValue),
    redactInvalidArguments(invalidArguments),
  );

  return {
    command,
    populatedArgumentValues: populatedArgumentValue,
    invalidArguments,
    unusedArgs,
    ...(secretArgumentNames && { secretArgumentNames }),
  };
}
