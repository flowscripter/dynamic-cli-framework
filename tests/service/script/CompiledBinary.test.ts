import path from "node:path";
import os from "node:os";
import { mkdtemp, mkdir, realpath, rm, writeFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { isResolverSupported } from "../../../src/service/script/installDirResolver.ts";

// Compiles tests/fixtures/script/host.ts into a standalone executable and runs the script and repl
// commands in it against a temporary plugin install directory. Runtime onResolve hooks are called
// in a compiled executable from Bun 1.5.0, so on an older Bun the cases are skipped.

type CaseResult = { name: string; ok: boolean; detail: string };

const hostSource = path.join(
  import.meta.dir,
  "..",
  "..",
  "fixtures",
  "script",
  "host.ts",
);
const supported = isResolverSupported();

async function writePackage(
  dir: string,
  name: string,
  files: Record<string, string>,
) {
  await mkdir(dir, { recursive: true });
  await writeFile(
    path.join(dir, "package.json"),
    JSON.stringify({
      name,
      version: "1.0.0",
      type: "module",
      main: "index.js",
    }),
  );
  for (const [file, content] of Object.entries(files)) {
    await writeFile(path.join(dir, file), content);
  }
}

const pluginSource = `import { label } from "@test/own-dep";
import { SharedThing, origin } from "@test/shared";
export default {
  name: "fake-plugin",
  ownDep: label,
  sharedOrigin: origin,
  makeThing: (name) => new SharedThing(name),
};
`;

// a copy of the shared package in the install directory, which must not be used
const decoySharedSource = `export class SharedThing {}
export const origin = "install-dir";
`;

const scriptSource = `import { helper } from "./lib/helper.ts";
import plugin from "@test/fake-plugin";
import { SharedThing } from "@test/shared";
(globalThis as Record<string, unknown>).results = {
  helper: helper(),
  plugin: plugin.name,
  ownDep: plugin.ownDep,
  sharedOrigin: plugin.sharedOrigin,
  sharedInstance: plugin.makeThing("x") instanceof SharedThing,
  cliName: cli.cliConfig.name,
};
`;

let workDir: string;
const results = new Map<string, CaseResult>();

beforeAll(async () => {
  if (!supported) {
    return;
  }
  workDir = await realpath(
    await mkdtemp(path.join(os.tmpdir(), "script-compiled-")),
  );
  const binary = path.join(
    workDir,
    process.platform === "win32" ? "host.exe" : "host",
  );
  const build = Bun.spawnSync(
    [process.execPath, "build", "--compile", hostSource, "--outfile", binary],
    { stdout: "pipe", stderr: "pipe" },
  );
  if (build.exitCode !== 0) {
    throw new Error(`compile failed: ${build.stderr.toString()}`);
  }

  const nodeModules = path.join(workDir, "install", "node_modules");
  const modules = path.join(nodeModules, "@test");
  await writePackage(path.join(modules, "fake-plugin"), "@test/fake-plugin", {
    "index.js": pluginSource,
  });
  await writePackage(path.join(modules, "own-dep"), "@test/own-dep", {
    "index.js": 'export const label = "own-dep";\n',
  });
  await writePackage(path.join(modules, "shared"), "@test/shared", {
    "index.js": decoySharedSource,
  });
  const stagingDir = path.join(workDir, "staging");
  await writePackage(
    path.join(stagingDir, "late-plugin"),
    "@test/late-plugin",
    {
      "index.js":
        'import { label } from "@test/late-dep";\nexport default { lateDep: label };\n',
    },
  );
  await writePackage(path.join(stagingDir, "late-dep"), "@test/late-dep", {
    "index.js": 'export const label = "late-dep";\n',
  });
  const scriptDir = path.join(workDir, "scripts");
  await mkdir(path.join(scriptDir, "lib"), { recursive: true });
  await writeFile(path.join(scriptDir, "main.ts"), scriptSource);
  await writeFile(
    path.join(scriptDir, "lib", "helper.ts"),
    "export const helper = (): number => 42;\n",
  );

  // run from an unrelated folder, so nothing resolves from the working directory
  const cwd = path.join(workDir, "cwd");
  await mkdir(cwd);
  const run = Bun.spawnSync(
    [binary, nodeModules, stagingDir, path.join(scriptDir, "main.ts")],
    {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  for (const line of run.stdout.toString().split("\n")) {
    if (line.startsWith("{")) {
      const result = JSON.parse(line) as CaseResult;
      results.set(result.name, result);
    }
  }
  if (run.exitCode !== 0) {
    console.log(run.stderr.toString());
  }
}, 120_000);

afterAll(async () => {
  if (workDir !== undefined) {
    await rm(workDir, { recursive: true, force: true });
  }
});

describe("script and repl in a compiled executable", () => {
  test
    .skipIf(!supported)
    .each(["script-file", "script-stdin", "repl", "install-after-start"])(
    "%s",
    (name) => {
      expect(results.get(name)).toMatchObject({ ok: true });
    },
  );
});
