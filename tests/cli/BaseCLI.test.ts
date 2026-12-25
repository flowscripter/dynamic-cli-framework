import process from "node:process";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "bun:test";
import {
  getGlobalModifierCommandWithArgument,
  getSubCommand,
  getSubCommandWithOptionAndPositional,
} from "../fixtures/Command.ts";
import { getCLIConfig } from "../fixtures/CLIConfig.ts";
import { RunState } from "@flowscripter/dynamic-cli-framework-api";
import { ValueTypeName } from "@flowscripter/dynamic-cli-framework-api";
import SyntaxHighlighterServiceProvider from "../../src/service/syntaxHighlighter/SyntaxHighlighterServiceProvider.ts";
import BaseCLI from "../../src/cli/BaseCLI.ts";
import { AUTO_UPGRADE_STARTUP_TASK_PRIORITY } from "../../src/runtime/lifecycle/priorities.ts";
import type { KeyValueService } from "@flowscripter/dynamic-cli-framework-api";
import {
  InstallMethod,
  KEY_VALUE_SERVICE_ID,
  SupportedArch,
  SupportedOs,
  UPGRADE_SERVICE_ID,
} from "@flowscripter/dynamic-cli-framework-api";
import type BaseCLIFeatureOptions from "../../src/cli/BaseCLIFeatureOptions.ts";
import type {
  ServiceInfo,
  ServiceProvider,
} from "@flowscripter/dynamic-cli-framework-api";
import type {
  Context,
  SubCommand,
} from "@flowscripter/dynamic-cli-framework-api";
import type { CLIConfig } from "@flowscripter/dynamic-cli-framework-api";
import StreamString from "../fixtures/StreamString.ts";
import { expectStringEquals, expectStringIncludes } from "../fixtures/util.ts";
import TtyTerminal from "../../src/terminal/TtyTerminal.ts";
import NonTtyTerminal from "../../src/terminal/NonTtyTerminal.ts";
import TtyStyler from "../../src/terminal/TtyStyler.ts";
import type KeyReader from "../../src/terminal/KeyReader.ts";
import { IMAGE_PRINTER_SERVICE_ID } from "@flowscripter/dynamic-cli-framework-api";
import {
  PLUGIN_SERVICE_ID,
  SPAWN_SERVICE_ID,
} from "@flowscripter/dynamic-cli-framework-api";
import DefaultUpgradeService from "../../src/service/upgrade/DefaultUpgradeService.ts";
import UpgradeServiceProvider from "../../src/service/upgrade/UpgradeServiceProvider.ts";
import { BACKGROUND_TASK_GRACE_PERIOD_MS } from "../../src/runtime/lifecycle/BackgroundTasks.ts";
import CompletionServiceProvider from "../../src/service/completion/CompletionServiceProvider.ts";
import {
  MultiCommandCliHelpGlobalCommand,
  MultiCommandCliHelpSubCommand,
} from "../../src/command/MultiCommandCliHelpCommand.ts";
import type { Values } from "@flowscripter/dynamic-cli-framework-api";

const mockKeyReader: KeyReader = {
  enableRawMode() {},
  disableRawMode() {},
  readKey: () => Promise.resolve({}),
  readRaw: () => Promise.resolve(""),
};

