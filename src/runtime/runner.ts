import type { Context } from "@flowscripter/dynamic-cli-framework-api";
import type { RunResult } from "@flowscripter/dynamic-cli-framework-api";
import {
  InvalidArgumentReason,
  RunState,
  ValueTypeName,
} from "@flowscripter/dynamic-cli-framework-api";
import type { CommandRegistry } from "@flowscripter/dynamic-cli-framework-api";
import { isGlobalCommand, isSubCommand } from "./command/CommandTypeGuards.ts";
import type {
  SingleValueType,
  Values,
  PopulatedSingleValueType,
  PopulatedValues,
} from "@flowscripter/dynamic-cli-framework-api";
import getLogger from "../util/logger.ts";
import {
  printCommandExecutionError,
  printNoCommandRecognisedError,
  printNoCommandSpecifiedError,
  printParseResultError,
  printSecretArgsWarning,
  printUnusedArgsWarning,
} from "../util/runnerHelper.ts";
import {
  scanForGlobalModifierCommandClauses,
  scanForNonModifierCommandClause,
} from "./scanner.ts";
import type { ServiceProviderRegistry } from "@flowscripter/dynamic-cli-framework-api";
import {
  parseGlobalCommandClause,
  type ParseResult,
  parseSubCommandClause,
  validateParseResultValues,
} from "./parser.ts";
import type ConfigurationServiceProvider from "../service/configuration/ConfigurationServiceProvider.ts";
import type KeyValueServiceProvider from "../service/configuration/KeyValueServiceProvider.ts";
import type { GlobalModifierCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { GroupCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { SubCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { GlobalCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { Command } from "@flowscripter/dynamic-cli-framework-api";
import type { ArgumentPrompterService } from "@flowscripter/dynamic-cli-framework-api";
import { ARGUMENT_PROMPTER_SERVICE_ID } from "@flowscripter/dynamic-cli-framework-api";
import type { StartupTask } from "@flowscripter/dynamic-cli-framework-api";
import type { ServiceProvider } from "@flowscripter/dynamic-cli-framework-api";
import DefaultStartupService from "../service/startup/DefaultStartupService.ts";
import { sortByPriority } from "./lifecycle/PriorityTaskList.ts";
import { trackBackgroundTask } from "./lifecycle/BackgroundTasks.ts";
import { UPGRADE_SERVICE_ID } from "@flowscripter/dynamic-cli-framework-api";
import DefaultUpgradeService from "../service/upgrade/DefaultUpgradeService.ts";
import { UpgradeSubCommand } from "../service/upgrade/command/UpgradeSubCommand.ts";
import type { CommandClause } from "./scanner.ts";

const logger = getLogger("runner");

/**
 * The {@link RunResult} returned by {@link run}, with `exitRequested` set when a startup task ended
 * the run early by returning an `exitRequest`.
 */
export type RunnerResult = RunResult & { readonly exitRequested?: true };

/**
 * Work out, without parsing values against defaults or executing anything, the non-modifier
 * {@link CommandClause} the provided arguments select. GlobalModifierCommands are scanned group by
 * group in the order {@link run} scans them, followed by those not provided by a service, so
 * arguments consumed as modifier values are not mistaken for a command name.
 *
 * @param args the command line arguments.
 * @param modifierCommandGroups the GlobalModifierCommands of each startup task, in run order.
 * @param commandRegistry the {@link CommandRegistry} holding the currently registered commands.
 */
export function findSpecifiedNonModifierCommandClause(
  args: ReadonlyArray<string>,
  modifierCommandGroups: ReadonlyArray<ReadonlyArray<GlobalModifierCommand>>,
  commandRegistry: CommandRegistry,
): CommandClause | undefined {
  let availableArgs: ReadonlyArray<ReadonlyArray<string>> = [args];
  const groups = [
    ...modifierCommandGroups,
    Array.from(
      commandRegistry
        .getGlobalModifierCommandsByNameNotProvidedByService()
        .values(),
    ),
  ];
  for (const group of groups) {
    if (group.length === 0) {
      continue;
    }
    const scanResult = scanForGlobalModifierCommandClauses(
      availableArgs,
      new Map(group.map((command) => [command.name, command])),
      new Map(
        group
          .filter(
            (
              command,
            ): command is GlobalModifierCommand & { shortAlias: string } =>
              Boolean(command.shortAlias),
          )
          .map((command) => [command.shortAlias, command]),
      ),
    );
    const unusedArgSequences = [...scanResult.unusedArgSequences];
    for (const clause of scanResult.globalModifierCommandClauses ?? []) {
      const { unusedArgs } = parseGlobalCommandClause(clause);
      if (unusedArgs.length > 0) {
        unusedArgSequences.push(unusedArgs);
      }
    }
    availableArgs = unusedArgSequences;
  }
  return scanForNonModifierCommandClause(
    availableArgs,
    commandRegistry.getNonModifierCommandsByName(),
    commandRegistry.getGlobalCommandsByShortAlias(),
    commandRegistry.getGroupAndMemberCommandsByJoinedName(),
  ).nonModifierCommandClause;
}

/**
 * Wrap a {@link ServiceProvider}'s `initService()` call as a {@link StartupTask} so it can be
 * merged with directly-registered {@link StartupTask}s (e.g. the banner task) into a single
 * priority-ordered sequence.
 */
function toProviderStartupTask(
  serviceProvider: ServiceProvider,
  commandRegistry: CommandRegistry,
): StartupTask {
  return {
    id: serviceProvider.serviceId,
    priority: serviceProvider.servicePriority,
    mode: "blocking",
    modifierCommands: Array.from(
      commandRegistry
        .getGlobalModifierCommandsByNameProvidedByService(
          serviceProvider.serviceId,
        )
        .values(),
    ),
    run: (context: Context) => serviceProvider.initService(context),
  };
}

/**
 * Prompts for the missing arguments of the provided {@link ParseResult} if an {@link ArgumentPrompterService} is
 * available. Prompted values are validated like command line values, so the returned {@link ParseResult} may still
 * contain invalid arguments. Returns undefined if prompting was not possible.
 */
async function attemptPromptForMissingArguments(
  parseResult: ParseResult,
  context: Context,
): Promise<ParseResult | undefined> {
  if (!context.doesServiceExist(ARGUMENT_PROMPTER_SERVICE_ID)) {
    return undefined;
  }
  const service = context.getServiceById(
    ARGUMENT_PROMPTER_SERVICE_ID,
  ) as ArgumentPrompterService;
  try {
    const updated = await service.promptForMissingArguments(parseResult);
    if (updated.invalidArguments.length === 0) {
      return validateParseResultValues(updated);
    }
  } catch (error) {
    if ((error as Error).message === "Interrupted") {
      throw error;
    }
    return undefined;
  }
  return undefined;
}

/**
 * Execute the {@link Command} with arguments contained in the provided {@link ParseResult}.
 *
 * @param parseResult the {@link ParseResult} to execute.
 * @param context the {@link Context} to use.
 * @param keyValueServiceProvider optional {@link KeyValueServiceProvider} to use to get a scope-decorated {@link Context}.
 * @param isDefaultCommand whether the command is the default command for the CLI.
 */
async function executeParsedCommand(
  parseResult: ParseResult,
  context: Context,
  keyValueServiceProvider: KeyValueServiceProvider | undefined,
  isDefaultCommand = false,
): Promise<RunResult> {
  try {
    if (parseResult.groupCommand !== undefined) {
      logger.debug(
        "Executing group command with name: %s",
        parseResult!.groupCommand!.name,
      );
      const groupContext = keyValueServiceProvider
        ? keyValueServiceProvider.getContextForScope(
            context,
            "command",
            parseResult!.groupCommand!.name,
          )
        : context;
      await parseResult.groupCommand.execute(groupContext);
    }

    logger.debug(
      "Executing command with name: %s and args: %O",
      parseResult!.command.name,
      parseResult!.populatedArgumentValues,
    );

    const commandScopeKey = parseResult.groupCommand
      ? `${parseResult.groupCommand.name}:${parseResult.command.name}`
      : parseResult.command.name;
    const commandContext = keyValueServiceProvider
      ? keyValueServiceProvider.getContextForScope(
          context,
          "command",
          commandScopeKey,
        )
      : context;
    if (isSubCommand(parseResult.command)) {
      await parseResult.command.execute(
        commandContext,
        parseResult.populatedArgumentValues as Values,
      );
    } else {
      await (parseResult.command as GlobalCommand).execute(
        commandContext,
        parseResult.populatedArgumentValues as SingleValueType,
      );
    }
  } catch (err) {
    if ((err as Error).message === "Interrupted") {
      throw err;
    }
    await printCommandExecutionError(
      context,
      parseResult,
      err as Error,
      isDefaultCommand,
    );
    return {
      runState: RunState.EXECUTION_ERROR,
      command: parseResult.command,
      error: err as Error,
    };
  }

  return {
    runState: RunState.SUCCESS,
  };
}

/**
 * Parse arguments and execute any of the specified {@link GlobalModifierCommand} instances with specified argument values.
 *
 * @param availableArgSequences the list of argument sequences to process.
 * @param unusedArgSequences an array to which any unused argument sequences will be added.
 * @param globalModifierCommandsByName a map of non-modifier {@link Command} instances by name to parse for.
 * @param globalModifierCommandsByShortAlias a map of {@link GlobalModifierCommand} instances by short alias to use when scanning.
 * @param configurationServiceProvider optional {@link ConfigurationServiceProvider} to use to get default argument values.
 * @param keyValueServiceProvider optional {@link KeyValueServiceProvider} to use to get a scope-decorated {@link Context}.
 * @param context the {@link Context} to use.
 */
async function findAndExecuteGlobalModifierCommands(
  availableArgSequences: ReadonlyArray<ReadonlyArray<string>>,
  unusedArgSequences: Array<ReadonlyArray<string>>,
  globalModifierCommandsByName: ReadonlyMap<string, GlobalModifierCommand>,
  globalModifierCommandsByShortAlias: ReadonlyMap<
    string,
    GlobalModifierCommand
  >,
  configurationServiceProvider: ConfigurationServiceProvider | undefined,
  keyValueServiceProvider: KeyValueServiceProvider | undefined,
  context: Context,
): Promise<RunResult | undefined> {
  // build a list of GlobalModifierCommands to execute
  const globalModifierCommandParseResults: Array<ParseResult> = [];

  // maintain a list of remaining GlobalModifierCommands to scan
  let remainingGlobalModifierCommands = Array.from(
    globalModifierCommandsByName.values(),
  );
  const scanResult = scanForGlobalModifierCommandClauses(
    availableArgSequences,
    globalModifierCommandsByName,
    globalModifierCommandsByShortAlias,
  );

  // add any unused args back to the list of still available args for next scan operation
  unusedArgSequences.push(...scanResult.unusedArgSequences);

  if (scanResult.globalModifierCommandClauses) {
    for (const globalModifierCommandClause of scanResult.globalModifierCommandClauses) {
      // a modifier specified on the command line which requires a non-boolean value but was given none is a
      // missing value error, even if a default value is defined or configured
      const argument = (
        globalModifierCommandClause.command as GlobalModifierCommand
      ).argument;
      if (
        argument &&
        argument.type !== ValueTypeName.BOOLEAN &&
        !argument.isOptional &&
        globalModifierCommandClause.potentialArgs.length === 0
      ) {
        const parseResult: ParseResult = {
          command: globalModifierCommandClause.command,
          populatedArgumentValues: undefined,
          invalidArguments: [
            {
              name: globalModifierCommandClause.command.name,
              reason: InvalidArgumentReason.MISSING_VALUE,
            },
          ],
          unusedArgs: [],
        };
        await printParseResultError(context, parseResult);
        return {
          runState: RunState.PARSE_ERROR,
          command: parseResult.command,
          invalidArguments: parseResult.invalidArguments,
        };
      }

      // parse and fast fail on error
      const defaultArgumentValues = configurationServiceProvider
        ? await configurationServiceProvider.getDefaultArgumentValues(
            context.cliConfig,
            globalModifierCommandClause.command,
          )
        : undefined;
      const parseResult = parseGlobalCommandClause(
        globalModifierCommandClause,
        defaultArgumentValues as PopulatedSingleValueType,
      );
      await printSecretArgsWarning(context, parseResult);

      if (parseResult.invalidArguments.length > 0) {
        await printParseResultError(context, parseResult);
        return {
          runState: RunState.PARSE_ERROR,
          command: parseResult.command,
          invalidArguments: parseResult.invalidArguments,
        };
      }

      // add any unused args back to the list of still available args for next scan operation
      if (parseResult.unusedArgs.length > 0) {
        unusedArgSequences.push(parseResult.unusedArgs);
      }

      // add the clause to the list of clauses to execute
      globalModifierCommandParseResults.push(parseResult);

      // remove current GlobalModifierCommand from the list which we will later continue to
      // scan for as a default command in the ConfigurationServiceProvider
      remainingGlobalModifierCommands = remainingGlobalModifierCommands.filter(
        (command) => command.name !== globalModifierCommandClause.command.name,
      );
    }
  }

  // scan for remaining GlobalModifierCommand with default argument values in the ConfigurationServiceProvider
  for (const globalModifierCommand of remainingGlobalModifierCommands) {
    // if there is a config entry run this by default even though no arguments were provided on the command line
    const defaultArgumentValues = configurationServiceProvider
      ? await configurationServiceProvider.getDefaultArgumentValues(
          context.cliConfig,
          globalModifierCommand,
        )
      : undefined;

    if (defaultArgumentValues !== undefined) {
      // parse and fast fail on error
      const parseResult = parseGlobalCommandClause(
        {
          command: globalModifierCommand,
          potentialArgs: [],
        },
        defaultArgumentValues as PopulatedSingleValueType,
      );

      if (parseResult.invalidArguments.length > 0) {
        await printParseResultError(context, parseResult);
        return {
          runState: RunState.PARSE_ERROR,
          command: parseResult.command,
          invalidArguments: parseResult.invalidArguments,
        };
      }

      // add the clause to the list of clauses to execute
      globalModifierCommandParseResults.push(parseResult);
    }
  }

  // execute GlobalModifierCommand clauses in executePriority order
  globalModifierCommandParseResults.sort(
    (a, b) =>
      (b.command as GlobalModifierCommand).executePriority -
      (a.command as GlobalModifierCommand).executePriority,
  );
  for (const parseResult of globalModifierCommandParseResults) {
    // execute and fast fail on error
    const runResult = await executeParsedCommand(
      parseResult,
      context,
      keyValueServiceProvider,
    );
    if (runResult.runState !== RunState.SUCCESS) {
      return runResult;
    }
  }
}

/**
 * Parse arguments and execute at most one of the specified non-modifier {@link Command} instances with specified argument values.
 *
 * @param availableArgs the list of argument sequences to process.
 * @param unusedArgs an array to which any unused argument sequences will be added.
 * @param nonModifierCommandsByName the map of non-modifier {@link Command} instances by name to parse for.
 * @param globalCommandsByShortAlias the map of {@link GlobalCommand} instances by short alias to use when scanning.
 * @param groupAndMemberCommandsByJoinedName optional map of {@link GroupCommand} and member {@link SubCommand} instances to use when scanning.
 * @param configurationServiceProvider optional {@link ConfigurationServiceProvider} to use to get default argument values.
 * @param keyValueServiceProvider optional {@link KeyValueServiceProvider} to use to get a scope-decorated {@link Context}.
 * @param context the {@link Context} to use.
 */
async function findAndExecuteNonModifierCommand(
  availableArgs: ReadonlyArray<ReadonlyArray<string>>,
  unusedArgs: Array<ReadonlyArray<string>>,
  nonModifierCommandsByName: ReadonlyMap<string, Command>,
  globalCommandsByShortAlias: ReadonlyMap<string, GlobalCommand>,
  groupAndMemberCommandsByJoinedName:
    | ReadonlyMap<string, { groupCommand: GroupCommand; command: SubCommand }>
    | undefined,
  configurationServiceProvider: ConfigurationServiceProvider | undefined,
  keyValueServiceProvider: KeyValueServiceProvider | undefined,
  context: Context,
): Promise<RunResult | undefined> {
  let parseResult: ParseResult | undefined;

  const scanResult = scanForNonModifierCommandClause(
    availableArgs,
    nonModifierCommandsByName,
    globalCommandsByShortAlias,
    groupAndMemberCommandsByJoinedName,
  );

  // add any unused args back to the list of still available args for next scan operation
  unusedArgs.push(...scanResult.unusedArgSequences);

  if (scanResult.nonModifierCommandClause) {
    const defaultArgumentValues = configurationServiceProvider
      ? await configurationServiceProvider.getDefaultArgumentValues(
          context.cliConfig,
          scanResult.nonModifierCommandClause.command,
          scanResult.nonModifierCommandClause.groupCommand,
        )
      : undefined;

    if (isGlobalCommand(scanResult.nonModifierCommandClause.command)) {
      parseResult = parseGlobalCommandClause(
        scanResult.nonModifierCommandClause,
        defaultArgumentValues as PopulatedSingleValueType,
      );
    } else {
      parseResult = parseSubCommandClause(
        scanResult.nonModifierCommandClause,
        defaultArgumentValues as PopulatedValues,
      );
    }
    await printSecretArgsWarning(context, parseResult);

    if (parseResult.invalidArguments.length > 0) {
      const prompted = await attemptPromptForMissingArguments(
        parseResult,
        context,
      );
      if (prompted?.invalidArguments.length === 0) {
        parseResult = prompted;
      } else {
        const failed = prompted ?? parseResult;
        await printParseResultError(context, failed);
        return {
          runState: RunState.PARSE_ERROR,
          command: failed.command,
          invalidArguments: failed.invalidArguments,
        };
      }
    }

    // add any unused args back to the list of still unused args
    if (parseResult.unusedArgs.length > 0) {
      unusedArgs.push(parseResult.unusedArgs);
    }
  } else {
    // scan for a non-modifier Command with default argument values in the ConfigurationServiceProvider
    for (const nonModifierCommand of nonModifierCommandsByName.values()) {
      // if there is a config entry run this by default even though no arguments were provided on the command line
      const defaultArgumentValues = configurationServiceProvider
        ? await configurationServiceProvider.getDefaultArgumentValues(
            context.cliConfig,
            nonModifierCommand,
          )
        : undefined;

      if (defaultArgumentValues !== undefined) {
        if (isGlobalCommand(nonModifierCommand)) {
          parseResult = parseGlobalCommandClause(
            {
              command: nonModifierCommand,
              potentialArgs: [],
            },
            defaultArgumentValues as PopulatedSingleValueType,
          );
        } else {
          parseResult = parseSubCommandClause(
            {
              command: nonModifierCommand,
              potentialArgs: [],
            },
            defaultArgumentValues as PopulatedValues,
          );
        }

        if (parseResult.invalidArguments.length > 0) {
          const prompted = await attemptPromptForMissingArguments(
            parseResult,
            context,
          );
          if (prompted?.invalidArguments.length === 0) {
            parseResult = prompted;
          } else {
            const failed = prompted ?? parseResult;
            await printParseResultError(context, failed);
            return {
              runState: RunState.PARSE_ERROR,
              command: failed.command,
              invalidArguments: failed.invalidArguments,
            };
          }
        }

        break;
      }
    }
  }

  // give up if still nothing found
  if (parseResult === undefined) {
    return;
  }

  // warn on unused args
  if (unusedArgs.length > 0) {
    await printUnusedArgsWarning(context, unusedArgs.flat());
  }

  return executeParsedCommand(parseResult, context, keyValueServiceProvider);
}

/**
 * Assume provided command in use and parse arguments and execute with specified argument values if valid.
 *
 * @param availableArgs the list of argument sequences to process.
 * @param unusedArgs an array to which any unused argument sequences will be added.
 * @param defaultNonModifierCommand the default non-modifier {@link Command} to use.
 * @param configurationServiceProvider optional {@link ConfigurationServiceProvider} to use to get default argument values.
 * @param keyValueServiceProvider optional {@link KeyValueServiceProvider} to use to get a scope-decorated {@link Context}.
 * @param context the {@link Context} to use.
 */
async function findAndExecuteDefaultNonModifierCommand(
  availableArgs: ReadonlyArray<ReadonlyArray<string>>,
  unusedArgs: Array<ReadonlyArray<string>>,
  defaultNonModifierCommand: Command,
  configurationServiceProvider: ConfigurationServiceProvider | undefined,
  keyValueServiceProvider: KeyValueServiceProvider | undefined,
  context: Context,
): Promise<RunResult | undefined> {
  const defaultArgumentValues = configurationServiceProvider
    ? await configurationServiceProvider.getDefaultArgumentValues(
        context.cliConfig,
        defaultNonModifierCommand,
      )
    : undefined;
  const isGlobal = isGlobalCommand(defaultNonModifierCommand);
  let parseResult: ParseResult | undefined;

  // save invalid args to report them if no valid command is found
  let lastErroneousParseResult;

  // create a dummy clause using the default command for each arg sequence
  for (const argSequence of availableArgs) {
    // if already successfully parsed a clause, cycle through remaining arg sequences to add them to unusedArgs
    if (parseResult) {
      unusedArgs.push(argSequence);
      continue;
    }
    if (isGlobal) {
      parseResult = parseGlobalCommandClause(
        {
          command: defaultNonModifierCommand,
          potentialArgs: [...argSequence],
        },
        defaultArgumentValues as PopulatedSingleValueType,
      );
    } else {
      parseResult = parseSubCommandClause(
        {
          command: defaultNonModifierCommand,
          potentialArgs: [...argSequence],
        },
        defaultArgumentValues as PopulatedValues,
      );
    }
    await printSecretArgsWarning(context, parseResult);

    // add any unused args back to the list of still unused args
    if (parseResult.unusedArgs.length > 0) {
      unusedArgs.push(parseResult.unusedArgs);
    }

    if (parseResult.invalidArguments.length > 0) {
      lastErroneousParseResult = parseResult;
      parseResult = undefined;
    }
  }

  // even though no arguments were provided on the command line, run the command by default
  // if there are no arguments for the command or there is a config entry
  let commandHasNoArgs;
  if (isGlobal) {
    commandHasNoArgs =
      (defaultNonModifierCommand as GlobalCommand).argument === undefined;
  } else {
    commandHasNoArgs =
      (defaultNonModifierCommand as SubCommand).options.length === 0 &&
      (defaultNonModifierCommand as SubCommand).positionals.length === 0;
  }
  if (
    parseResult === undefined &&
    (commandHasNoArgs || defaultArgumentValues !== undefined)
  ) {
    if (isGlobal) {
      parseResult = parseGlobalCommandClause(
        {
          command: defaultNonModifierCommand,
          potentialArgs: [],
        },
        defaultArgumentValues as PopulatedSingleValueType,
      );
    } else {
      parseResult = parseSubCommandClause(
        {
          command: defaultNonModifierCommand,
          potentialArgs: [],
        },
        defaultArgumentValues as PopulatedValues,
      );
    }

    if (parseResult.invalidArguments.length > 0) {
      lastErroneousParseResult = parseResult;
      parseResult = undefined;
    }
  }

  // if there were invalid arguments, attempt prompting before treating as error
  if (lastErroneousParseResult) {
    const prompted = await attemptPromptForMissingArguments(
      lastErroneousParseResult,
      context,
    );
    if (prompted?.invalidArguments.length === 0) {
      parseResult = prompted;
    } else {
      const failed = prompted ?? lastErroneousParseResult;
      await printParseResultError(context, failed, true);
      return {
        runState: RunState.PARSE_ERROR,
        command: defaultNonModifierCommand,
        invalidArguments: failed.invalidArguments,
      };
    }
  }

  // give up if still nothing found
  if (parseResult === undefined) {
    return;
  }

  // warn on unused args
  if (unusedArgs.length > 0) {
    await printUnusedArgsWarning(context, unusedArgs.flat());
  }

  return executeParsedCommand(
    parseResult,
    context,
    keyValueServiceProvider,
    true,
  );
}

/**
 * Scan arguments and execute the parsed {@link Command} clauses with provided argument values
 * using the provided {@link Context}.
 *
 * An overview of the logic (assuming the optional ConfigurationServiceProvider is provided):
 *
 * 1. For each StartupTask in priority order (whether backed by a ServiceProvider's
 *    initService() or registered directly, e.g. the banner task):
 *    - Scan arguments for GlobalModifierCommand clauses provided by the task
 *    - For each discovered clause:
 *      - Set any argument defaults from ConfigurationServiceProvider
 *      - Parse the arguments for the GlobalModifierCommand
 *      - Return on error
 *      - Add to list of GlobalModifierCommands to execute
 *    - Scan ConfigurationServiceProvider for GlobalModifierCommand clauses provided by the task not already found in arguments
 *    - For each configured clause:
 *      - Parse the arguments for the GlobalModifierCommand
 *      - Return on error
 *      - Add to list of GlobalModifierCommands to execute
 *    - Order the GlobalModifierCommand clauses in executePriority order
 *    - For each GlobalModifierCommand clause:
 *      - Execute the GlobalModifierCommand
 *      - Return on error
 *    - Give the task a Context whose KeyValueService is bound permanently to its own scope
 *      (keyed by task.id), via KeyValueServiceProvider if provided.
 *    - Run the task: awaited before continuing if its mode is "blocking" (the default, and how
 *      every ServiceProvider's initService() behaves); started without awaiting if "background"
 *      (errors logged, not propagated; the CLI gives it a short grace period to finish at shutdown).
 *    - Return immediately if a "blocking" task returned an exitRequest, using its runState and
 *      skipping the remaining tasks and the command.
 * 2. Scan arguments for any GlobalModifierCommand clauses not provided by a StartupTask
 *    - For each discovered clause:
 *      - Set any argument defaults from ConfigurationServiceProvider
 *      - Parse the arguments for the GlobalModifierCommand
 *      - Return on error
 *      - Add to list of GlobalModifierCommands to execute
 * 3. Scan ConfigurationServiceProvider for GlobalModifierCommand clauses not provided by a StartupTask and not already found in arguments
 *    - For each discovered clause:
 *    - Parse the arguments for the GlobalModifierCommand
 *    - Return on error
 *    - Add to list of GlobalModifierCommands to execute
 * 4. Order the GlobalModifierCommand clauses in executePriority order
 * 5. For each GlobalModifierCommand clause:
 *    - Execute the GlobalModifierCommand
 *    - Return on error
 * 6. Scan for a single non-modifier Command clause:
 *    - If found:
 *      - Set any argument defaults from ConfigurationServiceProvider
 *      - Parse the arguments for the non-modifier Command
 *      - Return on error
 *      - Warn on any unused arguments
 *      - Execute the non-modifier Command
 *      - Return on success or error
 * 7. If default non-modifier Command provided:
 *    - Scan for default non-modifier Command clause
 *    - If found:
 *      - Set any argument defaults from ConfigurationServiceProvider
 *      - Parse the arguments for the non-modifier Command (but do not fail)
 *      - If parsing succeeds:
 *        - Warn on any unused arguments
 *        - Execute the non-modifier Command
 *        - Return on success or error
 *    - If not found:
 *      - Set any argument defaults from ConfigurationServiceProvider
 *      - Parse the arguments for the non-modifier Command (do not fail if required arguments are missing)
 *      - Execute the resulting non-modifier Command (fail on error)
 *
 * @param args the command line arguments (which do not include the invoked executable name).
 * @param commandRegistry the {@link CommandRegistry} to use when scanning and parsing.
 * @param serviceProviderRegistry the {@link ServiceProviderRegistry} to use when scanning and parsing.
 * @param configurationServiceProvider optional {@link ConfigurationServiceProvider} to use for accessing argument defaults.
 * @param keyValueServiceProvider optional {@link KeyValueServiceProvider} to use to get a scope-decorated {@link Context}.
 * @param context the {@link Context} in which to execute specified {@link Command} instances.
 * @param defaultCommand optional {@link SubCommand} or {@link GlobalCommand} implementation to attempt to parse arguments for and execute if
 * no non-modifier {@link Command} name is identified in the provided arguments.
 */
export async function run(
  args: ReadonlyArray<string>,
  commandRegistry: CommandRegistry,
  serviceProviderRegistry: ServiceProviderRegistry,
  configurationServiceProvider: ConfigurationServiceProvider | undefined,
  keyValueServiceProvider: KeyValueServiceProvider | undefined,
  context: Context,
  defaultCommand?: Command,
  startupService?: DefaultStartupService,
): Promise<RunnerResult> {
  if (
    defaultCommand &&
    !isSubCommand(defaultCommand) &&
    !isGlobalCommand(defaultCommand)
  ) {
    throw new Error(
      "If a default command is provided, if must be a global command or sub-command!",
    );
  }
  // maintain a list of args still available for parsing
  // the is an array because the provided args will be segmented into sequences by identified command clauses
  // this is to prevent incorrectly parsing arguments as if they were interleaved across multiple commands which is not supported
  let availableArgs: ReadonlyArray<ReadonlyArray<string>> = [args];
  let unusedArgs: Array<ReadonlyArray<string>> = [];

  // merge every ServiceProvider's initService() into a StartupTask, then combine with any
  // directly-registered StartupTasks (e.g. the banner task) into one priority-ordered sequence
  const startupTasks = sortByPriority<StartupTask>([
    ...serviceProviderRegistry
      .getServiceProviders()
      .map((serviceProvider) =>
        toProviderStartupTask(serviceProvider, commandRegistry),
      ),
    ...(startupService ? startupService.getTasks() : []),
  ]);

  // let startup tasks (e.g. the banner) know whether the upgrade command was specified, worked out
  // when they ask so that commands registered by earlier startup tasks are included
  const upgradeService = context.doesServiceExist(UPGRADE_SERVICE_ID)
    ? context.getServiceById(UPGRADE_SERVICE_ID)
    : undefined;
  if (upgradeService instanceof DefaultUpgradeService) {
    const modifierCommandGroups = startupTasks.map(
      (task) => task.modifierCommands ?? [],
    );
    upgradeService.setUpgradeCommandSpecifiedResolver(() => {
      const clause = findSpecifiedNonModifierCommandClause(
        args,
        modifierCommandGroups,
        commandRegistry,
      );
      return (
        clause?.command instanceof UpgradeSubCommand &&
        clause.groupCommand === undefined
      );
    });
  }

  for (const task of startupTasks) {
    // using the GlobalModifierCommands instances provided by the task...
    const globalModifierCommandsByName = new Map(
      (task.modifierCommands ?? []).map((command) => [command.name, command]),
    );
    const globalModifierCommandsByShortAlias = new Map(
      (task.modifierCommands ?? [])
        .filter(
          (
            command,
          ): command is GlobalModifierCommand & { shortAlias: string } =>
            Boolean(command.shortAlias),
        )
        .map((command) => [command.shortAlias, command]),
    );

    // if there are GlobalModifierCommands provided by the task...
    if (globalModifierCommandsByName.size > 0) {
      // ...scan arguments, parse any resulting clauses and execute any resulting parsed GlobalModifierCommands
      const runResult = await findAndExecuteGlobalModifierCommands(
        availableArgs,
        unusedArgs,
        globalModifierCommandsByName,
        globalModifierCommandsByShortAlias,
        configurationServiceProvider,
        keyValueServiceProvider,
        context,
      );

      // nothing is returned unless a command was found and there was an error, in which case return the error
      if (runResult) {
        return runResult;
      }

      // update args for the next scan operation
      availableArgs = unusedArgs;
      unusedArgs = [];
    }

    logger.debug("Running startup task with ID: %s", task.id);

    // each task gets a Context whose KeyValueService is bound permanently to its own scope (keyed
    // by task.id)
    const taskContext = keyValueServiceProvider
      ? keyValueServiceProvider.getContextForScope(context, "service", task.id)
      : context;

    if ((task.mode ?? "blocking") === "blocking") {
      const outcome = await task.run(taskContext);
      if (outcome?.exitRequest) {
        logger.debug(
          () =>
            `Startup task '${task.id}' requested exit with run state ${outcome.exitRequest.runState}`,
        );
        return { runState: outcome.exitRequest.runState, exitRequested: true };
      }
    } else {
      trackBackgroundTask(task.id, () => task.run(taskContext));
    }
  }

  // using the GlobalModifierCommands instances which are NOT provided by a ServiceProvider...
  const globalModifierCommandsByName =
    commandRegistry.getGlobalModifierCommandsByNameNotProvidedByService();
  const globalModifierCommandsByShortAlias =
    commandRegistry.getGlobalModifierCommandsByShortAliasNotProvidedByService();

  // if there are GlobalModifierCommands NOT provided by the ServiceProvider...
  if (globalModifierCommandsByName.size > 0) {
    // ...scan arguments, parse any resulting clauses and execute any resulting parsed GlobalModifierCommands
    const runResult = await findAndExecuteGlobalModifierCommands(
      availableArgs,
      unusedArgs,
      globalModifierCommandsByName,
      globalModifierCommandsByShortAlias,
      configurationServiceProvider,
      keyValueServiceProvider,
      context,
    );

    // nothing is returned unless a command was found and there was an error, in which case return the error
    if (runResult) {
      return runResult;
    }

    // update args for the next scan operation
    availableArgs = unusedArgs;
    unusedArgs = [];
  }

  // using the non-modifier Command instances...
  const nonModifierCommandsByName =
    commandRegistry.getNonModifierCommandsByName();
  const globalCommandsByShortAlias =
    commandRegistry.getGlobalCommandsByShortAlias();
  // and any group/member instance combinations...
  const groupAndMemberCommandByJoinedName =
    commandRegistry.getGroupAndMemberCommandsByJoinedName();

  // ...scan arguments, parse a resulting clause and execute a resulting parsed non-modifier Command
  let runResult = await findAndExecuteNonModifierCommand(
    availableArgs,
    unusedArgs,
    nonModifierCommandsByName,
    globalCommandsByShortAlias,
    groupAndMemberCommandByJoinedName,
    configurationServiceProvider,
    keyValueServiceProvider,
    context,
  );

  // nothing is returned if no command was discovered (otherwise a run result is returned)
  if (runResult) {
    return runResult;
  }

  // update args for the next scan operation
  availableArgs = unusedArgs;
  unusedArgs = [];

  // if default non-modifier Command provided...
  if (defaultCommand) {
    // ...assume default command name and parse resulting clauses and execute a resulting parsed non-modifier Command if found
    runResult = await findAndExecuteDefaultNonModifierCommand(
      availableArgs,
      unusedArgs,
      defaultCommand,
      configurationServiceProvider,
      keyValueServiceProvider,
      context,
    );

    // nothing is returned if no command was discovered (otherwise a run result is returned)
    if (runResult) {
      return runResult;
    }
  }

  // give up if we haven't successfully parsed a non-modifier Command by now
  if (availableArgs.length > 0) {
    await printNoCommandRecognisedError(
      context,
      commandRegistry,
      availableArgs.flat(),
    );
  } else {
    await printNoCommandSpecifiedError(context);
  }
  return {
    runState: RunState.NO_COMMAND,
  };
}
