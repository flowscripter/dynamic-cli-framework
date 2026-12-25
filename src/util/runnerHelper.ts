import type { PrinterService } from "@flowscripter/dynamic-cli-framework-api";
import {
  Icon,
  PRINTER_SERVICE_ID,
} from "@flowscripter/dynamic-cli-framework-api";
import type { SecretAwareParseResult } from "../runtime/parser.ts";
import type { ParseResult } from "../runtime/parser.ts";
import {
  isGlobalCommand,
  isGlobalModifierCommand,
} from "../runtime/command/CommandTypeGuards.ts";
import type { Context } from "@flowscripter/dynamic-cli-framework-api";
import { getInvalidArgumentString } from "../runtime/values/argumentValueValidation.ts";
import type { CommandRegistry } from "@flowscripter/dynamic-cli-framework-api";
import { findPossibleCommandNames } from "./helpHelper.ts";

function getCommandString(
  printerService: PrinterService,
  parseResult: ParseResult,
): string {
  const { command, groupCommand } = parseResult;

  if (groupCommand) {
    return printerService.yellow(`'${groupCommand.name}:${command.name}'`);
  }
  return printerService.yellow(`'${command.name}'`);
}

export async function printParseResultError(
  context: Context,
  parseResult: ParseResult,
  isDefaultCommand = false,
) {
  const printerService = context.getServiceById(
    PRINTER_SERVICE_ID,
  ) as PrinterService;
  const commandErrorString = isDefaultCommand
    ? "Parse error: "
    : `Parse error for command: ${getCommandString(printerService, parseResult)}`;
  const { command, invalidArguments } = parseResult;

  let errorString = "=> ";

  const skipArgName =
    isGlobalModifierCommand(command) || isGlobalCommand(command);
  const argsString = invalidArguments
    .map((arg) => getInvalidArgumentString(arg, skipArgName))
    .join(", ");
  errorString = `${errorString}${printerService.yellow(argsString)}`;

  await printerService.error(
    `${commandErrorString}\n  ${errorString}\n\n`,
    Icon.FAILURE,
  );
}

export async function printCommandExecutionError(
  context: Context,
  parseResult: ParseResult,
  err: Error,
  isDefaultCommand = false,
) {
  const printerService = context.getServiceById(
    PRINTER_SERVICE_ID,
  ) as PrinterService;
  const commandErrorString = isDefaultCommand
    ? "Execution error: "
    : `Execution error for command: ${getCommandString(printerService, parseResult)}`;
  if (err !== undefined) {
    await printerService.error(
      `${commandErrorString}\n  => ${printerService.yellow(err.message)}\n\n`,
      Icon.FAILURE,
    );
  } else {
    await printerService.error(
      `${commandErrorString}\n  => ${printerService.yellow("error is undefined")}\n\n`,
      Icon.FAILURE,
    );
  }
}

export async function printRuntimeError(context: Context, err: Error) {
  const printerService = context.getServiceById(
    PRINTER_SERVICE_ID,
  ) as PrinterService;
  await printerService.error(
    `Execution error: \n  => ${printerService.yellow(err.message)}\n\n`,
    Icon.FAILURE,
  );
}

export async function printNoCommandSpecifiedError(context: Context) {
  const printerService = context.getServiceById(
    PRINTER_SERVICE_ID,
  ) as PrinterService;
  await printerService.error("No command specified\n\n");
}

export async function printNoCommandRecognisedError(
  context: Context,
  commandRegistry: CommandRegistry,
  availableArgs: ReadonlyArray<string>,
) {
  const printerService = context.getServiceById(
    PRINTER_SERVICE_ID,
  ) as PrinterService;
  await printerService.error("No command recognised\n\n");

  if (availableArgs.length > 0) {
    const groupCommands = commandRegistry
      .getGroupCommands()
      .filter((command) => !command.disableGenericHelpDisplay);
    const subCommands = commandRegistry
      .getSubCommands()
      .filter((command) => !command.disableGenericHelpDisplay);

    const allPossibleCommandNames: string[] = [];
    for (const arg of availableArgs) {
      // look for other possible matches
      const possibleCommandNames = findPossibleCommandNames(
        arg,
        groupCommands,
        subCommands,
      );
      // add the possible command names to the list if not already present
      for (const possibleCommandName of possibleCommandNames) {
        if (!allPossibleCommandNames.includes(possibleCommandName)) {
          allPossibleCommandNames.push(possibleCommandName);
        }
      }
    }

    if (allPossibleCommandNames.length > 0) {
      await printerService.print(
        `Possible matches: ${allPossibleCommandNames.join(", ")}\n\n`,
        Icon.INFORMATION,
      );
    }
  }
}

export async function printUnusedArgsWarning(
  context: Context,
  overallUnusedArgs: ReadonlyArray<string>,
) {
  const printerService = context.getServiceById(
    PRINTER_SERVICE_ID,
  ) as PrinterService;
  if (overallUnusedArgs.length === 1) {
    await printerService.warn(
      `Unused arg: ${overallUnusedArgs[0]}\n\n`,
      Icon.ALERT,
    );
  } else {
    await printerService.warn(
      `Unused args: ${overallUnusedArgs.join(" ")}\n\n`,
      Icon.ALERT,
    );
  }
}

export async function printSecretArgsWarning(
  context: Context,
  parseResult: SecretAwareParseResult,
) {
  const secretArgumentNames = parseResult.secretArgumentNames;
  if (!secretArgumentNames || secretArgumentNames.length === 0) {
    return;
  }
  const printerService = context.getServiceById(
    PRINTER_SERVICE_ID,
  ) as PrinterService;
  await printerService.warn(
    `SECRET value passed as a plain argument: ${secretArgumentNames.join(", ")}. ` +
      "This is not recommended as it may be exposed via shell history and process listings. " +
      "Use an environment variable, a prompt or a configuration file default instead.\n\n",
    Icon.ALERT,
  );
}
