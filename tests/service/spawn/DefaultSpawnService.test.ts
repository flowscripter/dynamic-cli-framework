import process from "node:process";
import { afterEach, describe, expect, test } from "bun:test";
import DefaultSpawnService, {
  resolveForPlatform,
} from "../../../src/service/spawn/DefaultSpawnService.ts";
import type {
  PrinterService,
  ShutdownService,
} from "@flowscripter/dynamic-cli-framework-api";
import {
  PRINTER_SERVICE_ID,
  SHUTDOWN_SERVICE_ID,
} from "@flowscripter/dynamic-cli-framework-api";
import DefaultContext from "../../../src/runtime/DefaultContext.ts";
import { getCLIConfig } from "../../fixtures/CLIConfig.ts";

function getContext(
  printerService: PrinterService,
  shutdownService: ShutdownService,
): DefaultContext {
  const context = new DefaultContext(getCLIConfig());
  context.addServiceInstance(PRINTER_SERVICE_ID, printerService);
  context.addServiceInstance(SHUTDOWN_SERVICE_ID, shutdownService);
  return context;
}

interface FakePrinterServiceState {
  hideSpinnerCalls: number;
  hideAllProgressBarsCalls: number;
}

function getFakePrinterService(): {
  printerService: PrinterService;
  state: FakePrinterServiceState;
} {
  const state: FakePrinterServiceState = {
    hideSpinnerCalls: 0,
    hideAllProgressBarsCalls: 0,
  };
  const printerService = {
    hideSpinner: () => {
      state.hideSpinnerCalls++;
      return Promise.resolve();
    },
    hideAllProgressBars: () => {
      state.hideAllProgressBarsCalls++;
      return Promise.resolve();
    },
  } as unknown as PrinterService;
  return { printerService, state };
}

interface FakeShutdownServiceState {
  enterLongRunningModeCalls: number;
  leaveLongRunningModeCalls: number;
  listeners: Array<() => Promise<void>>;
}

function getFakeShutdownService(): {
  shutdownService: ShutdownService;
  state: FakeShutdownServiceState;
} {
  const state: FakeShutdownServiceState = {
    enterLongRunningModeCalls: 0,
    leaveLongRunningModeCalls: 0,
    listeners: [],
  };
  const shutdownService: ShutdownService = {
    registerTask: (task) => {
      state.listeners.push(task.run);
    },
    enterLongRunningMode: () => {
      state.enterLongRunningModeCalls++;
    },
    leaveLongRunningMode: () => {
      state.leaveLongRunningModeCalls++;
    },
    interrupt: () => {},
    isShutdownRequested: false,
  };
  return { shutdownService, state };
}

