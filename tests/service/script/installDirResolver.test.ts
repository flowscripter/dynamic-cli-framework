import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import os from "node:os";
import path from "node:path";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import {
  isInstalledPackageSpecifier,
  isResolverSupported,
  resolveInstalledPackage,
} from "../../../src/service/script/installDirResolver.ts";

let dir: string;
let nodeModules: string;

async function writePackage(
  name: string,
  files: Record<string, string>,
): Promise<string> {
  const packageDir = path.join(nodeModules, ...name.split("/"));
  await mkdir(packageDir, { recursive: true });
  await writeFile(
    path.join(packageDir, "package.json"),
    JSON.stringify({
      name,
      version: "1.0.0",
      type: "module",
      main: "index.js",
    }),
  );
  for (const [file, content] of Object.entries(files)) {
    await writeFile(path.join(packageDir, file), content);
  }
  return packageDir;
}

beforeAll(async () => {
  dir = await realpath(
    await mkdtemp(path.join(os.tmpdir(), "install-dir-resolver-")),
  );
  nodeModules = path.join(dir, "install", "node_modules");
  await writePackage("@resolver-test/plugin", {
    "index.js":
      'import { label } from "@resolver-test/dep";\nexport default { label };\n',
  });
  await writePackage("@resolver-test/dep", {
    "index.js": 'export const label = "dep";\n',
  });
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("installDirResolver", () => {
  test.each([
    ["@scope/name", true],
    ["name", true],
    ["name/sub/path.js", true],
    ["./relative.ts", false],
    ["../up.ts", false],
    ["/absolute.ts", false],
    ["node:fs", false],
    ["fs", false],
    ["bun:test", false],
    ["bun", false],
    ["file:///x.ts", false],
    ["https://example.com/x.js", false],
  ])("%s is a package specifier: %p", (specifier, expected) => {
    expect(isInstalledPackageSpecifier(specifier)).toBe(expected);
  });

  test("resolves a package from the install directory", () => {
    expect(
      resolveInstalledPackage("@resolver-test/plugin", undefined, [
        nodeModules,
      ]),
    ).toBe(path.join(nodeModules, "@resolver-test", "plugin", "index.js"));
  });

  test("prefers the importer's own resolution", () => {
    const resolved = resolveInstalledPackage("semver", import.meta.path, [
      nodeModules,
    ]);
    expect(resolved).toBeDefined();
    expect(resolved!.startsWith(nodeModules)).toBe(false);
  });

  test("returns undefined for an unknown package and for non-package specifiers", () => {
    expect(
      resolveInstalledPackage("@resolver-test/missing", undefined, [
        nodeModules,
      ]),
    ).toBeUndefined();
    expect(
      resolveInstalledPackage("./relative.ts", undefined, [nodeModules]),
    ).toBeUndefined();
  });

  test("resolves a package installed after registration", async () => {
    await writePackage("@resolver-test/late", {
      "index.js": "export default 'late';\n",
    });
    expect(
      resolveInstalledPackage("@resolver-test/late", undefined, [nodeModules]),
    ).toBe(path.join(nodeModules, "@resolver-test", "late", "index.js"));
  });

  // Bun before 1.5.0 doesn't call runtime onResolve hooks
  test.skipIf(!isResolverSupported())(
    "an import by package name goes through the hook",
    async () => {
      // in a child process, so the hook doesn't stay registered for the other test files
      const fixture = path.join(
        import.meta.dir,
        "..",
        "..",
        "fixtures",
        "script",
        "resolverHook.ts",
      );
      const child = Bun.spawn(
        [process.execPath, fixture, nodeModules, "@resolver-test/plugin"],
        {
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      const [stdout, stderr, exitCode] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: "" });
      expect(stdout.trim()).toBe("dep");
    },
  );

  test("compares the Bun version with the minimum", () => {
    expect(isResolverSupported("1.4.5")).toBe(false);
    expect(isResolverSupported("1.5.0")).toBe(true);
    expect(isResolverSupported("1.10.0")).toBe(true);
  });
});
