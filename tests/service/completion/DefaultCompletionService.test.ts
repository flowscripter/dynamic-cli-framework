import path from "node:path";
import { describe, expect, test } from "bun:test";
import DefaultCompletionService from "../../../src/service/completion/DefaultCompletionService.ts";
import DefaultCommandRegistry from "../../../src/runtime/registry/DefaultCommandRegistry.ts";
import { ShellType } from "@flowscripter/dynamic-cli-framework-api";
import type { SubCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { GroupCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { GlobalCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { GlobalModifierCommand } from "@flowscripter/dynamic-cli-framework-api";
import { ValueTypeName } from "@flowscripter/dynamic-cli-framework-api";
import type { Context } from "@flowscripter/dynamic-cli-framework-api";

function makeSubCommand(
  name: string,
  description = "",
  options: SubCommand["options"] = [],
  positionals: SubCommand["positionals"] = [],
): SubCommand {
  return {
    name,
    description,
    enableConfiguration: false,
    options,
    positionals,
    execute: () => Promise.resolve(),
  };
}

function makeGroupCommand(
  name: string,
  description: string,
  members: SubCommand[],
): GroupCommand {
  return {
    name,
    description,
    enableConfiguration: false,
    memberSubCommands: members,
    execute: (_context: Context) => Promise.resolve(),
  };
}

function makeGlobalCommand(name: string, description: string): GlobalCommand {
  return {
    name,
    description,
    enableConfiguration: false,
    argument: { type: ValueTypeName.BOOLEAN },
    execute: () => Promise.resolve(),
  };
}

function makeGlobalModifierCommand(
  name: string,
  description: string,
): GlobalModifierCommand {
  return {
    name,
    description,
    enableConfiguration: false,
    argument: { type: ValueTypeName.BOOLEAN },
    executePriority: 0,
    execute: () => Promise.resolve(),
  };
}

describe("DefaultCompletionService", () => {
  function createService(
    commands: Array<
      SubCommand | GroupCommand | GlobalCommand | GlobalModifierCommand
    >,
  ): DefaultCompletionService {
    const service = new DefaultCompletionService();
    const registry = new DefaultCommandRegistry(commands);
    service.setCommandRegistry(registry);
    return service;
  }

  test("returns empty completions if no registry set", async () => {
    const service = new DefaultCompletionService();
    const result = await service.generateCompletions(
      ShellType.BASH,
      "mycli ",
      6,
    );
    expect(result).toEqual([]);
  });

  test("completes command names from prefix", async () => {
    const service = createService([
      makeSubCommand("help", "Display help"),
      makeSubCommand("history", "Show history"),
      makeSubCommand("run", "Run something"),
    ]);

    const result = await service.generateCompletions(
      ShellType.BASH,
      "mycli h",
      7,
    );
    expect(result.length).toEqual(2);
    expect(result.map((r) => r.value)).toContain("help");
    expect(result.map((r) => r.value)).toContain("history");
  });

  test("completes all commands when no prefix", async () => {
    const service = createService([
      makeSubCommand("help", "Display help"),
      makeSubCommand("run", "Run something"),
    ]);

    const result = await service.generateCompletions(
      ShellType.BASH,
      "mycli ",
      6,
    );
    expect(result.map((r) => r.value)).toContain("help");
    expect(result.map((r) => r.value)).toContain("run");
  });

  test("completes group:member joined names", async () => {
    const members = [
      makeSubCommand("integration", "Install completion"),
      makeSubCommand("complete", "Generate completions"),
    ];
    const group = makeGroupCommand(
      "completion",
      "Completion management",
      members,
    );
    const service = createService([group]);

    const result = await service.generateCompletions(
      ShellType.BASH,
      "mycli comp",
      10,
    );
    const values = result.map((r) => r.value);
    expect(values).toContain("completion");
    expect(values).toContain("completion:integration");
    expect(values).toContain("completion:complete");
  });

  test("completes member sub-commands after group:", async () => {
    const members = [
      makeSubCommand("integration", "Install completion"),
      makeSubCommand("complete", "Generate completions"),
    ];
    const group = makeGroupCommand(
      "completion",
      "Completion management",
      members,
    );
    const service = createService([group]);

    const result = await service.generateCompletions(
      ShellType.BASH,
      "mycli completion:i",
      18,
    );
    const values = result.map((r) => r.value);
    expect(values).toContain("completion:integration");
    expect(values).not.toContain("completion:complete");
  });

  test("completes sub-command options", async () => {
    const cmd = makeSubCommand("deploy", "Deploy app", [
      {
        name: "target",
        type: ValueTypeName.STRING,
        description: "Deploy target",
        isOptional: true,
      },
      {
        name: "force",
        type: ValueTypeName.BOOLEAN,
        description: "Force deploy",
        isOptional: true,
        shortAlias: "f",
      },
    ]);
    const service = createService([cmd]);

    const result = await service.generateCompletions(
      ShellType.BASH,
      "mycli deploy --t",
      16,
    );
    const values = result.map((r) => r.value);
    expect(values).toContain("--target");
  });

  test("completes option allowable values", async () => {
    const cmd = makeSubCommand("deploy", "Deploy app", [
      {
        name: "env",
        type: ValueTypeName.STRING,
        description: "Environment",
        isOptional: true,
        allowableValues: ["staging", "production", "development"],
      },
    ]);
    const service = createService([cmd]);

    const result = await service.generateCompletions(
      ShellType.BASH,
      "mycli deploy --env st",
      21,
    );
    const values = result.map((r) => r.value);
    expect(values).toContain("staging");
    expect(values).not.toContain("production");
  });

  test("completes global modifier commands with -- prefix", async () => {
    const modifier = makeGlobalModifierCommand(
      "verbose",
      "Enable verbose output",
    );
    const cmd = makeSubCommand("run", "Run something");
    const service = createService([modifier, cmd]);

    const result = await service.generateCompletions(
      ShellType.BASH,
      "mycli --v",
      9,
    );
    const values = result.map((r) => r.value);
    expect(values).toContain("--verbose");
  });

  test("completes global commands with -- prefix", async () => {
    const global = makeGlobalCommand("version", "Show version");
    const cmd = makeSubCommand("run", "Run something");
    const service = createService([global, cmd]);

    const result = await service.generateCompletions(
      ShellType.BASH,
      "mycli --ver",
      11,
    );
    const values = result.map((r) => r.value);
    expect(values).toContain("--version");
  });

  test("returns empty completions after GlobalCommand with trailing space (no allowable values)", async () => {
    const global = makeGlobalCommand("verbose", "Enable verbose output");
    const cmd = makeSubCommand("run", "Run something");
    const service = createService([global, cmd]);

    const result = await service.generateCompletions(
      ShellType.BASH,
      "mycli --verbose ",
      16,
    );
    expect(result).toEqual([]);
  });

  test("returns allowable values after GlobalCommand with trailing space", async () => {
    const global: GlobalCommand = {
      name: "env",
      description: "Set environment",
      enableConfiguration: false,
      argument: {
        type: ValueTypeName.STRING,
        allowableValues: ["staging", "production", "development"],
      },
      execute: () => Promise.resolve(),
    };
    const service = createService([global]);

    const result = await service.generateCompletions(
      ShellType.BASH,
      "mycli --env ",
      12,
    );
    const values = result.map((r) => r.value);
    expect(values).toContain("staging");
    expect(values).toContain("production");
    expect(values).toContain("development");
  });

  test("returns filtered allowable values after GlobalCommand with partial value", async () => {
    const global: GlobalCommand = {
      name: "env",
      description: "Set environment",
      enableConfiguration: false,
      argument: {
        type: ValueTypeName.STRING,
        allowableValues: ["staging", "production", "development"],
      },
      execute: () => Promise.resolve(),
    };
    const service = createService([global]);

    const result = await service.generateCompletions(
      ShellType.BASH,
      "mycli --env st",
      14,
    );
    const values = result.map((r) => r.value);
    expect(values).toContain("staging");
    expect(values).not.toContain("production");
    expect(values).not.toContain("development");
  });

  test("returns empty completions after --help with trailing space (regression)", async () => {
    const helpGlobal: GlobalCommand = {
      name: "help",
      description: "Display help",
      enableConfiguration: false,
      argument: { type: ValueTypeName.STRING, isOptional: true },
      execute: () => Promise.resolve(),
    };
    const cmd = makeSubCommand("run", "Run something");
    const service = createService([helpGlobal, cmd]);

    const result = await service.generateCompletions(
      ShellType.BASH,
      "mycli --help ",
      13,
    );
    expect(result).toEqual([]);
  });

  test("formatCompletions delegates to shell handler", () => {
    const service = new DefaultCompletionService();
    const result = service.formatCompletions(ShellType.FISH, [
      { value: "help", description: "Display help" },
    ]);
    expect(result).toEqual("help\tDisplay help");
  });

  test("getBootstrapScript delegates to shell handler", () => {
    const service = new DefaultCompletionService();
    const result = service.getBootstrapScript(
      ShellType.BASH,
      "mycli",
      "/opt/bin/mycli",
    );
    expect(result).toContain("_mycli_completions");
  });

  test("getDefaultConfigPath delegates to shell handler", () => {
    const service = new DefaultCompletionService();
    const result = service.getDefaultConfigPath(ShellType.ZSH);
    expect(result).toEndWith(path.sep + ".zshrc");
  });

  test("parseCompletionContext delegates to shell handler", () => {
    const service = new DefaultCompletionService();
    const result = service.parseCompletionContext(ShellType.BASH, [
      "mycli help",
      "10",
    ]);
    expect(result.line).toEqual("mycli help");
    expect(result.cursorPosition).toEqual(10);
  });
});
