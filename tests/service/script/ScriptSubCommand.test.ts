import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
} from "bun:test";
import os from "node:os";
import path from "node:path";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import DefaultContext from "../../../src/runtime/DefaultContext.ts";
import ScriptSubCommand from "../../../src/service/script/ScriptSubCommand.ts";
import {
  DefaultScriptSourceReader,
  type ScriptSourceReader,
} from "../../../src/service/script/ScriptSourceReader.ts";
import { getCLIConfig } from "../../fixtures/CLIConfig.ts";

type Results = { results?: Record<string, unknown> };

let dir: string;

beforeAll(async () => {
  dir = await realpath(
    await mkdtemp(path.join(os.tmpdir(), "script-command-")),
  );
  await mkdir(path.join(dir, "lib"));
  await writeFile(
    path.join(dir, "lib", "helper.ts"),
    "export const helper = (): number => 42;\n",
  );
  await writeFile(
    path.join(dir, "main.ts"),
    `import { helper } from "./lib/helper.ts";
const value: number = await Promise.resolve(helper());
(globalThis as Record<string, unknown>).results = { value, cliName: cli.cliConfig.name };
`,
  );
  await writeFile(path.join(dir, "broken.ts"), "const = ;\n");
  await writeFile(
    path.join(dir, "throws.ts"),
    'throw new Error("script failed");\n',
  );
  await writeFile(path.join(dir, "exit-code.ts"), "process.exitCode = 5;\n");
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

afterEach(() => {
  delete (globalThis as Results).results;
  process.exitCode = 0;
});

function context(): DefaultContext {
  return new DefaultContext(getCLIConfig("scriptcli"));
}

describe("ScriptSubCommand", () => {
  test("runs a file with relative imports, top-level await and the cli global", async () => {
    await new ScriptSubCommand().execute(context(), {
      location: path.join(dir, "main.ts"),
    });
    expect((globalThis as Results).results).toEqual({
      value: 42,
      cliName: "scriptcli",
    });
    expect((globalThis as Record<string, unknown>)["cli"]).toBeUndefined();
  });

  test("runs source from a reader without a file path", async () => {
    const reader = new DefaultScriptSourceReader(async () =>
      Promise.resolve(
        "(globalThis as Record<string, unknown>).results = { from: 'stdin' };\n",
      ),
    );
    await new ScriptSubCommand(reader).execute(context(), { location: "-" });
    expect((globalThis as Results).results).toEqual({ from: "stdin" });
  });

  test("uses a custom reader and location description", async () => {
    const seen: string[] = [];
    const reader: ScriptSourceReader = {
      read: async (location) => {
        seen.push(location);
        return {
          source:
            "(globalThis as Record<string, unknown>).results = { custom: true };\n",
        };
      },
    };
    const command = new ScriptSubCommand(reader, "Any IO location");
    expect(command.positionals[0]!.description).toBe("Any IO location");
    await command.execute(context(), { location: "s3://bucket/script.ts" });
    expect(seen).toEqual(["s3://bucket/script.ts"]);
    expect((globalThis as Results).results).toEqual({ custom: true });
  });

  test("fails for a missing file", async () => {
    await expect(
      new ScriptSubCommand().execute(context(), {
        location: path.join(dir, "missing.ts"),
      }),
    ).rejects.toThrow("Script not found");
  });

  test("fails for a syntax error", async () => {
    await expect(
      new ScriptSubCommand().execute(context(), {
        location: path.join(dir, "broken.ts"),
      }),
    ).rejects.toThrow();
  });

  test("fails for an uncaught exception", async () => {
    await expect(
      new ScriptSubCommand().execute(context(), {
        location: path.join(dir, "throws.ts"),
      }),
    ).rejects.toThrow("script failed");
  });

  test("leaves the exit code set by the script", async () => {
    await new ScriptSubCommand().execute(context(), {
      location: path.join(dir, "exit-code.ts"),
    });
    expect(process.exitCode).toBe(5);
  });
});
