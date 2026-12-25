import process from "node:process";
import type {
  Context,
  PrinterService,
  ShutdownService,
  SpawnOptions,
  SpawnResult,
  SpawnService,
} from "@flowscripter/dynamic-cli-framework-api";
import {
  PRINTER_SERVICE_ID,
  SHUTDOWN_SERVICE_ID,
} from "@flowscripter/dynamic-cli-framework-api";
import getLogger from "../../util/logger.ts";
import { CLEANUP_SHUTDOWN_TASK_PRIORITY } from "../../runtime/lifecycle/priorities.ts";

const logger = getLogger("DefaultSpawnService");

const SHUTDOWN_GRACE_PERIOD_MS = 5000;

/**
 * On Windows, batch-file shims (e.g. `npm.cmd`, `bun.cmd`) cannot be launched directly via
 * `CreateProcess` - they must be run through `cmd.exe /c`. Resolve the command through the shell
 * in that case; leave it untouched on other platforms.
 */
export function resolveForPlatform(command: ReadonlyArray<string>): string[] {
  if (process.platform !== "win32") {
    return [...command];
  }
  const [bin, ...args] = command;
  if (bin === undefined) {
    return [...command];
  }
  const resolved = Bun.which(bin) ?? bin;
  if (!/\.(cmd|bat)$/i.test(resolved)) {
    return [resolved, ...args];
  }
  return ["cmd.exe", "/d", "/s", "/c", resolved, ...args];
}

export default class DefaultSpawnService implements SpawnService {
  #context: Context | undefined;

  public setContext(context: Context): void {
    this.#context = context;
  }

  async #terminate(
    proc: ReturnType<typeof Bun.spawn>,
    command: ReadonlyArray<string>,
  ): Promise<void> {
    logger.debug(
      () => `Sending SIGTERM to spawned command '${command.join(" ")}'`,
    );
    proc.kill("SIGTERM");
    const exitedInTime = await Promise.race([
      proc.exited.then(() => true),
      new Promise<boolean>((resolve) =>
        setTimeout(() => resolve(false), SHUTDOWN_GRACE_PERIOD_MS),
      ),
    ]);
    if (!exitedInTime) {
      logger.debug(
        () => `Sending SIGKILL to spawned command '${command.join(" ")}'`,
      );
      proc.kill("SIGKILL");
    }
  }

  async #pipeLines(
    stream: ReadableStream<Uint8Array> | number | undefined,
    streamName: "stdout" | "stderr",
    onOutput: (line: string, stream: "stdout" | "stderr") => void,
  ): Promise<void> {
    if (typeof stream !== "object" || stream === null) {
      return;
    }
    const decoder = new TextDecoder();
    const reader = stream.getReader();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      let newlineIndex = buffer.indexOf("\n");
      while (newlineIndex !== -1) {
        onOutput(buffer.slice(0, newlineIndex), streamName);
        buffer = buffer.slice(newlineIndex + 1);
        newlineIndex = buffer.indexOf("\n");
      }
    }
    if (buffer.length > 0) {
      onOutput(buffer, streamName);
    }
  }

  public async spawn(
    command: ReadonlyArray<string>,
    options: SpawnOptions = {},
  ): Promise<SpawnResult> {
    if (this.#context === undefined) {
      throw new Error("DefaultSpawnService.spawn() called before setContext()");
    }
    const printerService = this.#context.getServiceById(
      PRINTER_SERVICE_ID,
    ) as PrinterService;
    const shutdownService = this.#context.getServiceById(
      SHUTDOWN_SERVICE_ID,
    ) as ShutdownService;
    const mode = options.mode ?? "inherit";
    const longRunning = options.longRunning ?? true;

    if (mode === "inherit") {
      await printerService.hideSpinner();
      await printerService.hideAllProgressBars();
    }

    let proc;
    try {
      proc = Bun.spawn(resolveForPlatform(command), {
        cwd: options.cwd,
        env:
          options.env === undefined
            ? undefined
            : { ...process.env, ...options.env },
        stdin: mode === "inherit" ? "inherit" : "ignore",
        stdout:
          mode === "wrapped"
            ? "pipe"
            : mode === "ignore"
              ? "ignore"
              : "inherit",
        stderr:
          mode === "wrapped"
            ? "pipe"
            : mode === "ignore"
              ? "ignore"
              : "inherit",
      });
    } catch (error) {
      logger.debug(
        () => `Failed to launch command '${command.join(" ")}': ${error}`,
      );
      return { ok: false, error: error as Error };
    }

    let settled = false;

    if (longRunning) {
      shutdownService.enterLongRunningMode();
    }

    shutdownService.registerTask({
      id: `spawn:${command.join(" ")}`,
      priority: CLEANUP_SHUTDOWN_TASK_PRIORITY,
      run: async () => {
        if (settled) {
          return;
        }
        await this.#terminate(proc, command);
      },
    });

    // These are intentionally not awaited here - they only complete once the child's stdout/
    // stderr streams reach EOF, which can happen slightly after proc.exited resolves. They are
    // awaited below, before returning, so that every onOutput callback (and thus every write it
    // triggers) is guaranteed to have completed before the caller acts on the result.
    let pipeStdout: Promise<void> = Promise.resolve();
    let pipeStderr: Promise<void> = Promise.resolve();
    if (mode === "wrapped" && options.onOutput) {
      const onOutput = options.onOutput;
      pipeStdout = this.#pipeLines(proc.stdout, "stdout", onOutput);
      pipeStderr = this.#pipeLines(proc.stderr, "stderr", onOutput);
    }

    try {
      if (options.timeoutMs === undefined) {
        const exitCode = await proc.exited;
        await Promise.all([pipeStdout, pipeStderr]);
        settled = true;
        return exitCode === 0
          ? { ok: true, exitCode }
          : { ok: false, exitCode };
      }

      let timeoutHandle: ReturnType<typeof setTimeout>;
      const timedOut = await Promise.race([
        proc.exited.then(() => false),
        new Promise<boolean>((resolve) => {
          timeoutHandle = setTimeout(() => resolve(true), options.timeoutMs);
        }),
      ]);
      clearTimeout(timeoutHandle!);

      if (timedOut) {
        logger.debug(
          () =>
            `Command '${command.join(" ")}' timed out after ${options.timeoutMs}ms`,
        );
        await this.#terminate(proc, command);
        await Promise.all([pipeStdout, pipeStderr]);
        settled = true;
        return { ok: false, timedOut: true };
      }

      const exitCode = await proc.exited;
      await Promise.all([pipeStdout, pipeStderr]);
      settled = true;
      return exitCode === 0 ? { ok: true, exitCode } : { ok: false, exitCode };
    } finally {
      if (longRunning) {
        shutdownService.leaveLongRunningMode();
      }
    }
  }
}
