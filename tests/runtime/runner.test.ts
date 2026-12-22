import { describe, expect, test } from "bun:test";
import DefaultCommandRegistry from "../../src/runtime/registry/DefaultCommandRegistry.ts";
import {
  getGlobalCommandWithShortAlias,
  getGlobalModifierCommandWithArgument,
  getGroupCommand,
  getSubCommand,
  getSubCommandWithOption,
} from "../fixtures/Command.ts";
import { run } from "../../src/runtime/runner.ts";
import { RunState } from "@flowscripter/dynamic-cli-framework-api";
import { getContext } from "../fixtures/Context.ts";
import { getServiceProviderRegistry } from "../fixtures/ServiceProviderRegistry.ts";
import { expectStringIncludes } from "../fixtures/util.ts";
import { getConfigurationServiceProvider } from "../fixtures/ConfigurationServiceProvider.ts";
import type { GlobalModifierCommand } from "@flowscripter/dynamic-cli-framework-api";
import {
  type SingleValueType,
  type Values,
  ValueTypeName,
  ComplexValueTypeName,
} from "@flowscripter/dynamic-cli-framework-api";
import WritableStreamString from "../fixtures/StreamString.ts";
import StreamString from "../fixtures/StreamString.ts";
import DefaultStartupService from "../../src/service/startup/DefaultStartupService.ts";
import { awaitBackgroundTasks } from "../../src/runtime/lifecycle/BackgroundTasks.ts";
import DefaultContext from "../../src/runtime/DefaultContext.ts";
import DefaultArgumentPrompterService from "../../src/service/argumentPrompter/DefaultArgumentPrompterService.ts";
import {
  ARGUMENT_PROMPTER_SERVICE_ID,
  type ArgumentPrompterService,
  type ComplexOption,
  type ParseResult,
  type PopulatedValues,
  type PrompterService,
} from "@flowscripter/dynamic-cli-framework-api";
describe("runner tests", () => {
  test("Sub-Command run", async () => {
    let hasRun = false;

    const option = {
      name: "foo",
      type: ValueTypeName.STRING,
    };
    const command = getSubCommand("command", [option]);

    command.execute = (): Promise<void> => {
      hasRun = true;

      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([command]);

    const runResult = await run(
      ["command", "--foo", "bar"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(hasRun).toBeTrue();
  });

  test("Global Modifier run", async () => {
    let modifierHasRun = false;
    let subHasRun = false;

    const globalModifierCommand = getGlobalModifierCommandWithArgument(
      "modifierCommand",
      "c",
      1,
      {
        type: ValueTypeName.STRING,
      },
    );
    const subCommand = getSubCommand("subCommand", [], []);

    globalModifierCommand.execute = (): Promise<void> => {
      modifierHasRun = true;
      return Promise.resolve();
    };
    subCommand.execute = (): Promise<void> => {
      subHasRun = true;
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([
      globalModifierCommand,
      subCommand,
    ]);
    let runResult = await run(
      ["--modifierCommand=bar", "subCommand"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(modifierHasRun).toBeTrue();
    expect(subHasRun).toBeTrue();

    modifierHasRun = false;
    subHasRun = false;

    runResult = await run(
      ["-c", "bar", "subCommand"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(modifierHasRun).toBeTrue();
    expect(subHasRun).toBeTrue();
  });

  test("Global Command run", async () => {
    let hasRun = false;

    const command = getGlobalCommandWithShortAlias("command", "c", {
      type: ValueTypeName.STRING,
    });

    command.execute = (): Promise<void> => {
      hasRun = true;
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([command]);
    let runResult = await run(
      ["--command=bar"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(hasRun).toBeTrue();

    hasRun = false;

    runResult = await run(
      ["-c", "bar"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(hasRun).toBeTrue();
  });

  test("Group Command run", async () => {
    let subHasRun = false;
    let groupHasRun = false;

    const subCommand = getSubCommand("command", [], []);
    const groupCommand = getGroupCommand("group", [subCommand]);

    subCommand.execute = (): Promise<void> => {
      subHasRun = true;
      return Promise.resolve();
    };
    groupCommand.execute = (): Promise<void> => {
      groupHasRun = true;
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([groupCommand]);
    let runResult = await run(
      ["group", "command"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(groupHasRun).toBeTrue();
    expect(subHasRun).toBeTrue();

    runResult = await run(
      ["group:command"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(groupHasRun).toBeTrue();
    expect(subHasRun).toBeTrue();
  });

  test("Global modifier and sub-command run", async () => {
    let modifierHasRun = false;
    let subHasRun = false;

    const modifierCommand = getGlobalModifierCommandWithArgument(
      "modifier",
      "m",
      1,
      {
        type: ValueTypeName.STRING,
      },
    );
    const option = {
      name: "foo",
      type: ValueTypeName.STRING,
      shortAlias: "f",
    };
    const subCommand = getSubCommand("command", [option], []);

    modifierCommand.execute = (): Promise<void> => {
      modifierHasRun = true;
      return Promise.resolve();
    };
    subCommand.execute = (): Promise<void> => {
      subHasRun = true;
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([
      modifierCommand,
      subCommand,
    ]);
    const runResult = await run(
      ["--modifier=bar", "command", "--foo", "bar"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(modifierHasRun).toBeTrue();
    expect(subHasRun).toBeTrue();
  });

  test("Global modifier and global run", async () => {
    let modifierHasRun = false;
    let globalHasRun = false;

    const modifierCommand = getGlobalModifierCommandWithArgument(
      "modifier",
      "m",
      1,
      {
        type: ValueTypeName.STRING,
      },
    );
    const globalCommand = getGlobalCommandWithShortAlias("global", "g", {
      type: ValueTypeName.STRING,
    });

    modifierCommand.execute = (): Promise<void> => {
      modifierHasRun = true;
      return Promise.resolve();
    };
    globalCommand.execute = (): Promise<void> => {
      globalHasRun = true;
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([
      modifierCommand,
      globalCommand,
    ]);
    const runResult = await run(
      ["--modifier=bar", "-g", "bar"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(modifierHasRun).toBeTrue();
    expect(globalHasRun).toBeTrue();
  });

  test("Two global modifier and global run", async () => {
    let modifier1HasRun = false;
    let modifier2HasRun = false;
    let globalHasRun = false;

    const modifierCommand1 = getGlobalModifierCommandWithArgument(
      "modifier1",
      "m",
      1,
      {
        type: ValueTypeName.STRING,
      },
    );
    const modifierCommand2 = getGlobalModifierCommandWithArgument(
      "modifier2",
      "n",
      2,
      {
        type: ValueTypeName.STRING,
      },
    );
    const globalCommand = getGlobalCommandWithShortAlias("global", "g", {
      type: ValueTypeName.STRING,
    });

    modifierCommand1.execute = (): Promise<void> => {
      modifier1HasRun = true;
      return Promise.resolve();
    };
    modifierCommand2.execute = (): Promise<void> => {
      modifier2HasRun = true;
      return Promise.resolve();
    };
    globalCommand.execute = (): Promise<void> => {
      globalHasRun = true;
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([
      modifierCommand1,
      modifierCommand2,
      globalCommand,
    ]);
    const runResult = await run(
      ["--modifier1=bar", "-g", "bar", "--modifier2=bar"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(modifier1HasRun).toBeTrue();
    expect(modifier2HasRun).toBeTrue();
    expect(globalHasRun).toBeTrue();
  });

  test("Two global modifier and group command run", async () => {
    let modifier1HasRun = false;
    let modifier2HasRun = false;
    let groupHasRun = false;
    let subHasRun = false;

    const modifierCommand1 = getGlobalModifierCommandWithArgument(
      "modifier1",
      "m",
      1,
      {
        type: ValueTypeName.STRING,
      },
    );
    const modifierCommand2 = getGlobalModifierCommandWithArgument(
      "modifier2",
      "n",
      2,
      {
        type: ValueTypeName.STRING,
      },
    );
    const subCommand = getSubCommandWithOption("subCommand", true);
    const groupCommand = getGroupCommand("group", [subCommand]);

    modifierCommand1.execute = (_context, argumentValue): Promise<void> => {
      expect(argumentValue).toEqual("bar1");
      modifier1HasRun = true;
      return Promise.resolve();
    };
    modifierCommand2.execute = (_context, argumentValue): Promise<void> => {
      expect(argumentValue).toEqual("bar2");
      modifier2HasRun = true;
      return Promise.resolve();
    };
    groupCommand.execute = (): Promise<void> => {
      groupHasRun = true;
      return Promise.resolve();
    };
    subCommand.execute = (_context, argumentValues): Promise<void> => {
      expect(argumentValues.foo).toEqual("subfoo");
      subHasRun = true;
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([
      modifierCommand1,
      modifierCommand2,
      groupCommand,
    ]);
    const runResult = await run(
      [
        "--modifier1=bar1",
        "group",
        "subCommand",
        "--foo",
        "subfoo",
        "--modifier2=bar2",
      ],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(modifier1HasRun).toBeTrue();
    expect(modifier2HasRun).toBeTrue();
    expect(groupHasRun).toBeTrue();
    expect(subHasRun).toBeTrue();
  });

  test("Global modifier and default run", async () => {
    let modifierHasRun = false;
    let defaultHasRun = false;

    const modifierCommand = getGlobalModifierCommandWithArgument(
      "modifier",
      "m",
      1,
      {
        type: ValueTypeName.STRING,
      },
    );
    const globalCommand = getGlobalCommandWithShortAlias("global", "g");

    modifierCommand.execute = (): Promise<void> => {
      modifierHasRun = true;
      return Promise.resolve();
    };
    globalCommand.execute = (): Promise<void> => {
      defaultHasRun = true;
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([
      modifierCommand,
      globalCommand,
    ]);
    const runResult = await run(
      ["--modifier=bar"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
      globalCommand,
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(modifierHasRun).toBeTrue();
    expect(defaultHasRun).toBeTrue();
  });

  test("Global modifier parse error", async () => {
    const streamString = new StreamString();

    let modifierHasRun = false;
    let defaultHasRun = false;

    const modifierCommand = getGlobalModifierCommandWithArgument(
      "modifier",
      "m",
      1,
      {
        type: ValueTypeName.STRING,
      },
    );
    const globalCommand = getGlobalCommandWithShortAlias("global", "g");

    modifierCommand.execute = (): Promise<void> => {
      modifierHasRun = true;
      return Promise.resolve();
    };
    globalCommand.execute = (): Promise<void> => {
      defaultHasRun = true;
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([
      modifierCommand,
      globalCommand,
    ]);
    const runResult = await run(
      ["--modifier"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(streamString),
      globalCommand,
    );

    expect(runResult.runState).toEqual(RunState.PARSE_ERROR);
    expectStringIncludes(streamString.getString(), "(missing value)");
    expect(modifierHasRun).toBeFalse();
    expect(defaultHasRun).toBeFalse();
  });

  test("Default run", async () => {
    let subHasRun = false;

    const option = {
      name: "foo",
      type: ValueTypeName.STRING,
      shortAlias: "f",
    };
    const subCommand = getSubCommand("command", [option], []);

    subCommand.execute = (): Promise<void> => {
      subHasRun = true;
      return Promise.resolve();
    };

    const runResult = await run(
      ["--foo=bar"],
      new DefaultCommandRegistry([]),
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
      subCommand,
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(subHasRun).toBeTrue();
  });

  test("Error thrown in non-global run", async () => {
    const option = {
      name: "foo",
      type: ValueTypeName.STRING,
      shortAlias: "f",
    };
    const subCommand = getSubCommand("command", [option], []);

    subCommand.execute = (): Promise<void> => {
      throw new Error("d34db33f");
    };

    const commandRegistry = new DefaultCommandRegistry([subCommand]);
    const runResult = await run(
      ["command", "--foo", "bar"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
    );

    expect(runResult.runState).toEqual(RunState.EXECUTION_ERROR);
  });

  test("Error thrown in global run", async () => {
    const streamString = new StreamString();
    const globalCommand = getGlobalCommandWithShortAlias("global", "g", {
      type: ValueTypeName.STRING,
    });

    globalCommand.execute = (): Promise<void> => {
      throw new Error("d34db33f");
    };

    const commandRegistry = new DefaultCommandRegistry([globalCommand]);
    const runResult = await run(
      ["--global=bar"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(streamString),
    );

    expect(runResult.runState).toEqual(RunState.EXECUTION_ERROR);
    expectStringIncludes(streamString.getString(), "Execution error");
    expectStringIncludes(streamString.getString(), "d34db33f");
  });

  test("Error thrown in global modifier run", async () => {
    const streamString = new StreamString();

    let globalHasRun = false;

    const globalModifierCommand = getGlobalModifierCommandWithArgument(
      "modifier",
      "m",
      1,
    );
    const globalCommand = getGlobalCommandWithShortAlias("global", "g");

    globalModifierCommand.execute = (): Promise<void> => {
      throw new Error("d34db33f");
    };
    globalCommand.execute = (): Promise<void> => {
      globalHasRun = true;
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([
      globalCommand,
      globalModifierCommand,
    ]);
    const runResult = await run(
      ["--global", "--modifier"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(streamString),
    );

    expect(runResult.runState).toEqual(RunState.EXECUTION_ERROR);
    expectStringIncludes(streamString.getString(), "Execution error");
    expectStringIncludes(streamString.getString(), "d34db33f");
    expect(globalHasRun).toBeFalse();
  });

  test("Parse error warning in non-global run", async () => {
    const streamString = new StreamString();
    let hasRun = false;
    const option = {
      name: "foo",
      type: ValueTypeName.STRING,
      shortAlias: "f",
    };
    const subCommand = getSubCommand("command", [option], []);

    subCommand.execute = (): Promise<void> => {
      hasRun = true;
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([subCommand]);
    const runResult = await run(
      ["command", "-f"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(streamString),
    );

    expect(runResult.runState).toEqual(RunState.PARSE_ERROR);
    expectStringIncludes(streamString.getString(), "-f (missing value)");
    expect(hasRun).toBeFalse();
  });

  test("Missing Group Command member", async () => {
    const subCommand = getSubCommand("command", [], []);
    const groupCommand = getGroupCommand("group", [subCommand]);

    subCommand.execute = (): Promise<void> => {
      return Promise.resolve();
    };
    groupCommand.execute = (): Promise<void> => {
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([groupCommand]);
    const runResult = await run(
      ["group", "wrongcommand"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
    );

    expect(runResult.runState).toEqual(RunState.NO_COMMAND);
  });

  test("No command specified", async () => {
    const streamString = new StreamString();
    let hasRun = false;
    const option = {
      name: "foo",
      type: ValueTypeName.STRING,
      shortAlias: "f",
    };
    const subCommand = getSubCommand("command", [option], []);

    subCommand.execute = (): Promise<void> => {
      hasRun = true;
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([subCommand]);
    const runResult = await run(
      [],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(streamString),
    );

    expect(runResult.runState).toEqual(RunState.NO_COMMAND);
    expectStringIncludes(streamString.getString(), "No command specified");
    expect(hasRun).toBeFalse();
  });

  test("No command recognised", async () => {
    const streamString = new StreamString();
    let hasRun = false;
    const option = {
      name: "foo",
      type: ValueTypeName.STRING,
      shortAlias: "f",
    };
    const subCommand = getSubCommand("command", [option], []);

    subCommand.execute = (): Promise<void> => {
      hasRun = true;
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([subCommand]);
    const runResult = await run(
      ["blah", "comman", "ommand"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(streamString),
    );

    expect(runResult.runState).toEqual(RunState.NO_COMMAND);
    expectStringIncludes(streamString.getString(), "No command recognised");
    expectStringIncludes(
      streamString.getString(),
      "Possible matches: command\n",
    );
    expect(hasRun).toBeFalse();
  });

  test("Unknown arg warning in non-global run", async () => {
    const streamString = new StreamString();
    let hasRun = false;
    const subCommand = getSubCommand("command", [], []);

    subCommand.execute = (): Promise<void> => {
      hasRun = true;
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([subCommand]);
    const runResult = await run(
      ["command", "-bad"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(streamString),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expectStringIncludes(streamString.getString(), "Unused arg: -bad");
    expect(hasRun).toBeTrue();
  });

  test("Unknown arg warning in global run", async () => {
    const streamString = new StreamString();
    let hasRun = false;

    const globalCommand = getGlobalCommandWithShortAlias("global", "g");

    globalCommand.execute = (): Promise<void> => {
      hasRun = true;
      return Promise.resolve();
    };

    const runResult = await run(
      ["--bad"],
      new DefaultCommandRegistry([]),
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(streamString),
      globalCommand,
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expectStringIncludes(streamString.getString(), "Unused arg: --bad");
    expect(hasRun).toBeTrue();
  });

  test("Error thrown for default run", async () => {
    const streamString = new StreamString();
    const globalCommand = getGlobalCommandWithShortAlias("global", "g");

    globalCommand.execute = (): Promise<void> => {
      throw new Error("d34db33f");
    };

    const runResult = await run(
      [],
      new DefaultCommandRegistry([]),
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(streamString),
      globalCommand,
    );

    expect(runResult.runState).toEqual(RunState.EXECUTION_ERROR);
    expectStringIncludes(streamString.getString(), "Execution error:");
    expectStringIncludes(streamString.getString(), "d34db33f");
  });

  test("Run default based on all args", async () => {
    const command = getSubCommand(
      "command",
      [
        {
          name: "foo",
          type: ValueTypeName.STRING,
        },
        {
          name: "goo",
          type: ValueTypeName.STRING,
        },
      ],
      [],
    );
    const runResult = await run(
      ["--foo=f", "--goo=g"],
      new DefaultCommandRegistry([]),
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
      command,
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
  });

  test("Run default command based on config only and treating all args as unused", async () => {
    const streamString = new StreamString();
    const command = getSubCommand(
      "command",
      [
        {
          name: "foo",
          type: ValueTypeName.STRING,
        },
        {
          name: "goo",
          type: ValueTypeName.STRING,
        },
      ],
      [],
      true,
    );
    const runResult = await run(
      ["--bip=b", "--bop=b"],
      new DefaultCommandRegistry([]),
      getServiceProviderRegistry(),
      getConfigurationServiceProvider(
        90,
        new Map([
          [
            "command",
            {
              foo: "f",
              goo: "g",
            },
          ],
        ]),
      ),
      undefined,
      getContext(streamString),
      command,
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expectStringIncludes(
      streamString.getString(),
      "Unused args: --bip=b --bop=b",
    );
  });

  test("Warn when a SECRET option is passed as a plain argument", async () => {
    const streamString = new StreamString();
    const command = getSubCommand(
      "command",
      [{ name: "password", type: ValueTypeName.SECRET }],
      [],
    );

    const runResult = await run(
      ["command", "--password=hunter2"],
      new DefaultCommandRegistry([command]),
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(streamString),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expectStringIncludes(
      streamString.getString(),
      "SECRET value passed as a plain argument: password",
    );
    expect(streamString.getString()).not.toContain("hunter2");
  });

  test("No SECRET warning when a STRING option is passed as a plain argument", async () => {
    const streamString = new StreamString();
    const command = getSubCommand(
      "command",
      [{ name: "foo", type: ValueTypeName.STRING }],
      [],
    );

    await run(
      ["command", "--foo=bar"],
      new DefaultCommandRegistry([command]),
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(streamString),
    );

    expect(streamString.getString()).not.toContain("SECRET");
  });

  test("Run default command based on some args and treating some args as unused", async () => {
    const streamString = new StreamString();
    const command = getSubCommand(
      "command",
      [
        {
          name: "foo",
          type: ValueTypeName.STRING,
        },
        {
          name: "goo",
          type: ValueTypeName.STRING,
        },
      ],
      [],
      true,
    );

    const runResult = await run(
      ["--bip=b", "--goo=g"],
      new DefaultCommandRegistry([]),
      getServiceProviderRegistry(),
      getConfigurationServiceProvider(
        90,
        new Map([
          [
            "command",
            {
              foo: "f",
            },
          ],
        ]),
      ),
      undefined,
      getContext(streamString),
      command,
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expectStringIncludes(streamString.getString(), "Unused arg: --bip=b");
  });

  test("Fail to parse default command with some unused args and missing required values", async () => {
    const streamString = new StreamString();
    const command = getSubCommand(
      "command",
      [
        {
          name: "foo",
          type: ValueTypeName.STRING,
        },
        {
          name: "goo",
          type: ValueTypeName.STRING,
        },
      ],
      [],
    );

    const runResult = await run(
      ["--bip=b", "--goo=g"],
      new DefaultCommandRegistry([]),
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(streamString),
      command,
    );
    expect(runResult.runState).toEqual(RunState.PARSE_ERROR);
    expectStringIncludes(streamString.getString(), "missing value");
  });

  test("Fail to parse default command with some unused args", async () => {
    const streamString = new StreamString();
    const command = getSubCommand(
      "command",
      [
        {
          name: "foo",
          type: ValueTypeName.STRING,
          isOptional: true,
        },
        {
          name: "goo",
          type: ValueTypeName.STRING,
        },
      ],
      [],
    );

    const runResult = await run(
      ["--bip=b", "--goo=g"],
      new DefaultCommandRegistry([]),
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(streamString),
      command,
    );
    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expectStringIncludes(streamString.getString(), "Unused arg");
  });

  test("Illegal second command treated as unknown arg", async () => {
    const streamString = new StreamString();
    let hasRun = false;
    const option = {
      name: "foo",
      type: ValueTypeName.STRING,
      shortAlias: "f",
    };
    const subCommand1 = getSubCommand("command1", [option], []);

    subCommand1.execute = (): Promise<void> => {
      hasRun = true;
      return Promise.resolve();
    };

    const subCommand2 = getSubCommand("command2", [], []);
    const commandRegistry = new DefaultCommandRegistry([
      subCommand1,
      subCommand2,
    ]);
    const runResult = await run(
      ["command1", "--foo", "bar", "command2"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(streamString),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expectStringIncludes(streamString.getString(), "Unused arg: command2");
    expect(hasRun).toBeTrue();
  });

  test("Ensure global modifier and global run priority order", async () => {
    const hasRun: string[] = [];
    const modifier1Command = getGlobalModifierCommandWithArgument(
      "modifier1",
      "1",
      2,
      {
        type: ValueTypeName.STRING,
      },
    );
    const modifier2Command = getGlobalModifierCommandWithArgument(
      "modifier2",
      "2",
      1,
      {
        type: ValueTypeName.STRING,
      },
    );
    const globalCommand = getGlobalCommandWithShortAlias("global", "g", {
      type: ValueTypeName.STRING,
    });

    modifier1Command.execute = (): Promise<void> => {
      hasRun.push(modifier1Command.name);
      return Promise.resolve();
    };
    modifier2Command.execute = (): Promise<void> => {
      hasRun.push(modifier2Command.name);
      return Promise.resolve();
    };
    globalCommand.execute = (): Promise<void> => {
      hasRun.push(globalCommand.name);
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([
      globalCommand,
      modifier1Command,
      modifier2Command,
    ]);
    const runResult = await run(
      ["--modifier2=foo", "-g", "bar", "--modifier1=bar"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(hasRun[0]).toEqual("modifier1");
    expect(hasRun[1]).toEqual("modifier2");
    expect(hasRun[2]).toEqual("global");
  });

  test("Warning for unused leading args", async () => {
    const streamString = new StreamString();
    const option = {
      name: "foo",
      type: ValueTypeName.STRING,
      shortAlias: "f",
    };
    const subCommand = getSubCommand("command", [option], []);
    const commandRegistry = new DefaultCommandRegistry([subCommand]);
    const runResult = await run(
      ["blah", "command", "--foo", "bar"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(streamString),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expectStringIncludes(streamString.getString(), "Unused arg: blah");
  });

  test("Parse error for global modifier with default value given no value", async () => {
    const streamString = new StreamString();

    let modifierHasRun = false;
    let globalHasRun = false;

    const modifierCommand = getGlobalModifierCommandWithArgument(
      "modifier",
      "m",
      1,
      {
        type: ValueTypeName.STRING,
        defaultValue: "auto",
      },
    );
    const globalCommand = getGlobalCommandWithShortAlias("global", "g");

    modifierCommand.execute = (): Promise<void> => {
      modifierHasRun = true;
      return Promise.resolve();
    };
    globalCommand.execute = (): Promise<void> => {
      globalHasRun = true;
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([
      modifierCommand,
      globalCommand,
    ]);
    const runResult = await run(
      ["--global", "--modifier"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(streamString),
    );

    expect(runResult.runState).toEqual(RunState.PARSE_ERROR);
    expect(modifierHasRun).toBeFalse();
    expect(globalHasRun).toBeFalse();
    expectStringIncludes(streamString.getString(), "(missing value)");
  });

  test("Parse error for global modifier with configured value given no value", async () => {
    const streamString = new StreamString();

    let modifierHasRun = false;

    const modifierCommand = getGlobalModifierCommandWithArgument(
      "modifier",
      "m",
      1,
      {
        type: ValueTypeName.STRING,
      },
    );
    const globalCommand = getGlobalCommandWithShortAlias("global", "g");

    modifierCommand.execute = (): Promise<void> => {
      modifierHasRun = true;
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([
      modifierCommand,
      globalCommand,
    ]);
    const runResult = await run(
      ["--global", "--modifier"],
      commandRegistry,
      getServiceProviderRegistry(),
      getConfigurationServiceProvider(90, new Map([["modifier", "dark"]])),
      undefined,
      getContext(streamString),
    );

    expect(runResult.runState).toEqual(RunState.PARSE_ERROR);
    expect(modifierHasRun).toBeFalse();
    expectStringIncludes(streamString.getString(), "(missing value)");
  });

  test("Global modifier with default value given a value is used", async () => {
    const streamString = new StreamString();

    let modifierValue: unknown;

    const modifierCommand = getGlobalModifierCommandWithArgument(
      "modifier",
      "m",
      1,
      {
        type: ValueTypeName.STRING,
        defaultValue: "auto",
      },
    );
    const globalCommand = getGlobalCommandWithShortAlias("global", "g");

    modifierCommand.execute = (
      _context: unknown,
      argumentValue: unknown,
    ): Promise<void> => {
      modifierValue = argumentValue;
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([
      modifierCommand,
      globalCommand,
    ]);
    const runResult = await run(
      ["--global", "--modifier", "dark"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(streamString),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(modifierValue).toEqual("dark");
    expect(streamString.getString()).not.toContain("Unused arg");
  });

  test("Warning for unused trailing args", async () => {
    const streamString = new StreamString();
    const option = {
      name: "foo",
      type: ValueTypeName.STRING,
      shortAlias: "f",
    };
    const subCommand = getSubCommand("command", [option], []);
    const commandRegistry = new DefaultCommandRegistry([subCommand]);
    const runResult = await run(
      ["command", "--foo", "bar", "blah"],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(streamString),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expectStringIncludes(streamString.getString(), "Unused arg: blah");
  });

  test("Sub-Command run with complex options and explicit arrays", async () => {
    let hasRun = false;
    const options = [
      {
        name: "alpha",
        shortAlias: "a",
        type: ComplexValueTypeName.COMPLEX,
        isArray: true,
        properties: [
          {
            name: "beta",
            shortAlias: "b",
            type: ComplexValueTypeName.COMPLEX,
            isArray: true,
            properties: [
              {
                name: "gamma",
                shortAlias: "g",
                type: ValueTypeName.STRING,
              },
              {
                name: "delta",
                shortAlias: "d",
                type: ValueTypeName.NUMBER,
                isArray: true,
              },
            ],
          },
        ],
      },
      {
        name: "epsilon",
        shortAlias: "e",
        type: ComplexValueTypeName.COMPLEX,
        properties: [
          {
            name: "gamma",
            shortAlias: "g",
            type: ValueTypeName.STRING,
          },
          {
            name: "delta",
            shortAlias: "d",
            type: ValueTypeName.NUMBER,
          },
        ],
      },
    ];
    const command = getSubCommand("command", options, []);

    command.execute = (): Promise<void> => {
      hasRun = true;

      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([command]);
    const runResult = await run(
      [
        "command",
        "-e.g=bar",
        "-e.d=1",
        "-a.b[1].g=foo2",
        "--alpha.beta[0].gamma=foo1",
        "-a.b[1].d[1]=2",
        "-a.b[0].d=1",
        "-a.b[1].d[0]=3",
      ],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(hasRun).toBeTrue();
  });

  test("Sub-Command run with complex options and positionals", async () => {
    let hasRun = false;
    const options = [
      {
        name: "alpha",
        shortAlias: "a",
        type: ComplexValueTypeName.COMPLEX,
        isArray: true,
        properties: [
          {
            name: "beta",
            shortAlias: "b",
            type: ComplexValueTypeName.COMPLEX,
            isArray: true,
            properties: [
              {
                name: "gamma",
                shortAlias: "g",
                type: ValueTypeName.STRING,
              },
              {
                name: "delta",
                shortAlias: "d",
                type: ValueTypeName.NUMBER,
                isArray: true,
              },
            ],
          },
        ],
      },
      {
        name: "epsilon",
        shortAlias: "e",
        type: ComplexValueTypeName.COMPLEX,
        properties: [
          {
            name: "gamma",
            shortAlias: "g",
            type: ValueTypeName.STRING,
          },
          {
            name: "delta",
            shortAlias: "d",
            type: ValueTypeName.NUMBER,
          },
        ],
      },
    ];
    const positionals = [
      {
        name: "foo",
        type: ValueTypeName.STRING,
      },
      {
        name: "bar",
        type: ValueTypeName.INTEGER,
        isVarargMultiple: true,
        isVarargOptional: true,
      },
    ];

    const command = getSubCommand("command", options, positionals);

    command.execute = (): Promise<void> => {
      hasRun = true;

      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([command]);
    let runResult = await run(
      [
        "command",
        "-e.g=bar",
        "-e.d=1",
        "-a.b[1].g=foo2",
        "--alpha.beta[0].gamma=foo1",
        "-a.b[1].d[1]=2",
        "-a.b[0].d=1",
        "-a.b[1].d[0]=3",
        "foo",
      ],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(hasRun).toBeTrue();

    runResult = await run(
      [
        "command",
        "-e.g=bar",
        "-e.d=1",
        "-a.b[1].g=foo2",
        "--alpha.beta[0].gamma=foo1",
        "-a.b[1].d[1]=2",
        "-a.b[0].d=1",
        "-a.b[1].d[0]=3",
        "foo",
        "1",
        "2",
      ],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(hasRun).toBeTrue();

    runResult = await run(
      [
        "command",
        "foo",
        "-e.g=bar",
        "-e.d=1",
        "-a.b[1].g=foo2",
        "--alpha.beta[0].gamma=foo1",
        "-a.b[1].d[1]=2",
        "-a.b[0].d=1",
        "-a.b[1].d[0]=3",
        "1",
        "2",
      ],
      commandRegistry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(hasRun).toBeTrue();
  });

  test("Group command as default command is invalid", async () => {
    const streamString = new StreamString();
    const groupCommand = getGroupCommand();

    groupCommand.execute = (): Promise<void> => {
      return Promise.resolve();
    };

    await expect(
      run(
        [],
        new DefaultCommandRegistry([]),
        getServiceProviderRegistry(),
        undefined,
        undefined,
        getContext(streamString),
        groupCommand as unknown as GlobalModifierCommand,
      ),
    ).rejects.toThrow();
  });

  test("Global modifier specified fully by config and global run", async () => {
    let modifierHasRun = false;
    let globalHasRun = false;

    const modifierCommand = getGlobalModifierCommandWithArgument(
      "modifier",
      "m",
      1,
      {
        type: ValueTypeName.STRING,
      },
      true,
    );
    const globalCommand = getGlobalCommandWithShortAlias("global", "g", {
      type: ValueTypeName.STRING,
    });

    modifierCommand.execute = (_context, argumentValue): Promise<void> => {
      expect(argumentValue).toEqual("foo");
      modifierHasRun = true;
      return Promise.resolve();
    };
    globalCommand.execute = (_context, argumentValue): Promise<void> => {
      expect(argumentValue).toEqual("bar");
      globalHasRun = true;
      return Promise.resolve();
    };

    const commandRegistry = new DefaultCommandRegistry([
      modifierCommand,
      globalCommand,
    ]);
    const runResult = await run(
      ["-g", "bar"],
      commandRegistry,
      getServiceProviderRegistry(),
      getConfigurationServiceProvider(
        90,
        new Map<string, Values | SingleValueType>([
          ["modifier", "foo"],
          [
            "irrelevant",
            {
              name: "value",
            },
          ],
        ]),
      ),
      undefined,
      getContext(new WritableStreamString()),
    );
    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(modifierHasRun).toBeTrue();
    expect(globalHasRun).toBeTrue();
  });

  test("A blocking startup task returning an exitRequest ends the run with its runState", async () => {
    const ran: Array<string> = [];
    const command = getSubCommand("command", []);
    command.execute = (): Promise<void> => {
      ran.push("command");
      return Promise.resolve();
    };

    const startupService = new DefaultStartupService();
    startupService.registerTask({
      id: "first",
      priority: 20,
      run: () => {
        ran.push("first");
        return Promise.resolve();
      },
    });
    startupService.registerTask({
      id: "exit",
      priority: 10,
      mode: "blocking",
      run: () => {
        ran.push("exit");
        return Promise.resolve({
          exitRequest: { runState: RunState.NO_COMMAND },
        });
      },
    });
    startupService.registerTask({
      id: "skipped",
      priority: 5,
      run: () => {
        ran.push("skipped");
        return Promise.resolve();
      },
    });

    const runResult = await run(
      ["command"],
      new DefaultCommandRegistry([command]),
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
      undefined,
      startupService,
    );

    expect(runResult).toEqual({
      runState: RunState.NO_COMMAND,
      exitRequested: true,
    });
    expect(ran).toEqual(["first", "exit"]);
  });
  test("A background startup task is started without being awaited, and can be awaited via awaitBackgroundTasks", async () => {
    let backgroundDone = false;
    let commandSawBackgroundDone: boolean | undefined;
    const command = getSubCommand("command", []);
    command.execute = (): Promise<void> => {
      commandSawBackgroundDone = backgroundDone;
      return Promise.resolve();
    };

    const startupService = new DefaultStartupService();
    startupService.registerTask({
      id: "slow-background",
      priority: 10,
      mode: "background",
      run: async () => {
        await new Promise<void>((resolve) => setTimeout(resolve, 30));
        backgroundDone = true;
      },
    });
    startupService.registerTask({
      id: "failing-background",
      priority: 5,
      mode: "background",
      run: () => Promise.reject(new Error("background failure")),
    });

    const runResult = await run(
      ["command"],
      new DefaultCommandRegistry([command]),
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getContext(new WritableStreamString()),
      undefined,
      startupService,
    );

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(commandSawBackgroundDone).toBeFalse();

    await awaitBackgroundTasks(1000);

    expect(backgroundDone).toBeTrue();
  });

  function getPromptingContext(
    streamString: WritableStreamString,
    prompted: PopulatedValues,
  ): DefaultContext {
    const context = getContext(streamString) as DefaultContext;
    const service: Pick<ArgumentPrompterService, "promptForMissingArguments"> =
      {
        promptForMissingArguments: (parseResult: ParseResult) =>
          Promise.resolve({
            ...parseResult,
            populatedArgumentValues: {
              ...(parseResult.populatedArgumentValues as PopulatedValues),
              ...prompted,
            },
            invalidArguments: [],
          }),
      };
    context.addServiceInstance(ARGUMENT_PROMPTER_SERVICE_ID, service);
    return context;
  }

  const point: ComplexOption = {
    name: "point",
    type: ComplexValueTypeName.COMPLEX,
    properties: [
      { name: "x", type: ValueTypeName.INTEGER },
      { name: "y", type: ValueTypeName.INTEGER },
    ],
  };

  async function runPrompted(
    option: ComplexOption,
    prompted: PopulatedValues,
  ): Promise<{
    runState: RunState;
    hasRun: boolean;
    output: string;
    values?: Values;
  }> {
    let hasRun = false;
    let values: Values | undefined;
    const command = getSubCommand("command", [option]);
    command.execute = (_context, argumentValues): Promise<void> => {
      hasRun = true;
      values = argumentValues as Values;
      return Promise.resolve();
    };
    const streamString = new WritableStreamString();
    const runResult = await run(
      ["command"],
      new DefaultCommandRegistry([command]),
      getServiceProviderRegistry(),
      undefined,
      undefined,
      getPromptingContext(streamString, prompted),
    );
    return {
      runState: runResult.runState,
      hasRun,
      output: streamString.getString(),
      values,
    };
  }

  test("Prompted values are validated and converted like command line values", async () => {
    const result = await runPrompted(point, { point: { x: "1", y: "2" } });
    expect(result.runState).toEqual(RunState.SUCCESS);
    expect(result.hasRun).toBeTrue();
    expect(result.values).toEqual({ point: { x: 1, y: 2 } });
  });

  test("Prompted value failing a property validate is a parse error", async () => {
    const option: ComplexOption = {
      ...point,
      properties: [
        {
          name: "x",
          type: ValueTypeName.INTEGER,
          validate: () => "x is out of bounds",
        },
        { name: "y", type: ValueTypeName.INTEGER },
      ],
    };
    const result = await runPrompted(option, { point: { x: "1", y: "2" } });
    expect(result.runState).toEqual(RunState.PARSE_ERROR);
    expect(result.hasRun).toBeFalse();
    expectStringIncludes(
      result.output,
      "point.x='1' (custom validation: x is out of bounds)",
    );
  });

  test("Prompted value failing a complex option validate is a parse error", async () => {
    const option: ComplexOption = {
      ...point,
      validate: () => "point is not on the line",
    };
    const result = await runPrompted(option, { point: { x: "1", y: "2" } });
    expect(result.runState).toEqual(RunState.PARSE_ERROR);
    expect(result.hasRun).toBeFalse();
    expectStringIncludes(
      result.output,
      "(custom validation: point is not on the line)",
    );
  });

  test("Prompting a discriminated option with no available values is a parse error", async () => {
    const shape: ComplexOption = {
      name: "shape",
      type: ComplexValueTypeName.COMPLEX,
      discriminator: "kind",
      properties: [
        { name: "kind", type: ValueTypeName.STRING, allowableValues: [] },
        { name: "circle", type: ValueTypeName.NUMBER },
      ],
    };
    let hasRun = false;
    const command = getSubCommand("command", [shape]);
    command.execute = (): Promise<void> => {
      hasRun = true;
      return Promise.resolve();
    };
    const prompter = {
      promptEnabled: true,
      prompt: () => Promise.reject(new Error("unexpected prompt")),
    } as unknown as PrompterService;
    const streamString = new WritableStreamString();
    const context = getContext(streamString) as DefaultContext;
    context.addServiceInstance(
      ARGUMENT_PROMPTER_SERVICE_ID,
      new DefaultArgumentPrompterService(prompter),
    );
    const runResult = await run(
      ["command"],
      new DefaultCommandRegistry([command]),
      getServiceProviderRegistry(),
      undefined,
      undefined,
      context,
    );
    expect(runResult.runState).toEqual(RunState.PARSE_ERROR);
    expect(hasRun).toBeFalse();
    expectStringIncludes(
      streamString.getString(),
      "shape (illegal value: no available values)",
    );
  });
});
