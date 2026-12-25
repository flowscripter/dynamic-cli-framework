import { describe, expect, test } from "bun:test";
import { PassThrough } from "node:stream";
import DefaultContext from "../../../src/runtime/DefaultContext.ts";
import ReplSubCommand from "../../../src/service/script/ReplSubCommand.ts";
import { getCLIConfig } from "../../fixtures/CLIConfig.ts";

async function runRepl(lines: string[]): Promise<string> {
  const input = new PassThrough();
  const output = new PassThrough();
  let out = "";
  output.on("data", (chunk: Buffer) => {
    out += chunk.toString();
  });
  const command = new ReplSubCommand(() => ({ input, output }));
  const done = command.execute(new DefaultContext(getCLIConfig("replcli")));
  input.write(lines.join("\n") + "\n");
  input.end();
  await done;
  return out;
}

function outputLines(out: string): string[] {
  return out
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

describe("ReplSubCommand", () => {
  test("waits for an awaited line before evaluating the next one", async () => {
    const out = await runRepl([
      "const a = await new Promise((r) => setTimeout(() => r(21), 50))",
      "a * 2",
    ]);
    expect(outputLines(out)).toContain("42");
  });

  test("evaluates multi-line input", async () => {
    const out = await runRepl([
      "function twice(n) {",
      "  return n * 2",
      "}",
      "twice(4)",
    ]);
    // the REPL prints a continuation prompt for each buffered line
    expect(outputLines(out).at(-1)).toMatch(/(^|\s)8$/);
  });

  test("exposes the CLI context as the global cli", async () => {
    const out = await runRepl(["cli.cliConfig.name"]);
    expect(out).toContain("replcli");
  });

  test("prints an error and continues", async () => {
    const out = await runRepl([
      'throw new Error("boom")',
      "await Promise.reject(new Error('rejected'))",
      "1 + 1",
    ]);
    expect(out).toContain("boom");
    expect(out).toContain("rejected");
    expect(outputLines(out)).toContain("2");
  });

  test("ends on .exit without evaluating later lines", async () => {
    const out = await runRepl(["1 + 2", ".exit", "40 + 2"]);
    expect(outputLines(out)).toContain("3");
    expect(outputLines(out)).not.toContain("42");
  });

  test("removes the cli global when the session ends", async () => {
    await runRepl(["1"]);
    expect((globalThis as Record<string, unknown>)["cli"]).toBeUndefined();
  });
});
