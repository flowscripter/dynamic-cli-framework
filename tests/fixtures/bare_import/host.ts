import path from "node:path";
import { builtinModules } from "node:module";
import { cp } from "node:fs/promises";
import { PassThrough } from "node:stream";
import repl from "node:repl";
import { registerSharedModules } from "@flowscripter/dynamic-plugin-framework";
import * as shared from "./shared.ts";

// Spike host for flowscripter/dynamic-cli-framework#244: compiled with `bun build --compile` by
// tests/spike/BareImport.test.ts, it prints one JSON line per case.

const [installDir, stagingDir, scriptPath] = process.argv.slice(2) as [string, string, string];
const nodeModules = path.join(installDir, "node_modules");
const sharedSpecifiers = new Set(["@spike/shared"]);

type PluginModule = {
  default: {
    name: string;
    ownDep: string;
    makeThing: (name: string) => unknown;
    sharedOrigin: string;
    count: () => number;
  };
};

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

function describePlugin(mod: PluginModule): string {
  const plugin = mod.default;
  if (plugin.ownDep !== "own-dep") {
    throw new Error(`own dependency resolved to '${plugin.ownDep}'`);
  }
  if (plugin.sharedOrigin !== "host") {
    throw new Error(`shared package resolved to the '${plugin.sharedOrigin}' copy`);
  }
  return `${plugin.name} loaded, own dependency and shared package resolved`;
}

function resolveFromInstall(specifier: string): string {
  return Bun.resolveSync(specifier, installDir);
}

function isBuiltin(specifier: string): boolean {
  return (
    specifier.startsWith("node:") ||
    specifier.startsWith("bun:") ||
    specifier === "bun" ||
    builtinModules.includes(specifier)
  );
}

registerSharedModules({ "@spike/shared": { version: "1.0.0", exports: shared } });

await runCase("absolute-path", async () => {
  const entry = path.join(nodeModules, "@spike", "fake-plugin", "index.js");
  return describePlugin((await import(entry)) as PluginModule);
});

await runCase("name-own-resolution", async () => {
  const entry = resolveFromInstall("@spike/fake-plugin");
  return describePlugin((await import(entry)) as PluginModule);
});

await runCase("name-without-hook", async () => {
  const specifier = "@spike/fake-plugin";
  return describePlugin((await import(specifier)) as PluginModule);
});