describe("BaseCLI tests", () => {
  test("BaseCLI no command specified works", async () => {
    const config = getCLIConfig();
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();
    const baseCLI = new BaseCLI(
      config,
      dummyStdout.writableStream,
      dummyStderr.writableStream,
      false,
      false,
      new TtyTerminal(dummyStdout.writeStream),
      new TtyTerminal(dummyStderr.writeStream),
      new TtyStyler(3),
      mockKeyReader,
    );

    baseCLI.addCommand(getSubCommandWithOptionAndPositional());

    const runResult = await baseCLI.run([]);

    expect(runResult.runState).toEqual(RunState.NO_COMMAND);
  });

  test("BaseCLI command execution works", async () => {
    const config = getCLIConfig();
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();
    const baseCLI = new BaseCLI(
      config,
      dummyStdout.writableStream,
      dummyStderr.writableStream,
      false,
      false,
      new TtyTerminal(dummyStdout.writeStream),
      new TtyTerminal(dummyStderr.writeStream),
      new TtyStyler(3),
      mockKeyReader,
    );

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

    baseCLI.addCommand(modifierCommand);
    baseCLI.addCommand(subCommand);

    const runResult = await baseCLI.run([
      "unused",
      "--modifier=bar",
      "command",
      "--foo",
      "bar",
    ]);

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(modifierHasRun).toBeTrue();
    expect(subHasRun).toBeTrue();
    expectStringEquals(dummyStdout.getString(), "");
    expectStringIncludes(dummyStderr.getString(), "Unused arg: unused");
  });

  test("BaseCLI context exposes isTty derived from terminals and key reader", async () => {
    const config = getCLIConfig();
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();
    const baseCLI = new BaseCLI(
      config,
      dummyStdout.writableStream,
      dummyStderr.writableStream,
      false,
      false,
      new TtyTerminal(dummyStdout.writeStream),
      new NonTtyTerminal(dummyStderr.writeStream),
      new TtyStyler(3),
      undefined,
      { promptingEnabled: false },
    );
    const subCommand = getSubCommand("command", [], []);
    let isTty: unknown;
    subCommand.execute = (context): Promise<void> => {
      isTty = context.isTty;
      return Promise.resolve();
    };
    baseCLI.addCommand(subCommand);

    const runResult = await baseCLI.run(["command"]);

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(isTty).toEqual({ stdin: false, stdout: true, stderr: false });
  });

  test("BaseCLI reports missing value when --theme is given no value", async () => {
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();
    const baseCLI = new BaseCLI(
      getCLIConfig(),
      dummyStdout.writableStream,
      dummyStderr.writableStream,
      false,
      false,
      new TtyTerminal(dummyStdout.writeStream),
      new TtyTerminal(dummyStderr.writeStream),
      new TtyStyler(3),
      mockKeyReader,
    );
    baseCLI.addCommand(getSubCommand("command", [], []));

    const runResult = await baseCLI.run(["--version", "--theme"]);

    expect(runResult.runState).toEqual(RunState.PARSE_ERROR);
    expect(dummyStdout.getString()).not.toContain(getCLIConfig().version);
    expectStringIncludes(dummyStderr.getString(), "(missing value)");
  });

  test("BaseCLI run reports formatted error for missing explicit config file", async () => {
    const config = getCLIConfig();
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();
    const baseCLI = new BaseCLI(
      config,
      dummyStdout.writableStream,
      dummyStderr.writableStream,
      false,
      false,
      new TtyTerminal(dummyStdout.writeStream),
      new TtyTerminal(dummyStderr.writeStream),
      new TtyStyler(3),
      mockKeyReader,
      { configFileSupportEnabled: true },
    );

    baseCLI.addCommand(getSubCommand("command", [], []));

    const runResult = await baseCLI.run([
      "--config",
      "/nonexistent/path/config.json",
      "command",
    ]);

    expect(runResult.runState).toEqual(RunState.RUNTIME_ERROR);
    expectStringIncludes(dummyStderr.getString(), "Execution error");
    expectStringIncludes(
      dummyStderr.getString(),
      "doesn't exist or not visible",
    );
  });

  test("BaseCLI run executes config:dump when config file support is enabled", async () => {
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();
    const baseCLI = new BaseCLI(
      getCLIConfig("foo" + Math.random()),
      dummyStdout.writableStream,
      dummyStderr.writableStream,
      false,
      false,
      new TtyTerminal(dummyStdout.writeStream),
      new TtyTerminal(dummyStderr.writeStream),
      new TtyStyler(3),
      mockKeyReader,
      { configFileSupportEnabled: true },
    );

    baseCLI.addServiceProvider(new SyntaxHighlighterServiceProvider(50));
    baseCLI.addCommand(getSubCommand("command", [], []));

    const runResult = await baseCLI.run(["config:dump"]);

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(dummyStdout.getString().length).toBeGreaterThan(0);
  });

  test("BaseCLI run executes config:set, config:get and config:unset end to end", async () => {
    const home = await fs.mkdtemp(path.join(tmpdir(), "home-"));
    const originalHome = process.env["HOME"];
    process.env["HOME"] = home;
    try {
      const run = async (args: Array<string>) => {
        const dummyStdout = new StreamString();
        const dummyStderr = new StreamString();
        const baseCLI = new BaseCLI(
          getCLIConfig("e2e"),
          dummyStdout.writableStream,
          dummyStderr.writableStream,
          false,
          false,
          new TtyTerminal(dummyStdout.writeStream),
          new TtyTerminal(dummyStderr.writeStream),
          new TtyStyler(3),
          mockKeyReader,
          { configFileSupportEnabled: true },
        );
        const connect: SubCommand = {
          name: "connect",
          enableConfiguration: true,
          options: [
            {
              name: "port",
              type: ValueTypeName.INTEGER,
              maxValueInclusive: 65535,
            },
            { name: "secure", type: ValueTypeName.BOOLEAN, isOptional: true },
          ],
          positionals: [],
          execute: () => Promise.resolve(),
        };
        baseCLI.addCommand(connect);
        const runResult = await baseCLI.run(args);
        return {
          runResult,
          out: dummyStdout.getString(),
          err: dummyStderr.getString(),
        };
      };

      const set = await run([
        "config:set",
        "--command",
        "connect",
        "--option",
        "port",
        "--value",
        "8080",
      ]);
      expect(set.runResult.runState).toEqual(RunState.SUCCESS);
      expect(
        JSON.parse(await fs.readFile(path.join(home, ".e2e.json"), "utf8")),
      ).toEqual({
        defaults: { connect: { port: 8080 } },
      });

      const invalid = await run([
        "config:set",
        "--command",
        "connect",
        "--option",
        "port",
        "--value",
        "99999",
      ]);
      expect(invalid.runResult.runState).toEqual(RunState.PARSE_ERROR);

      const flag = await run([
        "config:set",
        "--command",
        "connect",
        "--option",
        "secure",
        "--value",
        "true",
      ]);
      expect(flag.runResult.runState).toEqual(RunState.SUCCESS);

      const get = await run(["config:get", "--command", "connect"]);
      expect(get.runResult.runState).toEqual(RunState.SUCCESS);
      expectStringIncludes(
        get.out,
        "port  INTEGER required (range: ..65535) = 8080",
      );

      const unset = await run([
        "config:unset",
        "--command",
        "connect",
        "--option",
        "port",
      ]);
      expect(unset.runResult.runState).toEqual(RunState.SUCCESS);
      expect(
        JSON.parse(await fs.readFile(path.join(home, ".e2e.json"), "utf8")),
      ).toEqual({
        defaults: { connect: { secure: true } },
      });

      const stdinFlag = await run([
        "config:set",
        "--command",
        "connect",
        "--option",
        "port",
        "--value",
        "1",
        "--value-stdin",
      ]);
      expect(stdinFlag.runResult.runState).toEqual(RunState.PARSE_ERROR);
    } finally {
      process.env["HOME"] = originalHome;
    }
  });

  test("BaseCLI config:set parse errors do not print a SECRET value", async () => {
    const home = await fs.mkdtemp(path.join(tmpdir(), "home-"));
    const originalHome = process.env["HOME"];
    process.env["HOME"] = home;
    try {
      const dummyStdout = new StreamString();
      const dummyStderr = new StreamString();
      const baseCLI = new BaseCLI(
        getCLIConfig("e2e"),
        dummyStdout.writableStream,
        dummyStderr.writableStream,
        false,
        false,
        new TtyTerminal(dummyStdout.writeStream),
        new TtyTerminal(dummyStderr.writeStream),
        new TtyStyler(3),
        mockKeyReader,
        { configFileSupportEnabled: true },
      );
      baseCLI.addCommand({
        name: "connect",
        enableConfiguration: true,
        options: [
          {
            name: "token",
            type: ValueTypeName.SECRET,
            validate: (value) =>
              (value as string).length < 20 ? "too short" : undefined,
          },
        ],
        positionals: [],
        execute: () => Promise.resolve(),
      } as SubCommand);

      const runResult = await baseCLI.run([
        "config:set",
        "--command",
        "connect",
        "--option",
        "token",
        "--value",
        "hunter2-secret",
      ]);

      expect(runResult.runState).toEqual(RunState.PARSE_ERROR);
      expectStringIncludes(dummyStderr.getString(), "too short");
      expect(dummyStderr.getString()).not.toContain("hunter2-secret");
      expect(dummyStdout.getString()).not.toContain("hunter2-secret");
    } finally {
      process.env["HOME"] = originalHome;
    }
  });

  test("BaseCLI config:set parse errors print the value of an option which is not a SECRET", async () => {
    const home = await fs.mkdtemp(path.join(tmpdir(), "home-"));
    const originalHome = process.env["HOME"];
    process.env["HOME"] = home;
    try {
      const dummyStdout = new StreamString();
      const dummyStderr = new StreamString();
      const baseCLI = new BaseCLI(
        getCLIConfig("e2e"),
        dummyStdout.writableStream,
        dummyStderr.writableStream,
        false,
        false,
        new TtyTerminal(dummyStdout.writeStream),
        new TtyTerminal(dummyStderr.writeStream),
        new TtyStyler(3),
        mockKeyReader,
        { configFileSupportEnabled: true },
      );
      baseCLI.addCommand({
        name: "connect",
        enableConfiguration: true,
        options: [
          {
            name: "host",
            type: ValueTypeName.STRING,
            validate: (value) =>
              (value as string).length < 20 ? "too short" : undefined,
          },
        ],
        positionals: [],
        execute: () => Promise.resolve(),
      } as SubCommand);

      const runResult = await baseCLI.run([
        "config:set",
        "--command",
        "connect",
        "--option",
        "host",
        "--value",
        "hunter2-secret",
      ]);

      expect(runResult.runState).toEqual(RunState.PARSE_ERROR);
      expectStringIncludes(dummyStderr.getString(), "too short");
      expectStringIncludes(dummyStderr.getString(), "hunter2-secret");
    } finally {
      process.env["HOME"] = originalHome;
    }
  });

  test("Command and service key value scope isolation works", async () => {
    // ensure we can remove the config file written by the test
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();
    const appName = "foo" + Math.random();
    const baseCLI = new BaseCLI(
      getCLIConfig(appName),
      dummyStdout.writableStream,
      dummyStderr.writableStream,
      false,
      false,
      new TtyTerminal(dummyStdout.writeStream),
      new TtyTerminal(dummyStderr.writeStream),
      new TtyStyler(3),
      mockKeyReader,
      {
        configFileSupportEnabled: true,
        keyValueServiceEnabled: true,
      },
    );

    let serviceProvider1Initialised = false;
    let serviceProvider2Initialised = false;
    let service1MethodInvoked = false;
    let service2MethodInvoked = false;
    let modifierHasRun = false;
    let subHasRun = false;

    const SERVICE_1 = "service1";
    const SERVICE_2 = "service2";

    interface ServiceInterface {
      serviceMethod(context: Context): Promise<void>;
    }

    class DefaultService1 implements ServiceInterface {
      // permanently bound to service1's own scope, set once during initService() - must never be
      // affected by whichever other scope happens to be "current" elsewhere.
      copyOfKeyValueService: KeyValueService | undefined;

      async serviceMethod(context: Context): Promise<void> {
        // service1's own scope: untouched by modifierCommand's writes to its own ("modifier")
        // scope, even though serviceMethod() is invoked from inside modifierCommand.execute().
        expect(await this.copyOfKeyValueService!.get("name")).toEqual(
          "service1-init-value",
        );

        // the context passed through from modifierCommand.execute() is still scoped to the
        // "modifier" command, not to service1 - it must see modifierCommand's own write.
        const commandScopedKeyValueService = context.getServiceById(
          KEY_VALUE_SERVICE_ID,
        ) as KeyValueService;
        expect(await commandScopedKeyValueService.get("name")).toEqual(
          "modifierCommand-value",
        );

        service1MethodInvoked = true;
      }
    }

    class DefaultService2 implements ServiceInterface {
      copyOfKeyValueService: KeyValueService | undefined;

      async serviceMethod(context: Context): Promise<void> {
        expect(await this.copyOfKeyValueService!.get("name")).toEqual(
          "service2-init-value",
        );

        const commandScopedKeyValueService = context.getServiceById(
          KEY_VALUE_SERVICE_ID,
        ) as KeyValueService;
        expect(await commandScopedKeyValueService.get("name")).toEqual(
          "subCommand-value",
        );

        service2MethodInvoked = true;
      }
    }

    class ServiceProvider1 implements ServiceProvider {
      readonly serviceId = SERVICE_1;
      readonly servicePriority = 1;

      defaultService1: DefaultService1 | undefined;

      getServiceInfo(_cliConfig: CLIConfig): Promise<ServiceInfo> {
        this.defaultService1 = new DefaultService1();
        return Promise.resolve({
          service: this.defaultService1,
          commands: [],
        });
      }

      async initService(context: Context): Promise<void> {
        const keyValueService = context.getServiceById(
          KEY_VALUE_SERVICE_ID,
        ) as KeyValueService;

        expect(await keyValueService.has("name")).toBeFalse();
        await keyValueService.set("name", "service1-init-value");

        this.defaultService1!.copyOfKeyValueService = keyValueService;

        serviceProvider1Initialised = true;
      }
    }

    class ServiceProvider2 implements ServiceProvider {
      readonly serviceId = SERVICE_2;
      readonly servicePriority = 2;

      defaultService2: DefaultService2 | undefined;

      getServiceInfo(_cliConfig: CLIConfig): Promise<ServiceInfo> {
        this.defaultService2 = new DefaultService2();
        return Promise.resolve({
          service: this.defaultService2,
          commands: [],
        });
      }

      async initService(context: Context): Promise<void> {
        const keyValueService = context.getServiceById(
          KEY_VALUE_SERVICE_ID,
        ) as KeyValueService;

        expect(await keyValueService.has("name")).toBeFalse();
        await keyValueService.set("name", "service2-init-value");

        this.defaultService2!.copyOfKeyValueService = keyValueService;

        serviceProvider2Initialised = true;
      }
    }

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

    modifierCommand.execute = async (context): Promise<void> => {
      const keyValueService = context.getServiceById(
        KEY_VALUE_SERVICE_ID,
      ) as KeyValueService;

      expect(await keyValueService.has("name")).toBeFalse();
      await keyValueService.set("name", "modifierCommand-value");

      const service1 = context.getServiceById(SERVICE_1) as ServiceInterface;

      await service1.serviceMethod(context);

      // service1's serviceMethod() must not have leaked into this command's own scope.
      expect(await keyValueService.get("name")).toEqual(
        "modifierCommand-value",
      );

      modifierHasRun = true;
    };
    subCommand.execute = async (context): Promise<void> => {
      const keyValueService = context.getServiceById(
        KEY_VALUE_SERVICE_ID,
      ) as KeyValueService;

      expect(await keyValueService.has("name")).toBeFalse();
      await keyValueService.set("name", "subCommand-value");

      const service2 = context.getServiceById(SERVICE_2) as ServiceInterface;

      await service2.serviceMethod(context);

      expect(await keyValueService.get("name")).toEqual("subCommand-value");

      subHasRun = true;
    };

    baseCLI.addServiceProvider(new ServiceProvider1());
    baseCLI.addServiceProvider(new ServiceProvider2());
    baseCLI.addCommand(modifierCommand);
    baseCLI.addCommand(subCommand);

    const runResult = await baseCLI.run([
      "unused",
      "--modifier=bar",
      "command",
      "--foo",
      "bar",
    ]);

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(serviceProvider1Initialised).toBeTrue();
    expect(serviceProvider2Initialised).toBeTrue();
    expect(modifierHasRun).toBeTrue();
    expect(service1MethodInvoked).toBeTrue();
    expect(subHasRun).toBeTrue();
    expect(service2MethodInvoked).toBeTrue();

    // cleanup - the config flush happens on a ShutdownTask
    // and this test file's static ShutdownServiceProvider guard means shutdown only truly runs
    // once across this whole file's tests so tolerate it if the file doesn't exist.
    await fs.rm(
      path.join(process.env.HOME!, `.${appName.replace(/\W/g, "")}.json`),
      {
        force: true,
      },
    );
  });

  test("BaseCLI without keyReader and promptingEnabled false works", async () => {
    const config = getCLIConfig();
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();
    const baseCLI = new BaseCLI(
      config,
      dummyStdout.writableStream,
      dummyStderr.writableStream,
      false,
      false,
      new TtyTerminal(dummyStdout.writeStream),
      new TtyTerminal(dummyStderr.writeStream),
      new TtyStyler(3),
      undefined,
      { promptingEnabled: false },
    );

    baseCLI.addCommand(getSubCommandWithOptionAndPositional());

    const runResult = await baseCLI.run([]);

    expect(runResult.runState).toEqual(RunState.NO_COMMAND);
  });

  test("BaseCLI without keyReader and promptingEnabled true throws", async () => {
    const config = getCLIConfig();
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();
    const baseCLI = new BaseCLI(
      config,
      dummyStdout.writableStream,
      dummyStderr.writableStream,
      false,
      false,
      new TtyTerminal(dummyStdout.writeStream),
      new TtyTerminal(dummyStderr.writeStream),
      new TtyStyler(3),
      undefined,
      { promptingEnabled: true },
    );

    baseCLI.addCommand(getSubCommandWithOptionAndPositional());

    await expect(baseCLI.run([])).rejects.toThrow(
      "promptingEnabled requires a keyReader and a TTY stderr terminal",
    );
  });

  test("BaseCLI with non-TTY stderr terminal and promptingEnabled true throws even with a keyReader", async () => {
    const config = getCLIConfig();
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();
    const baseCLI = new BaseCLI(
      config,
      dummyStdout.writableStream,
      dummyStderr.writableStream,
      false,
      false,
      new TtyTerminal(dummyStdout.writeStream),
      new NonTtyTerminal(dummyStderr.writeStream),
      new TtyStyler(3),
      mockKeyReader,
      { promptingEnabled: true },
    );

    baseCLI.addCommand(getSubCommandWithOptionAndPositional());

    await expect(baseCLI.run([])).rejects.toThrow(
      "promptingEnabled requires a keyReader and a TTY stderr terminal",
    );
  });

  test("BaseCLI with non-TTY stdout terminal skips ImagePrinterServiceProvider", async () => {
    const config = getCLIConfig();
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();
    const baseCLI = new BaseCLI(
      config,
      dummyStdout.writableStream,
      dummyStderr.writableStream,
      false,
      false,
      new NonTtyTerminal(dummyStdout.writeStream),
      new TtyTerminal(dummyStderr.writeStream),
      new TtyStyler(3),
      mockKeyReader,
      { imagePrinterServiceEnabled: true },
    );

    const command = getSubCommand("command", [], []);
    let serviceExists: boolean | undefined;
    command.execute = (context): Promise<void> => {
      serviceExists = context.doesServiceExist(IMAGE_PRINTER_SERVICE_ID);
      return Promise.resolve();
    };
    baseCLI.addCommand(command);

    const runResult = await baseCLI.run(["command"]);

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(serviceExists).toBeFalse();
  });

  test("BaseCLI with pluginServiceEnabled registers PluginServiceProvider, its command and SpawnServiceProvider", async () => {
    const config = getCLIConfig();
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();
    const baseCLI = new BaseCLI(
      config,
      dummyStdout.writableStream,
      dummyStderr.writableStream,
      false,
      false,
      new TtyTerminal(dummyStdout.writeStream),
      new TtyTerminal(dummyStderr.writeStream),
      new TtyStyler(3),
      mockKeyReader,
      {
        pluginServiceEnabled: true,
        pluginServiceRemoteConfig: {
          name: "test-remote",
          registryUrl: "https://registry.npmjs.org",
          packageJsonNamespace: "test-ns",
        },
        pluginServiceLocalConfig: {
          nodeModulesPath:
            "/tmp/nonexistent-plugin-service-provider-test/node_modules",
          packageJsonNamespace: "test-ns",
        },
      },
    );

    const command = getSubCommand("command", [], []);
    let serviceExists: boolean | undefined;
    let spawnServiceExists: boolean | undefined;
    command.execute = (context): Promise<void> => {
      serviceExists = context.doesServiceExist(PLUGIN_SERVICE_ID);
      spawnServiceExists = context.doesServiceExist(SPAWN_SERVICE_ID);
      return Promise.resolve();
    };
    baseCLI.addCommand(command);

    const runResult = await baseCLI.run(["command"]);

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(serviceExists).toBeTrue();
    expect(spawnServiceExists).toBeTrue();
  });

  function getPluginCLI(
    pluginCommandsFactory?: BaseCLIFeatureOptions["pluginCommandsFactory"],
  ): {
    baseCLI: BaseCLI;
    dummyStderr: StreamString;
  } {
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();
    const baseCLI = new BaseCLI(
      getCLIConfig(),
      dummyStdout.writableStream,
      dummyStderr.writableStream,
      false,
      false,
      new TtyTerminal(dummyStdout.writeStream),
      new TtyTerminal(dummyStderr.writeStream),
      new TtyStyler(3),
      mockKeyReader,
      {
        pluginServiceEnabled: true,
        pluginServiceRemoteConfig: {
          name: "test-remote",
          registryUrl: "https://registry.npmjs.org",
          packageJsonNamespace: "test-ns",
        },
        pluginServiceLocalConfig: {
          nodeModulesPath:
            "/tmp/nonexistent-plugin-commands-factory-test/node_modules",
          packageJsonNamespace: "test-ns",
        },
        ...(pluginCommandsFactory ? { pluginCommandsFactory } : {}),
      },
    );
    baseCLI.addCommand(getSubCommand("command", [], []));
    return { baseCLI, dummyStderr };
  }

  test("BaseCLI with pluginCommandsFactory registers its commands in place of the plugin group", async () => {
    const command = getSubCommand("my-plugins", [], []);
    let executed = false;
    command.execute = (): Promise<void> => {
      executed = true;
      return Promise.resolve();
    };

    const custom = getPluginCLI(() => [command]);
    const result = await custom.baseCLI.run(["my-plugins"]);
    expect(result.runState).toEqual(RunState.SUCCESS);
    expect(executed).toBeTrue();
    expect(custom.dummyStderr.getString()).not.toContain("Unused arg");

    const replaced = getPluginCLI(() => [command]);
    await replaced.baseCLI.run(["plugin", "list"]);
    expectStringIncludes(
      replaced.dummyStderr.getString(),
      "Unused args: plugin list",
    );
  });

  test("BaseCLI without pluginCommandsFactory registers the default plugin group", async () => {
    const defaultCLI = getPluginCLI();
    const result = await defaultCLI.baseCLI.run(["plugin", "list"]);
    expect(result.runState).toEqual(RunState.SUCCESS);
    expect(defaultCLI.dummyStderr.getString()).not.toContain("Unused arg");

    const unknown = getPluginCLI();
    await unknown.baseCLI.run(["my-plugins"]);
    expectStringIncludes(
      unknown.dummyStderr.getString(),
      "Unused arg: my-plugins",
    );
  });

  test("BaseCLI without pluginServiceEnabled or spawnServiceEnabled does not register SpawnServiceProvider", async () => {
    const config = getCLIConfig();
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();
    const baseCLI = new BaseCLI(
      config,
      dummyStdout.writableStream,
      dummyStderr.writableStream,
      false,
      false,
      new TtyTerminal(dummyStdout.writeStream),
      new TtyTerminal(dummyStderr.writeStream),
      new TtyStyler(3),
      mockKeyReader,
      {},
    );

    const command = getSubCommand("command", [], []);
    let spawnServiceExists: boolean | undefined;
    command.execute = (context): Promise<void> => {
      spawnServiceExists = context.doesServiceExist(SPAWN_SERVICE_ID);
      return Promise.resolve();
    };
    baseCLI.addCommand(command);

    const runResult = await baseCLI.run(["command"]);

    expect(runResult.runState).toEqual(RunState.SUCCESS);
    expect(spawnServiceExists).toBeFalse();
  });

  test("UpgradeServiceProvider sets its dependencies before a lower-priority provider (e.g. a banner) can query it", async () => {
    const config = getCLIConfig();
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();

    const order: string[] = [];
    const originalSetContext = DefaultUpgradeService.prototype.setContext;
    DefaultUpgradeService.prototype.setContext = function (
      this: DefaultUpgradeService,
      ...args: Parameters<typeof originalSetContext>
    ) {
      order.push("upgrade-dependencies-set");
      return originalSetContext.apply(this, args);
    };

    try {
      const baseCLI = new BaseCLI(
        config,
        dummyStdout.writableStream,
        dummyStderr.writableStream,
        false,
        false,
        new TtyTerminal(dummyStdout.writeStream),
        new TtyTerminal(dummyStderr.writeStream),
        new TtyStyler(3),
        mockKeyReader,
        {
          upgradeServiceEnabled: true,
          fetchServiceEnabled: true,
          upgradeLocationsConfig: { supportedPlatforms: [] },
        },
      );

      // A consumer-registered provider at the banner's priority, which opportunistically calls
      // UpgradeService.getUpgradeCheckResult() from its own initService().
      const bannerLikeProvider: ServiceProvider = {
        serviceId: "test-banner-like-service",
        servicePriority: 50,
        getServiceInfo: (_cliConfig: CLIConfig): Promise<ServiceInfo> =>
          Promise.resolve({ commands: [] }),
        initService: (_context: Context): Promise<void> => {
          order.push("banner-like-init");
          return Promise.resolve();
        },
      };
      baseCLI.addServiceProvider(bannerLikeProvider);

      const command = getSubCommand("command", [], []);
      baseCLI.addCommand(command);

      const runResult = await baseCLI.run(["command"]);

      expect(runResult.runState).toEqual(RunState.SUCCESS);
      expect(order).toEqual(["upgrade-dependencies-set", "banner-like-init"]);
    } finally {
      DefaultUpgradeService.prototype.setContext = originalSetContext;
    }
  });

  test("auto-upgrade runs after a priority 50 banner-like task and before the completion prompt", async () => {
    const config = getCLIConfig();
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();

    const order: string[] = [];
    const originalSetContext = DefaultUpgradeService.prototype.setContext;
    const originalRunAutoUpgrade =
      UpgradeServiceProvider.prototype.runAutoUpgrade;
    const originalCompletionInit =
      CompletionServiceProvider.prototype.initService;
    DefaultUpgradeService.prototype.setContext = function (
      this: DefaultUpgradeService,
      ...args: Parameters<typeof originalSetContext>
    ) {
      order.push("upgrade-dependencies-set");
      return originalSetContext.apply(this, args);
    };
    UpgradeServiceProvider.prototype.runAutoUpgrade = () => {
      order.push("auto-upgrade");
      return Promise.resolve();
    };
    CompletionServiceProvider.prototype.initService = () => {
      order.push("completion-prompt");
      return Promise.resolve();
    };

    try {
      const baseCLI = new BaseCLI(
        config,
        dummyStdout.writableStream,
        dummyStderr.writableStream,
        false,
        false,
        new TtyTerminal(dummyStdout.writeStream),
        new TtyTerminal(dummyStderr.writeStream),
        new TtyStyler(3),
        mockKeyReader,
        {
          upgradeServiceEnabled: true,
          fetchServiceEnabled: true,
          completionServiceEnabled: true,
          upgradeLocationsConfig: { supportedPlatforms: [] },
        },
      );

      baseCLI.addStartupTask({
        id: "test-banner-like-task",
        priority: 50,
        run: () => {
          order.push("banner-like-task");
          return Promise.resolve();
        },
      });

      const command = getSubCommand("command", [], []);
      baseCLI.addCommand(command);

      const runResult = await baseCLI.run(["command"]);

      expect(runResult.runState).toEqual(RunState.SUCCESS);
      expect(AUTO_UPGRADE_STARTUP_TASK_PRIORITY).toBeLessThan(50);
      expect(order).toEqual([
        "upgrade-dependencies-set",
        "banner-like-task",
        "auto-upgrade",
        "completion-prompt",
      ]);
    } finally {
      DefaultUpgradeService.prototype.setContext = originalSetContext;
      UpgradeServiceProvider.prototype.runAutoUpgrade = originalRunAutoUpgrade;
      CompletionServiceProvider.prototype.initService = originalCompletionInit;
    }
  });

  test("a startup task's exitRequest becomes the run result, without running the command or printing usage", async () => {
    const config = getCLIConfig();
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();
    const baseCLI = new BaseCLI(
      config,
      dummyStdout.writableStream,
      dummyStderr.writableStream,
      false,
      false,
      new TtyTerminal(dummyStdout.writeStream),
      new TtyTerminal(dummyStderr.writeStream),
      new TtyStyler(3),
      mockKeyReader,
    );
    baseCLI.addStartupTask({
      id: "test-exit-task",
      priority: 10,
      run: () =>
        Promise.resolve({ exitRequest: { runState: RunState.NO_COMMAND } }),
    });
    let commandRan = false;
    const command = getSubCommand("command", [], []);
    command.execute = () => {
      commandRan = true;
      return Promise.resolve();
    };
    baseCLI.addCommand(command);

    const runResult = await baseCLI.run(["command"]);

    expect(runResult).toEqual({ runState: RunState.NO_COMMAND });
    expect(commandRan).toBeFalse();
    expect(dummyStdout.getString()).toEqual("");
    expect(dummyStderr.getString()).toEqual("");
  });

  describe("restart after an automatic upgrade", () => {
    // Runs a CLI whose automatic upgrade is enabled and succeeds, with the DefaultUpgradeService
    // methods which would check, install and restart replaced by fakes.
    async function runWithSuccessfulAutoUpgrade(
      options: BaseCLIFeatureOptions,
    ) {
      const configFolder = await fs.mkdtemp(path.join(tmpdir(), "config-"));
      const configLocation = path.join(configFolder, "config.json");
      await fs.writeFile(
        configLocation,
        JSON.stringify({
          "key-values": {
            services: { [UPGRADE_SERVICE_ID]: { "upgrade-status": "enabled" } },
          },
        }),
      );

      const restarts: Array<{
        executable: string;
        args: ReadonlyArray<string>;
      }> = [];
      const prototype = DefaultUpgradeService.prototype;
      const originals = {
        getUpgradeCheckResult: prototype.getUpgradeCheckResult,
        upgrade: prototype.upgrade,
        resolveUpgradedExecutable: prototype.resolveUpgradedExecutable,
        restart: prototype.restart,
      };
      prototype.getUpgradeCheckResult = () =>
        Promise.resolve({
          status: "checked",
          currentVersion: "1.0.0",
          latestVersion: "1.0.1",
          updateAvailable: true,
          os: SupportedOs.LINUX,
          arch: SupportedArch.X64,
          installMethod: InstallMethod.GITHUB_RELEASE,
        });
      prototype.upgrade = () =>
        Promise.resolve({ ok: true, oldVersion: "1.0.0", newVersion: "1.0.1" });
      prototype.resolveUpgradedExecutable = () => "/usr/local/bin/upgraded";
      prototype.restart = (executable, args) => {
        restarts.push({ executable, args });
        return Promise.resolve(RunState.EXECUTION_ERROR);
      };

      try {
        const dummyStdout = new StreamString();
        const dummyStderr = new StreamString();
        const baseCLI = new BaseCLI(
          getCLIConfig(),
          dummyStdout.writableStream,
          dummyStderr.writableStream,
          false,
          false,
          new TtyTerminal(dummyStdout.writeStream),
          new TtyTerminal(dummyStderr.writeStream),
          new TtyStyler(3),
          mockKeyReader,
          {
            configFileSupportEnabled: true,
            keyValueServiceEnabled: true,
            upgradeServiceEnabled: true,
            upgradeLocationsConfig: { supportedPlatforms: [] },
            ...options,
          },
        );
        let commandRan = false;
        const command = getSubCommand("command", [], []);
        command.execute = () => {
          commandRan = true;
          return Promise.resolve();
        };
        baseCLI.addCommand(command);

        const args = ["--config", configLocation, "command"];
        const runResult = await baseCLI.run(args);
        const output = dummyStdout.getString() + dummyStderr.getString();
        return { runResult, restarts, commandRan, args, output };
      } finally {
        Object.assign(prototype, originals);
        await fs.rm(configFolder, { recursive: true, force: true });
      }
    }

    test("restarts with the CLI args and returns the restarted process's run state when enabled", async () => {
      const { runResult, restarts, commandRan, args } =
        await runWithSuccessfulAutoUpgrade({
          restartAfterAutoUpgrade: true,
        });

      expect(restarts).toEqual([
        { executable: "/usr/local/bin/upgraded", args },
      ]);
      expect(runResult).toEqual({ runState: RunState.EXECUTION_ERROR });
      expect(commandRan).toBeFalse();
    });

    test("passes the upgrade message lines option to the upgrade service provider", async () => {
      const calls: Array<string> = [];
      const { output } = await runWithSuccessfulAutoUpgrade({
        upgradeMessageLines: (oldVersion, newVersion) => {
          calls.push(`${oldVersion} ${newVersion}`);
          return ["extra upgrade line"];
        },
      });

      expect(calls).toEqual(["1.0.0 1.0.1"]);
      expect(output).toContain("extra upgrade line\n");
    });

    test("does not restart by default", async () => {
      const { runResult, restarts, commandRan } =
        await runWithSuccessfulAutoUpgrade({});

      expect(restarts).toEqual([]);
      expect(runResult.runState).toEqual(RunState.SUCCESS);
      expect(commandRan).toBeTrue();
    });
  });
  describe("background startup tasks at shutdown", () => {
    const TASK_ID = "test/slow-background-task";
    const fixture = path.resolve(
      import.meta.dir,
      "../fixtures/backgroundTaskCli.ts",
    );

    // Runs a CLI in its own process (shutdown flushes once per process) with a background task
    // which writes to its key-value scope after delay (or never finishes), and returns what
    // reached the config file.
    async function runWithSlowBackgroundTask(
      cliArgs: ReadonlyArray<string>,
      delay: number | "never",
      exitRequest: "exitRequest" | "none" = "none",
    ) {
      const configFolder = await fs.mkdtemp(path.join(tmpdir(), "config-"));
      const configLocation = path.join(configFolder, "config.json");
      await fs.writeFile(configLocation, JSON.stringify({}));
      try {
        const proc = Bun.spawn(
          [
            process.execPath,
            fixture,
            configLocation,
            TASK_ID,
            String(delay),
            exitRequest,
            ...cliArgs,
          ],
          { stdout: "pipe", stderr: "pipe" },
        );
        const output = await new Response(proc.stdout).text();
        await proc.exited;
        const { runState, elapsed } = JSON.parse(output) as {
          runState: RunState;
          elapsed: number;
        };
        const config = JSON.parse(await fs.readFile(configLocation, "utf8"));
        const written =
          config["key-values"]?.services?.[TASK_ID]?.written === true;
        return { runState, written, elapsed };
      } finally {
        await fs.rm(configFolder, { recursive: true, force: true });
      }
    }

    test("a task finishing inside the grace period is persisted after a normal command", async () => {
      const { runState, written } = await runWithSlowBackgroundTask(
        ["command"],
        300,
      );
      expect(runState).toEqual(RunState.SUCCESS);
      expect(written).toBeTrue();
    });

    test("a task finishing inside the grace period is persisted after --version", async () => {
      const { runState, written } = await runWithSlowBackgroundTask(
        ["--version"],
        300,
      );
      expect(runState).toEqual(RunState.SUCCESS);
      expect(written).toBeTrue();
    });

    test("a task finishing inside the grace period is persisted after --help", async () => {
      const { runState, written } = await runWithSlowBackgroundTask(
        ["--help"],
        300,
      );
      expect(runState).toEqual(RunState.SUCCESS);
      expect(written).toBeTrue();
    });

    test("a task finishing inside the grace period is persisted when no command is given", async () => {
      const { runState, written } = await runWithSlowBackgroundTask([], 300);
      expect(runState).toEqual(RunState.NO_COMMAND);
      expect(written).toBeTrue();
    });

    test("a task finishing inside the grace period is persisted after an unrecognised command", async () => {
      const { runState, written } = await runWithSlowBackgroundTask(
        ["bogus"],
        300,
      );
      expect(runState).toEqual(RunState.NO_COMMAND);
      expect(written).toBeTrue();
    });

    test("a task finishing inside the grace period is persisted after a command error", async () => {
      const { runState, written } = await runWithSlowBackgroundTask(
        ["fail"],
        300,
      );
      expect(runState).toEqual(RunState.EXECUTION_ERROR);
      expect(written).toBeTrue();
    });

    test("a task finishing inside the grace period is persisted after a startup task exitRequest", async () => {
      const { runState, written } = await runWithSlowBackgroundTask(
        ["command"],
        300,
        "exitRequest",
      );
      expect(runState).toEqual(RunState.NO_COMMAND);
      expect(written).toBeTrue();
    });

    test("a task exceeding the grace period is abandoned and shutdown still completes", async () => {
      const { runState, written, elapsed } = await runWithSlowBackgroundTask(
        ["command"],
        "never",
      );
      expect(runState).toEqual(RunState.SUCCESS);
      expect(written).toBeFalse();
      expect(elapsed).toBeGreaterThanOrEqual(
        BACKGROUND_TASK_GRACE_PERIOD_MS - 100,
      );
      expect(elapsed).toBeLessThan(BACKGROUND_TASK_GRACE_PERIOD_MS + 1500);
    });

    test("shutdown is not delayed when the background task has already finished", async () => {
      const { written, elapsed } = await runWithSlowBackgroundTask(
        ["command"],
        0,
      );
      expect(written).toBeTrue();
      expect(elapsed).toBeLessThan(BACKGROUND_TASK_GRACE_PERIOD_MS);
    });
  });
});