describe("DefaultSpawnService tests", () => {
  test("spawn() throws if called before setContext()", async () => {
    const service = new DefaultSpawnService();

    await expect(service.spawn(["echo", "hello"])).rejects.toThrow(
      "DefaultSpawnService.spawn() called before setContext()",
    );
  });

  test("spawn() resolves ok:true with exitCode 0 for a successful command", async () => {
    const service = new DefaultSpawnService();
    const { printerService } = getFakePrinterService();
    const { shutdownService } = getFakeShutdownService();
    service.setContext(getContext(printerService, shutdownService));

    const result = await service.spawn(["echo", "hello"]);

    expect(result).toEqual({ ok: true, exitCode: 0 });
  });

  test("spawn() resolves ok:false with exitCode for a non-zero exit", async () => {
    const service = new DefaultSpawnService();
    const { printerService } = getFakePrinterService();
    const { shutdownService } = getFakeShutdownService();
    service.setContext(getContext(printerService, shutdownService));

    const result = await service.spawn(["sh", "-c", "exit 3"]);

    expect(result).toEqual({ ok: false, exitCode: 3 });
  });

  test("spawn() resolves ok:false with error for a nonexistent binary", async () => {
    const service = new DefaultSpawnService();
    const { printerService } = getFakePrinterService();
    const { shutdownService } = getFakeShutdownService();
    service.setContext(getContext(printerService, shutdownService));

    const result = await service.spawn(["definitely-not-a-real-binary-xyz"]);

    expect(result.ok).toBeFalse();
    expect((result as { error?: Error }).error).toBeDefined();
  });

  test("spawn() with stdio wrapped invokes onOutput per line", async () => {
    const service = new DefaultSpawnService();
    const { printerService } = getFakePrinterService();
    const { shutdownService } = getFakeShutdownService();
    service.setContext(getContext(printerService, shutdownService));

    const lines: Array<{ line: string; stream: "stdout" | "stderr" }> = [];
    const result = await service.spawn(
      ["sh", "-c", "echo out1; echo err1 >&2"],
      {
        mode: "wrapped",
        onOutput: (line, stream) => lines.push({ line, stream }),
      },
    );

    expect(result).toEqual({ ok: true, exitCode: 0 });
    expect(lines).toContainEqual({ line: "out1", stream: "stdout" });
    expect(lines).toContainEqual({ line: "err1", stream: "stderr" });
  });

  test("spawn() passes env, merged over process.env, to the child and returns its exit code", async () => {
    const service = new DefaultSpawnService();
    const { printerService } = getFakePrinterService();
    const { shutdownService } = getFakeShutdownService();
    service.setContext(getContext(printerService, shutdownService));

    const lines: Array<string> = [];
    process.env.SPAWN_TEST_INHERITED = "inherited";
    let result;
    try {
      result = await service.spawn(
        [
          process.execPath,
          "-e",
          "console.log(process.env.SPAWN_TEST_VALUE, process.env.SPAWN_TEST_INHERITED); process.exit(7);",
        ],
        {
          mode: "wrapped",
          env: { SPAWN_TEST_VALUE: "from-options" },
          onOutput: (line) => lines.push(line.trim()),
        },
      );
    } finally {
      delete process.env.SPAWN_TEST_INHERITED;
    }

    expect(result).toEqual({ ok: false, exitCode: 7 });
    expect(lines).toEqual(["from-options inherited"]);
  });

  test("spawn() pauses spinner and progress bars in inherit mode", async () => {
    const service = new DefaultSpawnService();
    const { printerService, state } = getFakePrinterService();
    const { shutdownService } = getFakeShutdownService();
    service.setContext(getContext(printerService, shutdownService));

    await service.spawn(["echo", "hello"]);

    expect(state.hideSpinnerCalls).toBeGreaterThanOrEqual(1);
    expect(state.hideAllProgressBarsCalls).toBeGreaterThanOrEqual(1);
  });

  test("spawn() enters and leaves long-running mode by default", async () => {
    const service = new DefaultSpawnService();
    const { printerService } = getFakePrinterService();
    const { shutdownService, state } = getFakeShutdownService();
    service.setContext(getContext(printerService, shutdownService));

    await service.spawn(["echo", "hello"]);

    expect(state.enterLongRunningModeCalls).toEqual(1);
    expect(state.leaveLongRunningModeCalls).toEqual(1);
  });

  test("spawn() does not enter long-running mode when longRunning is false", async () => {
    const service = new DefaultSpawnService();
    const { printerService } = getFakePrinterService();
    const { shutdownService, state } = getFakeShutdownService();
    service.setContext(getContext(printerService, shutdownService));

    await service.spawn(["echo", "hello"], { longRunning: false });

    expect(state.enterLongRunningModeCalls).toEqual(0);
  });

  test("spawn() registers a shutdown listener", async () => {
    const service = new DefaultSpawnService();
    const { printerService } = getFakePrinterService();
    const { shutdownService, state } = getFakeShutdownService();
    service.setContext(getContext(printerService, shutdownService));

    await service.spawn(["echo", "hello"]);

    expect(state.listeners.length).toEqual(1);
  });

  test("spawn() resolves ok:true within timeoutMs if the process exits in time", async () => {
    const service = new DefaultSpawnService();
    const { printerService } = getFakePrinterService();
    const { shutdownService } = getFakeShutdownService();
    service.setContext(getContext(printerService, shutdownService));

    const result = await service.spawn(["echo", "hello"], { timeoutMs: 5000 });

    expect(result).toEqual({ ok: true, exitCode: 0 });
  });

  test("spawn() kills the process and resolves ok:false timedOut:true if it exceeds timeoutMs", async () => {
    const service = new DefaultSpawnService();
    const { printerService } = getFakePrinterService();
    const { shutdownService } = getFakeShutdownService();
    service.setContext(getContext(printerService, shutdownService));

    const result = await service.spawn(["sh", "-c", "sleep 30"], {
      mode: "wrapped",
      longRunning: false,
      timeoutMs: 100,
    });

    expect(result).toEqual({ ok: false, timedOut: true });
  });

  test("spawn() waits for all buffered output to be delivered via onOutput before resolving", async () => {
    const service = new DefaultSpawnService();
    const { printerService } = getFakePrinterService();
    const { shutdownService } = getFakeShutdownService();
    service.setContext(getContext(printerService, shutdownService));

    const lines: Array<{ line: string; stream: "stdout" | "stderr" }> = [];
    const lineCount = 200;
    const result = await service.spawn(
      ["sh", "-c", `for i in $(seq 1 ${lineCount}); do echo line$i; done`],
      {
        mode: "wrapped",
        onOutput: (line, stream) => lines.push({ line, stream }),
      },
    );

    expect(result).toEqual({ ok: true, exitCode: 0 });
    expect(lines.length).toEqual(lineCount);
    expect(lines[lineCount - 1]).toEqual({
      line: `line${lineCount}`,
      stream: "stdout",
    });
  });

  test("spawn() with mode ignore discards output and does not touch the printer", async () => {
    const service = new DefaultSpawnService();
    const { printerService, state } = getFakePrinterService();
    const { shutdownService } = getFakeShutdownService();
    service.setContext(getContext(printerService, shutdownService));

    const result = await service.spawn(
      ["sh", "-c", "echo out1; echo err1 >&2"],
      {
        mode: "ignore",
      },
    );

    expect(result).toEqual({ ok: true, exitCode: 0 });
    expect(state.hideSpinnerCalls).toEqual(0);
    expect(state.hideAllProgressBarsCalls).toEqual(0);
  });
});