Bun.plugin({
  name: "spike-install-dir-resolver",
  setup(build) {
    build.onResolve({ filter: /^@spike\// }, (args) => ({ path: resolveFromInstall(args.path) }));
  },
});

await runCase("name-onresolve-hook", async () => {
  const specifier = "@spike/fake-plugin";
  return describePlugin((await import(specifier)) as PluginModule);
});

const transpiler = new Bun.Transpiler({ loader: "ts" });

function isInstalledPackage(specifier: string): boolean {
  return (
    /^[^./]/.test(specifier) &&
    !path.isAbsolute(specifier) &&
    !isBuiltin(specifier) &&
    !sharedSpecifiers.has(specifier)
  );
}

function rewriteBareImports(source: string): string {
  let rewritten = source;
  for (const { path: specifier } of transpiler.scanImports(source)) {
    if (isInstalledPackage(specifier)) {
      const resolved = JSON.stringify(resolveFromInstall(specifier));
      rewritten = rewritten
        .replaceAll(`"${specifier}"`, resolved)
        .replaceAll(`'${specifier}'`, resolved);
    }
  }
  return rewritten;
}

const scriptDir = path.dirname(scriptPath);
const scriptFilter = new RegExp(
  `^${scriptDir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}.*\\.(ts|js|mts|mjs)$`,
);

// A runtime onLoad callback must return an object, so the filter is limited to the script folder.
Bun.plugin({
  name: "spike-script-import-rewriter",
  setup(build) {
    build.onLoad({ filter: scriptFilter }, async (args) => ({
      contents: rewriteBareImports(await Bun.file(args.path).text()),
      loader: args.path.endsWith("ts") ? "ts" : "js",
    }));
  },
});

await runCase("shared-identity", async () => {
  const plugin = ((await import(resolveFromInstall("@spike/fake-plugin"))) as PluginModule).default;
  const thing = plugin.makeThing("x");
  if (!(thing instanceof shared.SharedThing)) {
    throw new Error("instanceof SharedThing failed across the boundary");
  }
  const before = shared.nextCount();
  const fromPlugin = plugin.count();
  if (fromPlugin !== before + 1) {
    throw new Error(`singleton not shared: host ${before}, plugin ${fromPlugin}`);
  }
  return "instanceof and singleton state shared";
});

async function installLatePlugin(): Promise<void> {
  for (const name of ["late-plugin", "late-dep"]) {
    await cp(path.join(stagingDir, name), path.join(nodeModules, "@spike", name), {
      recursive: true,
    });
  }
}

type LateModule = { default: { name: string; lateDep: string; sharedOrigin: string } };

function describeLate(mod: LateModule): string {
  if (mod.default.lateDep !== "late-dep") {
    throw new Error(`own dependency resolved to '${mod.default.lateDep}'`);
  }
  if (mod.default.sharedOrigin !== "host") {
    throw new Error(`shared package resolved to the '${mod.default.sharedOrigin}' copy`);
  }
  return `${mod.default.name} and its new dependency imported after install`;
}

await runCase("install-after-start-resolvesync", async () => {
  const specifier = "@spike/late-plugin";
  let failedBefore = false;
  try {
    resolveFromInstall(specifier);
  } catch {
    failedBefore = true;
  }
  await installLatePlugin();
  if (!failedBefore) {
    throw new Error("late plugin resolved before it was installed");
  }
  return describeLate((await import(resolveFromInstall(specifier))) as LateModule);
});

await runCase("install-after-start-manual", async () => {
  const packageDir = path.join(nodeModules, "@spike", "late-plugin");
  const pkg = (await Bun.file(path.join(packageDir, "package.json")).json()) as { main: string };
  return describeLate((await import(path.join(packageDir, pkg.main))) as LateModule);
});

await runCase("ts-script-relative", async () => {
  const mod = (await import(scriptPath)) as { default: { helper: number; plugin: string } };
  if (mod.default.helper !== 42) {
    throw new Error(`relative helper returned ${mod.default.helper}`);
  }
  return `script ran, relative import and '${mod.default.plugin}' by name resolved`;
});

type Eval = (
  code: string,
  context: object,
  file: string,
  cb: (err: Error | null, result?: unknown) => void,
) => void;

async function runRepl(lines: string[], hold: boolean): Promise<string> {
  const source = new PassThrough();
  const input = new PassThrough();
  const output = new PassThrough();
  let out = "";
  output.on("data", (chunk: Buffer) => {
    out += chunk.toString();
  });
  const server = repl.start({ input, output, prompt: "", terminal: false, ignoreUndefined: true });
  const pending: string[] = [];
  let busy = false;
  const forward = (): void => {
    if (busy || pending.length === 0) {
      return;
    }
    busy = hold;
    input.write(`${pending.shift()}\n`);
    forward();
  };
  if (hold) {
    const defaultEval = server.eval as unknown as Eval;
    (server as unknown as { eval: Eval }).eval = (code, context, file, cb) => {
      let source = code;
      try {
        source = rewriteBareImports(code);
      } catch {
        // incomplete input (multi-line) is left for the default eval to report as recoverable
      }
      defaultEval.call(server, source, context, file, (err, result) => {
        void Promise.resolve(result)
          .then(
            (value) => cb(err, value),
            (rejection: Error) => cb(rejection),
          )
          .finally(() => {
            busy = false;
            setTimeout(forward, 0);
          });
      });
    };
  }
  source.on("data", (chunk: Buffer) => {
    pending.push(
      ...chunk
        .toString()
        .split("\n")
        .filter((line) => line.length > 0),
    );
    forward();
  });
  source.write(lines.join("\n") + "\n");
  await new Promise((resolve) => setTimeout(resolve, 500));
  server.close();
  return out
    .trim()
    .split("\n")
    .filter((line) => line.length > 0)
    .join(" | ");
}

const replLines = [
  "const a = await new Promise((r) => setTimeout(() => r(21), 100))",
  "a * 2",
  'const p = await import("@spike/fake-plugin")',
  "p.default.name",
  "function twice(n) {",
  "  return n * 2 }",
  "twice(4)",
];

await runCase("repl-default-eval", async () => runRepl(replLines, false));

await runCase("repl-holding-eval", async () => {
  const out = await runRepl(replLines, true);
  if (!out.includes("42") || !out.includes("fake-plugin") || !out.includes("8")) {
    throw new Error(`unexpected output: ${out}`);
  }
  return out;
});

process.exit(0);