describe("BaseCLI helpCommandsFactory tests", () => {
  const calls: Array<string> = [];

  class RecordingHelpSubCommand extends MultiCommandCliHelpSubCommand {
    override async execute(
      context: Context,
      argumentValues: Values,
    ): Promise<void> {
      calls.push(
        `sub:${(argumentValues["command"] as string | undefined) ?? ""}`,
      );
      await super.execute(context, argumentValues);
    }
  }

  class RecordingHelpGlobalCommand extends MultiCommandCliHelpGlobalCommand {
    override async execute(
      context: Context,
      argumentValue?: string,
    ): Promise<void> {
      calls.push(`global:${argumentValue ?? ""}`);
      await super.execute(context, argumentValue);
    }
  }

  async function runWithFactory(
    args: Array<string>,
    options?: BaseCLIFeatureOptions,
  ): Promise<{ runState: RunState; stdout: string }> {
    calls.length = 0;
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();
    const baseCLI = new BaseCLI(
      getCLIConfig(),
      dummyStdout.writableStream,
      dummyStderr.writableStream,
      false,
      false,
      new TtyTerminal(dummyStdout.writeStream),
      new TtyTerminal(dummyStderr.writeStream),
      new TtyStyler(3),
      mockKeyReader,
      options,
    );
    baseCLI.addCommand(getSubCommand("command_a", []));
    baseCLI.addCommand(getSubCommandWithOptionAndPositional());
    const { runState } = await baseCLI.run(args);
    return { runState, stdout: dummyStdout.getString() };
  }

  const recordingOptions: BaseCLIFeatureOptions = {
    helpCommandsFactory: (commandRegistry, includeEnvVars) => ({
      subCommand: new RecordingHelpSubCommand(includeEnvVars, commandRegistry),
      globalCommand: new RecordingHelpGlobalCommand(
        includeEnvVars,
        commandRegistry,
      ),
    }),
  };

  test("supplied help global command is used for help", async () => {
    const { runState, stdout } = await runWithFactory(
      ["help"],
      recordingOptions,
    );
    expect(runState).toEqual(RunState.SUCCESS);
    expect(calls).toEqual(["global:"]);
    expectStringIncludes(stdout, "command_a");
  });

  test("supplied help global command is used for --help and -h", async () => {
    for (const arg of ["--help", "-h"]) {
      const { runState } = await runWithFactory([arg], recordingOptions);
      expect(runState).toEqual(RunState.SUCCESS);
      expect(calls).toEqual(["global:"]);
    }
  });

  test("supplied help sub-command is used for help after a parse error", async () => {
    const { runState } = await runWithFactory(["subCommand"], recordingOptions);
    expect(runState).toEqual(RunState.PARSE_ERROR);
    expect(calls).toEqual(["sub:subCommand"]);
  });

  test("factory receives the command registry and env vars setting", async () => {
    let received: boolean | undefined;
    const { runState } = await runWithFactory(["help"], {
      envVarsSupportEnabled: true,
      helpCommandsFactory: (commandRegistry, includeEnvVars) => {
        received = includeEnvVars;
        expect(
          commandRegistry.getSubCommands().map((command) => command.name),
        ).toContain("command_a");
        return recordingOptions.helpCommandsFactory!(
          commandRegistry,
          includeEnvVars,
        );
      },
    });
    expect(runState).toEqual(RunState.SUCCESS);
    expect(received).toBeTrue();
  });

  test("default help commands are used when the option is absent", async () => {
    const { runState, stdout } = await runWithFactory(["help"]);
    expect(runState).toEqual(RunState.SUCCESS);
    expect(calls).toEqual([]);
    expectStringIncludes(stdout, "command_a");
  });

  test("single-command CLI does not use the factory", async () => {
    let factoryCalled = false;
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();
    const baseCLI = new BaseCLI(
      getCLIConfig(),
      dummyStdout.writableStream,
      dummyStderr.writableStream,
      false,
      false,
      new TtyTerminal(dummyStdout.writeStream),
      new TtyTerminal(dummyStderr.writeStream),
      new TtyStyler(3),
      mockKeyReader,
      {
        helpCommandsFactory: (commandRegistry, includeEnvVars) => {
          factoryCalled = true;
          return recordingOptions.helpCommandsFactory!(
            commandRegistry,
            includeEnvVars,
          );
        },
      },
    );
    baseCLI.addCommand(getSubCommandWithOptionAndPositional());
    await baseCLI.run(["--help"]);
    expect(factoryCalled).toBeFalse();
  });
});

