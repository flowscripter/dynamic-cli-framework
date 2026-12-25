import path from "node:path";
import { cp } from "node:fs/promises";
import { PassThrough } from "node:stream";
import { registerSharedModules } from "@flowscripter/dynamic-plugin-framework";
import DefaultContext from "../../../src/runtime/DefaultContext.ts";
import ReplSubCommand from "../../../src/service/script/ReplSubCommand.ts";
import ScriptSubCommand from "../../../src/service/script/ScriptSubCommand.ts";
import { DefaultScriptSourceReader } from "../../../src/service/script/ScriptSourceReader.ts";
import { registerInstallDirResolver } from "../../../src/service/script/installDirResolver.ts";
import * as shared from "./shared.ts";

// Compiled with `bun build --compile` by tests/service/script/CompiledBinary.test.ts. Prints one JSON
// line per case.

const [nodeModules, stagingDir, scriptPath] = process.argv.slice(2) as [
  string,
  string,
  string,
];

function report(name: string, ok: boolean, detail: string): void {
  console.log(JSON.stringify({ name, ok, detail }));
}

async function runCase(name: string, fn: () => Promise<string>): Promise<void> {
  try {
    report(name, true, await fn());
  } catch (err) {
    report(name, false, String((err as Error).message ?? err).split("\n")[0]!);
  }
}

registerSharedModules({
  "@test/shared": { version: "1.0.0", exports: shared },
});
registerInstallDirResolver(nodeModules);

const context = new DefaultContext({ name: "host", version: "1.0.0" });
const results = globalThis as { results?: Record<string, unknown> };

function expectResults(expected: Record<string, unknown>): string {
  const actual = JSON.stringify(results.results);
  if (actual !== JSON.stringify(expected)) {
    throw new Error(`unexpected results: ${actual}`);
  }
  return actual;
}

await runCase("script-file", async () => {
  await new ScriptSubCommand().execute(context, { location: scriptPath });
  return expectResults({
    helper: 42,
    plugin: "fake-plugin",
    ownDep: "own-dep",
    sharedOrigin: "host",
    sharedInstance: true,
    cliName: "host",
  });
});

await runCase("script-stdin", async () => {
  const reader = new DefaultScriptSourceReader(async () =>
    Promise.resolve(
      'import plugin from "@test/fake-plugin";\nglobalThis.results = { plugin: plugin.name };\n',
    ),
  );
  await new ScriptSubCommand(reader).execute(context, { location: "-" });
  return expectResults({ plugin: "fake-plugin" });
});

await runCase("repl", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  let out = "";
  output.on("data", (chunk: Buffer) => {
    out += chunk.toString();
  });
  const done = new ReplSubCommand(() => ({ input, output })).execute(context);
  input.write(
    [
      "const a = await new Promise((r) => setTimeout(() => r(21), 50))",
      "a * 2",
      'const p = await import("@test/fake-plugin")',
      "p.default.name + ':' + p.default.ownDep + ':' + p.default.sharedOrigin",
      "cli.cliConfig.name",
    ].join("\n") + "\n",
  );
  input.end();
  await done;
  const lines = out
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  for (const expected of ["42", "'fake-plugin:own-dep:host'", "'host'"]) {
    if (!lines.includes(expected)) {
      throw new Error(`missing ${expected} in ${JSON.stringify(lines)}`);
    }
  }
  return lines.join(" | ");
});

await runCase("install-after-start", async () => {
  for (const name of ["late-plugin", "late-dep"]) {
    await cp(
      path.join(stagingDir, name),
      path.join(nodeModules, "@test", name),
      {
        recursive: true,
      },
    );
  }
  const specifier = "@test/late-plugin";
  const mod = (await import(specifier)) as { default: { lateDep: string } };
  if (mod.default.lateDep !== "late-dep") {
    throw new Error(`late dependency resolved to ${mod.default.lateDep}`);
  }
  return "late plugin and its dependency imported";
});

process.exit(0);
