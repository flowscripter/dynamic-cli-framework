import { describe, expect, test } from "bun:test";
import {
  type Context,
  type StartupTask,
  UPGRADE_SERVICE_ID,
  type UpgradeService,
  ValueTypeName,
} from "@flowscripter/dynamic-cli-framework-api";
import DefaultCommandRegistry from "../../src/runtime/registry/DefaultCommandRegistry.ts";
import {
  findSpecifiedNonModifierCommandClause,
  run,
} from "../../src/runtime/runner.ts";
import { UpgradeSubCommand } from "../../src/service/upgrade/command/UpgradeSubCommand.ts";
import DefaultUpgradeService from "../../src/service/upgrade/DefaultUpgradeService.ts";
import DefaultStartupService from "../../src/service/startup/DefaultStartupService.ts";
import NoColorCommand from "../../src/service/printer/command/NoColorCommand.ts";
import {
  getGlobalModifierCommandWithArgument,
  getGroupCommand,
  getSubCommand,
} from "../fixtures/Command.ts";
import { getServiceProviderRegistry } from "../fixtures/ServiceProviderRegistry.ts";
import { getCLIConfig } from "../fixtures/CLIConfig.ts";
import type DefaultContext from "../../src/runtime/DefaultContext.ts";
import { getContext } from "../fixtures/Context.ts";
import WritableStreamString from "../fixtures/StreamString.ts";

function getRegistry() {
  const upgradeCommand = new UpgradeSubCommand();
  const registry = new DefaultCommandRegistry([
    upgradeCommand,
    getSubCommand("greet", [], [{ name: "who", type: ValueTypeName.STRING }]),
    getGroupCommand("plugin", [getSubCommand("upgrade", [])]),
    getGlobalModifierCommandWithArgument("profile", "p", 1, {
      type: ValueTypeName.STRING,
    }),
  ]);
  return { registry, upgradeCommand };
}

// modifier commands supplied by startup tasks, as run() receives them
const startupModifierCommands = [
  [new NoColorCommand(1)],
  [
    getGlobalModifierCommandWithArgument("log-level", "l", 1, {
      type: ValueTypeName.STRING,
    }),
  ],
];

describe("findSpecifiedNonModifierCommandClause tests", () => {
  const upgradeCases: ReadonlyArray<ReadonlyArray<string>> = [
    ["upgrade"],
    ["--no-color", "upgrade"],
    ["upgrade", "--no-color"],
    ["--log-level", "info", "upgrade"],
    ["upgrade", "--install-method", "bogus"],
  ];
  for (const args of upgradeCases) {
    test(`selects the upgrade command for: ${args.join(" ")}`, () => {
      const { registry, upgradeCommand } = getRegistry();
      const clause = findSpecifiedNonModifierCommandClause(
        args,
        startupModifierCommands,
        registry,
      );
      expect(clause?.command).toBe(upgradeCommand);
      expect(clause?.groupCommand).toBeUndefined();
    });
  }

  const otherCases: ReadonlyArray<ReadonlyArray<string>> = [
    [],
    ["upgrad"],
    ["plugin", "upgrade"],
    ["greet", "upgrade"],
    ["--profile", "upgrade"],
  ];
  for (const args of otherCases) {
    test(`does not select the top-level upgrade command for: ${args.join(" ")}`, () => {
      const { registry, upgradeCommand } = getRegistry();
      const clause = findSpecifiedNonModifierCommandClause(
        args,
        startupModifierCommands,
        registry,
      );
      expect(
        clause === undefined ||
          clause.command !== upgradeCommand ||
          !!clause.groupCommand,
      ).toBeTrue();
    });
  }

  test("plugin upgrade selects the group member", () => {
    const { registry } = getRegistry();
    const clause = findSpecifiedNonModifierCommandClause(
      ["plugin", "upgrade"],
      [],
      registry,
    );
    expect(clause?.groupCommand?.name).toEqual("plugin");
  });
});

describe("runner upgradeCommandSpecified tests", () => {
  async function runAndReadFromStartupTask(args: ReadonlyArray<string>) {
    const { registry } = getRegistry();
    const context = getContext(new WritableStreamString()) as DefaultContext;
    const upgradeService = new DefaultUpgradeService(
      { supportedPlatforms: [] },
      getCLIConfig("example-cli"),
    );
    context.addServiceInstance(UPGRADE_SERVICE_ID, upgradeService);

    let seen: boolean | undefined;
    const startupService = new DefaultStartupService();
    const task: StartupTask = {
      id: "reader",
      priority: 50,
      mode: "blocking",
      run: (taskContext: Context) => {
        seen = (
          taskContext.getServiceById(UPGRADE_SERVICE_ID) as UpgradeService
        ).upgradeCommandSpecified;
        return Promise.resolve();
      },
    };
    startupService.registerTask(task);

    await run(
      args,
      registry,
      getServiceProviderRegistry(),
      undefined,
      undefined,
      context,
      undefined,
      startupService,
    );
    return seen;
  }

  test("is true in startup tasks when the upgrade command is specified", async () => {
    expect(
      await runAndReadFromStartupTask(["upgrade", "--install-method", "bogus"]),
    ).toBeTrue();
  });

  test("is false in startup tasks for another command", async () => {
    expect(await runAndReadFromStartupTask(["greet", "upgrade"])).toBeFalse();
  });

  test("is false in startup tasks for a group member named upgrade", async () => {
    expect(await runAndReadFromStartupTask(["plugin", "upgrade"])).toBeFalse();
  });

  test("is undefined without a resolver", () => {
    const upgradeService = new DefaultUpgradeService(
      { supportedPlatforms: [] },
      getCLIConfig("example-cli"),
    );
    expect(upgradeService.upgradeCommandSpecified).toBeUndefined();
  });
});