describe("BaseCLI repl and script commands", () => {
  async function runCli(
    args: Array<string>,
    options?: BaseCLIFeatureOptions,
  ): Promise<{ runState: RunState; stdout: string; stderr: string }> {
    const dummyStdout = new StreamString();
    const dummyStderr = new StreamString();
    const baseCLI = new BaseCLI(
      getCLIConfig(),
      dummyStdout.writableStream,
      dummyStderr.writableStream,
      false,
      false,
      new TtyTerminal(dummyStdout.writeStream),
      new TtyTerminal(dummyStderr.writeStream),
      new TtyStyler(3),
      mockKeyReader,
      { promptingEnabled: false, ...options },
    );
    baseCLI.addCommand(getSubCommand("command_a", []));
    baseCLI.addCommand(getSubCommandWithOptionAndPositional());
    const { runState } = await baseCLI.run(args);
    return {
      runState,
      stdout: dummyStdout.getString(),
      stderr: dummyStderr.getString(),
    };
  }

  test("script and repl are not available by default", async () => {
    const { runState } = await runCli(["script", "-"]);
    expect(runState).not.toEqual(RunState.SUCCESS);
    const { stdout } = await runCli(["help"]);
    expect(stdout).not.toContain("script");
    expect(stdout).not.toContain("repl");
  });

  test("enabled commands are listed in help", async () => {
    const { stdout } = await runCli(["help"], {
      replCommandEnabled: true,
      scriptCommandEnabled: true,
    });
    expectStringIncludes(stdout, "repl");
    expectStringIncludes(stdout, "script");
  });

  test("script runs a file and a failing script is an execution error", async () => {
    const dir = await fs.mkdtemp(path.join(tmpdir(), "basecli-script-"));
    try {
      const ok = path.join(dir, "ok.ts");
      await fs.writeFile(
        ok,
        "(globalThis as Record<string, unknown>).basecliScript = cli.cliConfig.name;\n",
      );
      const failing = path.join(dir, "failing.ts");
      await fs.writeFile(failing, 'throw new Error("script broke");\n');

      expect(
        (await runCli(["script", ok], { scriptCommandEnabled: true })).runState,
      ).toEqual(RunState.SUCCESS);
      expect((globalThis as Record<string, unknown>)["basecliScript"]).toEqual(
        getCLIConfig().name,
      );

      const { runState, stderr } = await runCli(["script", failing], {
        scriptCommandEnabled: true,
      });
      expect(runState).toEqual(RunState.EXECUTION_ERROR);
      expectStringIncludes(stderr, "script broke");
    } finally {
      delete (globalThis as Record<string, unknown>)["basecliScript"];
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  test("a custom script source reader is used", async () => {
    const { runState, stdout } = await runCli(["script", "mem://job"], {
      scriptCommandEnabled: true,
      scriptSourceReader: {
        reader: {
          read: async (location) =>
            Promise.resolve({
              source: `(globalThis as Record<string, unknown>).basecliReader = ${JSON.stringify(location)};\n`,
            }),
        },
        locationDescription: "Any supported location",
      },
    });
    expect(runState).toEqual(RunState.SUCCESS);
    expect((globalThis as Record<string, unknown>)["basecliReader"]).toEqual(
      "mem://job",
    );
    delete (globalThis as Record<string, unknown>)["basecliReader"];
    expect(stdout).toEqual("");
  });
});
