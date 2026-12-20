import path from "node:path";
import os from "node:os";
import { mkdtemp, mkdir, realpath, rm, writeFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

// Spike for flowscripter/dynamic-cli-framework#244: compiles tests/fixtures/bare_import/host.ts
// into a standalone binary and runs it against a temporary plugin install directory.

type CaseResult = { name: string; ok: boolean; detail: string };

const hostSource = path.join(import.meta.dir, "..", "fixtures", "bare_import", "host.ts");

async function writePackage(dir: string, name: string, files: Record<string, string>) {
  await mkdir(dir, { recursive: true });
  await writeFile(
    path.join(dir, "package.json"),
    JSON.stringify({ name, version: "1.0.0", type: "module", main: "index.js" }),
  );
  for (const [file, content] of Object.entries(files)) {
    await writeFile(path.join(dir, file), content);
  }
}

const pluginSource = `import { label } from "@spike/own-dep";
import { SharedThing, origin, nextCount } from "@spike/shared";
export default {
  name: "fake-plugin",
  ownDep: label,
  sharedOrigin: origin,
  makeThing: (name) => new SharedThing(name),
  count: () => nextCount(),
};
`;

const decoySharedSource = `export class SharedThing {}
export const origin = "install-dir";
export function nextCount() { return -1; }
`;

const lateSource = `import { label } from "@spike/late-dep";
import { origin } from "@spike/shared";
export default { name: "late-plugin", lateDep: label, sharedOrigin: origin };
`;

const scriptSource = `import { helper } from "./lib/helper.ts";
import plugin from "@spike/fake-plugin";
const value: number = helper();
export default { helper: value, plugin: plugin.name as string };
`;

const helperSource = `export function helper(): number {
  return 42;
}
`;

let workDir: string;
let plain: Map<string, CaseResult>;
let withNodePath: Map<string, CaseResult>;

function runHost(args: string[], env: Record<string, string>): Map<string, CaseResult> {
  const run = Bun.spawnSync(args, {
    cwd: workDir,
    env: { ...process.env, ...env },
    stdout: "pipe",
    stderr: "pipe",
  });
  const results = new Map<string, CaseResult>();
  for (const line of run.stdout.toString().split("\n")) {
    if (line.startsWith("{")) {
      const result = JSON.parse(line) as CaseResult;
      results.set(result.name, result);
    }
  }
  const label = Object.keys(env).length === 0 ? "plain" : Object.keys(env).join(",");
  console.log(
    `bare import spike ${label} (${process.platform}-${process.arch}, Bun ${Bun.version}):`,
  );
  for (const result of results.values()) {
    console.log(`  ${result.ok ? "PASS" : "FAIL"} ${result.name}: ${result.detail}`);
  }
  if (run.exitCode !== 0) {
    console.log(run.stderr.toString());
  }
  return results;
}

async function createRunDir(name: string): Promise<string[]> {
  const runDir = path.join(workDir, name);
  const installDir = path.join(runDir, "install");
  const modules = path.join(installDir, "node_modules", "@spike");
  await writePackage(path.join(modules, "fake-plugin"), "@spike/fake-plugin", {
    "index.js": pluginSource,
  });
  await writePackage(path.join(modules, "own-dep"), "@spike/own-dep", {
    "index.js": 'export const label = "own-dep";\n',
  });
  await writePackage(path.join(modules, "shared"), "@spike/shared", {
    "index.js": decoySharedSource,
  });
  const stagingDir = path.join(runDir, "staging");
  await writePackage(path.join(stagingDir, "late-plugin"), "@spike/late-plugin", {
    "index.js": lateSource,
  });
  await writePackage(path.join(stagingDir, "late-dep"), "@spike/late-dep", {
    "index.js": 'export const label = "late-dep";\n',
  });
  const scriptDir = path.join(runDir, "scripts");
  await mkdir(path.join(scriptDir, "lib"), { recursive: true });
  await writeFile(path.join(scriptDir, "main.ts"), scriptSource);
  await writeFile(path.join(scriptDir, "lib", "helper.ts"), helperSource);

  return [installDir, stagingDir, path.join(scriptDir, "main.ts")];
}

beforeAll(async () => {
  workDir = await realpath(await mkdtemp(path.join(os.tmpdir(), "bare-import-spike-")));
  const binary = path.join(workDir, process.platform === "win32" ? "host.exe" : "host");
  const build = Bun.spawnSync(
    [process.execPath, "build", "--compile", hostSource, "--outfile", binary],
    {
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  if (build.exitCode !== 0) {
    throw new Error(`compile failed: ${build.stderr.toString()}`);
  }

  const plainArgs = await createRunDir("plain");
  plain = runHost([binary, ...plainArgs], {});
  const nodePathArgs = await createRunDir("node-path");
  withNodePath = runHost([binary, ...nodePathArgs], {
    NODE_PATH: path.join(nodePathArgs[0]!, "node_modules"),
  });
}, 120_000);

afterAll(async () => {
  await rm(workDir, { recursive: true, force: true });
});

describe("bare imports in a compiled binary", () => {
  test.each([
    "absolute-path",
    "name-own-resolution",
    "shared-identity",
    "install-after-start-manual",
    "ts-script-relative",
    "repl-holding-eval",
  ])("%s works", (name) => {
    expect(plain.get(name)).toMatchObject({ ok: true });
  });

  test.each(["name-without-hook", "name-onresolve-hook"])("%s fails without NODE_PATH", (name) => {
    expect(plain.get(name)).toMatchObject({ ok: false });
  });

  test("bare import by name works when NODE_PATH is set at process start", () => {
    expect(withNodePath.get("name-without-hook")).toMatchObject({ ok: true });
  });

  test("Bun.resolveSync keeps a failed lookup after the package is installed", () => {
    expect(plain.get("install-after-start-resolvesync")).toMatchObject({ ok: false });
  });

  test("default REPL eval runs the next line before an awaited line finishes", () => {
    expect(plain.get("repl-default-eval")?.detail).toStartWith("NaN");
  });
});