describe("resolveForPlatform tests", () => {
  const originalPlatform = process.platform;
  const originalWhich = Bun.which;

  afterEach(() => {
    Object.defineProperty(process, "platform", { value: originalPlatform });
    Bun.which = originalWhich;
  });

  test("leaves command untouched on non-win32 platforms", () => {
    Object.defineProperty(process, "platform", { value: "linux" });

    expect(resolveForPlatform(["npm", "install", "foo"])).toEqual([
      "npm",
      "install",
      "foo",
    ]);
  });

  test("wraps a resolved .cmd shim through cmd.exe on win32", () => {
    Object.defineProperty(process, "platform", { value: "win32" });
    Bun.which = (bin: string) =>
      bin === "npm" ? "C:\\Program Files\\nodejs\\npm.CMD" : null;

    expect(resolveForPlatform(["npm", "install", "foo"])).toEqual([
      "cmd.exe",
      "/d",
      "/s",
      "/c",
      "C:\\Program Files\\nodejs\\npm.CMD",
      "install",
      "foo",
    ]);
  });

  test("does not wrap a resolved non-shim executable on win32", () => {
    Object.defineProperty(process, "platform", { value: "win32" });
    Bun.which = (bin: string) =>
      bin === "bun" ? "C:\\Users\\me\\.bun\\bin\\bun.exe" : null;

    expect(resolveForPlatform(["bun", "add", "foo"])).toEqual([
      "C:\\Users\\me\\.bun\\bin\\bun.exe",
      "add",
      "foo",
    ]);
  });

  test("falls back to the bare binary name on win32 if Bun.which cannot resolve it", () => {
    Object.defineProperty(process, "platform", { value: "win32" });
    Bun.which = () => null;

    expect(resolveForPlatform(["npm", "install", "foo"])).toEqual([
      "npm",
      "install",
      "foo",
    ]);
  });
});
