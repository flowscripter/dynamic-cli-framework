import os from "node:os";
import path from "node:path";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import type {
  Context,
  SubCommand,
  Values,
} from "@flowscripter/dynamic-cli-framework-api";
import { ValueTypeName } from "@flowscripter/dynamic-cli-framework-api";
import {
  DefaultScriptSourceReader,
  type ScriptSourceReader,
} from "./ScriptSourceReader.ts";
import { exposeContext } from "./scriptGlobals.ts";

/**
 * Runs a TypeScript or JavaScript file as one ES module. The CLI's context is the global `cli`,
 * package names resolve from the plugin install location (see `registerInstallDirResolver`), and a
 * file's relative imports resolve from its folder.
 *
 * The run succeeds (exit code 0) when the module finishes evaluating, including any top-level
 * `await`. A script reports its own result by setting `process.exitCode`, which `DefaultRuntimeCLI`
 * uses as the exit code of a successful run. A read error, syntax error or uncaught exception fails
 * the command (exit code 3).
 */
export default class ScriptSubCommand implements SubCommand {
  readonly name = "script";
  readonly description =
    "Run a TypeScript or JavaScript file with access to the CLI and installed plugins";
  readonly enableConfiguration = false;
  readonly options = [];
  readonly positionals;
  readonly #reader: ScriptSourceReader;

  /**
   * @param reader reads the script named by the location argument; defaults to
   *   {@link DefaultScriptSourceReader} (a file path, or `-` for stdin).
   * @param locationDescription help text of the location argument, for a reader which accepts
   *   other locations.
   */
  constructor(
    reader: ScriptSourceReader = new DefaultScriptSourceReader(),
    locationDescription = "Path of the script file, or - to read it from stdin",
  ) {
    this.#reader = reader;
    this.positionals = [
      {
        name: "location",
        description: locationDescription,
        type: ValueTypeName.STRING,
      },
    ];
  }

  async execute(context: Context, argumentValues: Values): Promise<void> {
    const location = argumentValues["location"] as string;
    const { source, filePath } = await this.#reader.read(location);
    const restore = exposeContext(context);
    let tempDir: string | undefined;
    try {
      let entry = filePath;
      if (entry === undefined) {
        tempDir = await mkdtemp(path.join(os.tmpdir(), "cli-script-"));
        entry = path.join(tempDir, "script.ts");
        await writeFile(entry, source);
      }
      await import(entry);
    } finally {
      restore();
      if (tempDir !== undefined) {
        await rm(tempDir, { recursive: true, force: true });
      }
    }
  }
}
