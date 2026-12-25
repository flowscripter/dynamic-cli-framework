import process from "node:process";
import type {
  ServiceInfo,
  ServiceProvider,
} from "@flowscripter/dynamic-cli-framework-api";
import DefaultShutdownService from "./DefaultShutdownService.ts";
import type { ShutdownService } from "@flowscripter/dynamic-cli-framework-api";
import {
  RunState,
  SHUTDOWN_SERVICE_ID,
} from "@flowscripter/dynamic-cli-framework-api";
import type { Context } from "@flowscripter/dynamic-cli-framework-api";
import getLogger from "../../util/logger.ts";
import type { CLIConfig } from "@flowscripter/dynamic-cli-framework-api";
import { shutdownState } from "./ShutdownState.ts";

const logger = getLogger("ShutdownServiceProvider");

export default class ShutdownServiceProvider implements ServiceProvider {
  readonly serviceId: string = SHUTDOWN_SERVICE_ID;
  readonly #shutdownService: ShutdownService;
  static #shutdownInProgress = false;

  public constructor(readonly servicePriority: number) {
    this.#shutdownService = new DefaultShutdownService(
      ShutdownServiceProvider.onInterrupt,
    );
    process.on("beforeExit", ShutdownServiceProvider.shutdown);
    process.on("SIGINT", ShutdownServiceProvider.onInterrupt);
    process.on("SIGTERM", ShutdownServiceProvider.onTerminate);
  }

  public getServiceInfo(_cliConfig: CLIConfig): Promise<ServiceInfo> {
    return Promise.resolve({
      service: this.#shutdownService,
      commands: [],
    });
  }

  initService(_context: Context): Promise<void> {
    return Promise.resolve(undefined);
  }

  static onInterrupt(): void {
    shutdownState.interruptCount++;
    if (!shutdownState.longRunningMode || shutdownState.interruptCount >= 3) {
      ShutdownServiceProvider.shutdown().then(() => {
        process.exit(RunState.INTERRUPTED);
      });
    } else {
      shutdownState.shutdownRequested = true;
    }
  }

  static onTerminate(): void {
    ShutdownServiceProvider.shutdown().then(() => {
      process.exit(RunState.TERMINATED);
    });
  }

  static async shutdown() {
    if (ShutdownServiceProvider.#shutdownInProgress) return;
    ShutdownServiceProvider.#shutdownInProgress = true;
    try {
      process.removeListener("beforeExit", ShutdownServiceProvider.shutdown);
      process.removeListener("SIGINT", ShutdownServiceProvider.onInterrupt);
      process.removeListener("SIGTERM", ShutdownServiceProvider.onTerminate);
      for (const task of DefaultShutdownService.taskList.sorted()) {
        await task.run();
      }
    } catch (error) {
      logger.error("shutdown error: %s", (error as Error).message);
    }
  }
}
