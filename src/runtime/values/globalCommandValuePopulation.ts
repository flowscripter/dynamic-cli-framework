import type { GlobalCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { GlobalCommandValuePopulationResult } from "./ValuePopulationResult.ts";
import { ValueTypeName } from "@flowscripter/dynamic-cli-framework-api";
import type { PopulatedSingleValueType } from "@flowscripter/dynamic-cli-framework-api";
import getLogger from "../../util/logger.ts";
import { REDACTED } from "../../util/secretRedaction.ts";
import { InvalidArgumentReason } from "@flowscripter/dynamic-cli-framework-api";

const logger = getLogger("globalCommandValuePopulation");

/**
 * Attempt to populate a {@link ValueType} for the provided {@link GlobalCommand} using the provided potential args.
 *
 * @param globalCommand the {@link GlobalCommand} for which {@link Values} values should be populated.
 * @param potentialArgs the potential args to use for population.
 * @param defaultValue optional default value to use for population before parsing the provided arguments.
 */
export default function populateGlobalCommandValue(
  globalCommand: GlobalCommand,
  potentialArgs: ReadonlyArray<string>,
  defaultValue: PopulatedSingleValueType,
): GlobalCommandValuePopulationResult {
  const argument = globalCommand.argument!;
  const isSecret = argument.type === ValueTypeName.SECRET;
  logger.debug(() => {
    const message = `Populating value for global command: '${globalCommand.name}' using potential args: ${(isSecret
      ? potentialArgs
          .slice(0, 1)
          .map(() => REDACTED)
          .concat(potentialArgs.slice(1))
      : potentialArgs
    ).join(" ")}`;
    if (defaultValue !== undefined) {
      return `${message} and configured value: '${isSecret ? REDACTED : defaultValue}'`;
    }
    return message;
  });

  // default to defined argument default value
  let populatedArgumentValue = argument.defaultValue;

  // override with provided configured value
  if (defaultValue !== undefined) {
    populatedArgumentValue = defaultValue;
  }
  let unusedArgs: Array<string> = [];

  if (potentialArgs.length > 0) {
    const firstPotentialArg = potentialArgs[0];

    // don't use potentialArg if it cannot be a boolean value...
    if (argument.type === ValueTypeName.BOOLEAN) {
      const firstPotentialArgLower = firstPotentialArg!.toLowerCase();

      if (
        firstPotentialArgLower !== "true" &&
        firstPotentialArgLower !== "false"
      ) {
        // ...instead, use the fact that the argument is present as the value true
        return {
          populatedArgumentValue: "true",
          unusedArgs: potentialArgs,
        };
      }
    }
    // otherwise override with parsed argument value
    populatedArgumentValue = firstPotentialArg;
    unusedArgs = potentialArgs.slice(1);
  } // check if argument type is boolean and therefore command being specified is an implicit value of true
  else if (
    argument.type === ValueTypeName.BOOLEAN &&
    (populatedArgumentValue === undefined || argument.defaultValue === false)
  ) {
    return {
      populatedArgumentValue: "true",
      unusedArgs,
    };
  }

  // check if there is no value and the global command argument is not optional
  if (populatedArgumentValue === undefined && !argument.isOptional) {
    return {
      populatedArgumentValue,
      unusedArgs,
      invalidArgument: {
        name: globalCommand.name,
        reason: InvalidArgumentReason.MISSING_VALUE,
      },
    };
  }

  return {
    populatedArgumentValue,
    unusedArgs,
    ...(isSecret &&
      potentialArgs.length > 0 && {
        secretArgumentNames: [globalCommand.name],
      }),
  };
}
