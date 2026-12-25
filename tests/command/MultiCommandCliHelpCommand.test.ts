import { describe, test } from "bun:test";
import { getCommandRegistry } from "../fixtures/CommandRegistry.ts";
import {
  getGlobalCommand,
  getGlobalModifierCommand,
  getSubCommandWithOption,
} from "../fixtures/Command.ts";
import {
  expectStringIncludes,
  expectStringNotIncludes,
} from "../fixtures/util.ts";
import { getContext } from "../fixtures/Context.ts";
import {
  MultiCommandCliHelpGlobalCommand,
  MultiCommandCliHelpSubCommand,
} from "../../src/command/MultiCommandCliHelpCommand.ts";
import type { SubCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { GroupCommand } from "@flowscripter/dynamic-cli-framework-api";
import {
  type ComplexOption,
  ComplexValueTypeName,
  ValueTypeName,
} from "@flowscripter/dynamic-cli-framework-api";
import StreamString from "../fixtures/StreamString.ts";
import type {
  Context,
  GlobalCommand,
  GlobalModifierCommand,
} from "@flowscripter/dynamic-cli-framework-api";
import type { HelpSection } from "../../src/util/helpHelper.ts";

class PrefixedHelpSubCommand extends MultiCommandCliHelpSubCommand {
  protected override getGenericHelpSections(
    context: Context,
    globalModifierCommands: ReadonlyArray<GlobalModifierCommand>,
    globalCommands: ReadonlyArray<GlobalCommand>,
    groupCommands: ReadonlyArray<GroupCommand>,
    subCommands: ReadonlyArray<SubCommand>,
  ): Array<HelpSection> {
    return super
      .getGenericHelpSections(
        context,
        globalModifierCommands,
        globalCommands,
        groupCommands,
        subCommands,
      )
      .map((section) => ({ ...section, title: `Custom: ${section.title}` }));
  }
}

describe("MultiCommandCliHelpCommand tests", () => {
  test("subclass can override the generic help section builder", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getSubCommandWithOption("command_a"),
    ]);
    const help = new PrefixedHelpSubCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context, {});
    expectStringIncludes(streamString.getString(), "Usage");
    expectStringIncludes(streamString.getString(), "Custom: Sub-Commands");
    expectStringIncludes(streamString.getString(), "command_a");
  });

  test("MultiCommandCliHelpGlobalCommand works", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry();
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(streamString.getString(), "Usage");
    expectStringIncludes(streamString.getString(), "foo <command>");
  });

  test("MultiCommandCliHelpSubCommand works", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry();
    const help = new MultiCommandCliHelpSubCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context, {});
    expectStringIncludes(streamString.getString(), "Usage");
    expectStringIncludes(streamString.getString(), "foo <command>");
  });

  test("MultiCommandCliHelpGlobalCommand with command specified works", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const subCommand = getSubCommandWithOption("command_a");
    const commandRegistry = getCommandRegistry([subCommand]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context, "command_a");
    expectStringIncludes(streamString.getString(), "Usage");
    expectStringIncludes(streamString.getString(), subCommand.description!);
  });

  test("MultiCommandCliHelpSubCommand with command specified works", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const subCommand = getSubCommandWithOption("command_a");
    const commandRegistry = getCommandRegistry([subCommand]);
    const help = new MultiCommandCliHelpSubCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context, { command: "command_a" });
    expectStringIncludes(streamString.getString(), "Usage");
    expectStringIncludes(streamString.getString(), subCommand.description!);
  });

  test("MultiCommandCliHelpGlobalCommand with unknown command specified error warning and generic help", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry();
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context, "hello");
    expectStringIncludes(streamString.getString(), "Unknown command: hello");
    expectStringIncludes(streamString.getString(), "Usage");
  });

  test("MultiCommandCliHelpSubCommand with unknown command specified displays error and generic help", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry();
    const help = new MultiCommandCliHelpSubCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context, { command: "hello" });
    expectStringIncludes(streamString.getString(), "Unknown command: hello");
    expectStringIncludes(streamString.getString(), "Usage");
  });

  test("MultiCommandCliHelpSubCommand with mistyped command specified proposes matches", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getSubCommandWithOption("other1"),
      getSubCommandWithOption("command_a"),
      getSubCommandWithOption("other2"),
    ]);
    const help = new MultiCommandCliHelpSubCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context, { command: "command_b" });
    expectStringIncludes(
      streamString.getString(),
      "Possible matches: command_a",
    );
    expectStringIncludes(
      streamString.getString(),
      "Unknown command: command_b",
    );
    expectStringIncludes(streamString.getString(), "Usage");
  });

  test("Ensure global options are ordered", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getGlobalModifierCommand("zzz", "z", true),
      getGlobalModifierCommand("aaa", "a", true),
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(streamString.getString(), "--aaa");
    expectStringIncludes(streamString.getString(), "--zzz");
  });

  test("Ensure commands are sectioned by topic and group", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      {
        name: "topic",
        helpTopic: "topic",
        options: [],
        positionals: [],
        execute: async (): Promise<void> => {},
      } as SubCommand,
      {
        name: "goo",
        memberSubCommands: [getSubCommandWithOption("gar")],
        execute: async (): Promise<void> => {},
      } as GroupCommand,
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(streamString.getString(), "Topic");
    expectStringIncludes(streamString.getString(), "Goo");
  });

  test("Ensure non-topic commands are referred to as 'Other Commands' if there are topic commands", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      {
        name: "topic",
        helpTopic: "topic",
        options: [],
        positionals: [],
        execute: async (): Promise<void> => {},
      } as SubCommand,
      {
        name: "sub",
        options: [],
        positionals: [],
        execute: async (): Promise<void> => {},
      } as SubCommand,
      {
        name: "goo",
        memberSubCommands: [getSubCommandWithOption("gar")],
        execute: async (): Promise<void> => {},
      } as GroupCommand,
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(streamString.getString(), "Other Commands");
    expectStringIncludes(streamString.getString(), "Topic");
    expectStringIncludes(streamString.getString(), "Goo");
  });

  test("Ensure non-topic commands are referred to as 'Other Commands' if there are group commands", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      {
        name: "sub",
        options: [],
        positionals: [],
        execute: async (): Promise<void> => {},
      } as SubCommand,
      {
        name: "goo",
        memberSubCommands: [getSubCommandWithOption("gar")],
        execute: async (): Promise<void> => {},
      } as GroupCommand,
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(streamString.getString(), "Other Commands");
    expectStringIncludes(streamString.getString(), "Goo");
  });

  test("Ensure hidden sub-commands are excluded from help output", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      {
        name: "visible-sub",
        options: [],
        positionals: [],
        execute: async (): Promise<void> => {},
      } as SubCommand,
      {
        name: "hidden-sub",
        disableGenericHelpDisplay: true,
        options: [],
        positionals: [],
        execute: async (): Promise<void> => {},
      } as SubCommand,
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(streamString.getString(), "visible-sub");
    expectStringNotIncludes(streamString.getString(), "hidden-sub");
  });

  test("Ensure hidden member sub-commands are excluded from group help output, but visible members remain", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      {
        name: "completion",
        memberSubCommands: [
          getSubCommandWithOption("integration"),
          {
            ...getSubCommandWithOption("complete"),
            disableGenericHelpDisplay: true,
          },
        ],
        execute: async (): Promise<void> => {},
      } as GroupCommand,
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(streamString.getString(), "Completion Commands");
    expectStringIncludes(streamString.getString(), "completion:integration");
    expectStringNotIncludes(streamString.getString(), "completion:complete");
  });

  test("Ensure a group command section is omitted entirely when all its members are hidden", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      {
        name: "internal",
        memberSubCommands: [
          {
            ...getSubCommandWithOption("secret"),
            disableGenericHelpDisplay: true,
          },
        ],
        execute: async (): Promise<void> => {},
      } as GroupCommand,
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringNotIncludes(streamString.getString(), "Internal Commands");
    expectStringNotIncludes(streamString.getString(), "internal:secret");
  });

  test("Ensure non-topic commands are referred to as 'Sub-Commands' if there are no topic and no group commands", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      {
        name: "sub",
        options: [],
        positionals: [],
        execute: async (): Promise<void> => {},
      } as SubCommand,
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(streamString.getString(), "Sub-Commands");
  });

  test("Ensure global items are renamed without global if no sub or group commands", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getGlobalModifierCommand("zzz"),
      getGlobalModifierCommand("aaa"),
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(streamString.getString(), "<option>");
    expectStringIncludes(streamString.getString(), "<command>");
    expectStringIncludes(streamString.getString(), "Options");
    expectStringIncludes(streamString.getString(), "Commands");
  });

  test("Ensure global items are named with global if sub commands", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getGlobalModifierCommand("zzz", "z", true),
      getGlobalModifierCommand("aaa", "a", true),
      getSubCommandWithOption("command_a"),
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(streamString.getString(), "<global_option>");
    expectStringIncludes(streamString.getString(), "<global_command>");
    expectStringIncludes(streamString.getString(), "Global Options");
    expectStringIncludes(streamString.getString(), "Global Commands");
  });

  test("Ensure multi-command CLI usage syntax is rendered correctly: do not render global_option if no global modifiers", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry();
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(streamString.getString(), "foo");
    expectStringNotIncludes(streamString.getString(), "global_option");
  });

  test("Ensure multi-command CLI usage syntax is rendered correctly: render global_option arg if global modifiers defined", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getGlobalModifierCommand("modifier1", "m", true),
      getGlobalModifierCommand("modifier2"),
      getSubCommandWithOption("command_a"),
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(
      streamString.getString(),
      "[<global_option> [<value>]]...",
    );
  });

  test("Ensure multi-command CLI usage syntax is rendered correctly: do not render global_option multiplicity if only one defined", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getGlobalModifierCommand("modifier1"),
      getSubCommandWithOption("command_a"),
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(
      streamString.getString(),
      "[<global_option>] <global_command>",
    );
  });

  test("Ensure multi-command CLI usage syntax is rendered correctly: do not render global_option arg if none defined", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getGlobalModifierCommand("modifier1"),
      getGlobalModifierCommand("modifier2"),
      getSubCommandWithOption("command_a"),
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(
      streamString.getString(),
      "[<global_option>]... <global_command>",
    );
  });

  test("Ensure multi-command CLI usage syntax is rendered correctly: do not render global_option arg as optional if none are optional and have no default or not boolean", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getGlobalModifierCommand("modifier1", "1", true, true),
      getGlobalModifierCommand("modifier2", "2", true, true),
      getSubCommandWithOption("command_a"),
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(streamString.getString(), "[<global_option> <value>]");
  });

  test("Ensure multi-command CLI usage syntax is rendered correctly: render global_option arg as optional if at least one modifier has no arg", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getGlobalModifierCommand("modifier1", "m", true, true),
      getGlobalModifierCommand("modifier2"),
      getSubCommandWithOption("command_a"),
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(
      streamString.getString(),
      "[<global_option> [<value>]]",
    );
  });

  test("Ensure multi-command CLI usage syntax is rendered correctly: do not render command if none defined (e.g. default command is configured)", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getGlobalModifierCommand("modifier1"),
      getGlobalModifierCommand("modifier2"),
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(streamString.getString(), "<option>]...");
  });

  test("Ensure multi-command CLI usage syntax is rendered correctly: render command and global command", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getSubCommandWithOption("command_a"),
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(
      streamString.getString(),
      "<global_command>|<command>",
    );
  });

  test("Ensure multi-command CLI usage syntax is rendered correctly: do not render arg if none defined", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getSubCommandWithOption("command_a"),
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(streamString.getString(), "<command>");
  });

  test("Ensure multi-command CLI usage syntax is rendered correctly: render arg if at least one defined", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getSubCommandWithOption("command_a", true, true),
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(streamString.getString(), "<command> [<arg>");
  });

  test("Ensure multi-command CLI usage syntax is rendered correctly: render arg as optional if at least one is optional", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getSubCommandWithOption("command_a", true, true),
      getSubCommandWithOption("command_b", true),
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(streamString.getString(), "<command> [<arg> <value>]");
  });

  test("Ensure multi-command CLI usage syntax is rendered correctly: render arg as multiple if at least one multiple", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getSubCommandWithOption("command_a", true, true, true),
      getSubCommandWithOption("command_b", true),
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(
      streamString.getString(),
      "<command> [<arg> <value>]...",
    );
  });

  test("Ensure multi-command CLI usage syntax is rendered correctly: do not render arg value in [] if none are optional and have no default or not boolean", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getSubCommandWithOption("command_a", true, true, true),
      getSubCommandWithOption("command_b", true, true, true),
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    await help.execute(context);
    expectStringIncludes(
      streamString.getString(),
      "<command> <<arg> <value>>...",
    );
  });

  test("Ensure multi-command CLI usage syntax is rendered correctly: multiple global and sub commands", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getGlobalCommand("global1", true, true),
      getGlobalCommand("global2", true),
      getSubCommandWithOption("command_a", true, true),
      getSubCommandWithOption("command_b", true),
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(
      streamString.getString(),
      "<global_command>|<command> [<arg> <value>]",
    );
  });

  test("Ensure multi-command CLI usage syntax is rendered correctly: multiple global and sub commands with multiple args and optional values", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const commandRegistry = getCommandRegistry([
      getGlobalCommand("global1", true, true),
      getGlobalCommand("global2", true),
      getSubCommandWithOption(
        "command_a",
        true,
        true,
        true,
        ValueTypeName.BOOLEAN,
      ),
      getSubCommandWithOption("command_b", true),
    ]);
    const help = new MultiCommandCliHelpGlobalCommand(true, commandRegistry);

    commandRegistry.addCommand(help);

    await help.execute(context);
    expectStringIncludes(
      streamString.getString(),
      "<global_command>|<command> [<arg> [<value>]]...",
    );
  });

  test("MultiCommandCliHelpSubCommand shows the groups of a discriminated option as one of", async () => {
    const streamString = new StreamString();
    const context = getContext(streamString);
    const subCommand: SubCommand = {
      name: "draw",
      description: "draw a shape",
      options: [
        {
          name: "shape",
          description: "the shape",
          type: ComplexValueTypeName.COMPLEX,
          discriminator: "kind",
          isOptional: true,
          properties: [
            {
              name: "kind",
              type: ValueTypeName.STRING,
              allowableValues: ["circle", "rectangle"],
            },
            { name: "circle", type: ValueTypeName.NUMBER, isOptional: true },
            {
              name: "rectangle",
              type: ComplexValueTypeName.COMPLEX,
              properties: [
                { name: "width", type: ValueTypeName.NUMBER },
                { name: "height", type: ValueTypeName.NUMBER },
              ],
            },
          ],
        } as ComplexOption,
      ],
      positionals: [],
      execute: async (): Promise<void> => {},
    };
    const commandRegistry = getCommandRegistry([subCommand]);
    const help = new MultiCommandCliHelpSubCommand(true, commandRegistry);
    commandRegistry.addCommand(help);

    await help.execute(context, { command: "draw" });
    const output = streamString.getString();
    expectStringIncludes(output, "(one of: circle|rectangle selected");
    expectStringIncludes(output, "(when kind=circle, number value)");
    expectStringIncludes(output, "(when kind=rectangle)");
    expectStringNotIncludes(output, "kind=circle, number value, optional");
  });
});
