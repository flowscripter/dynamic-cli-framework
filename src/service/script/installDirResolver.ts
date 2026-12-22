import path from "node:path";
import { builtinModules } from "node:module";
import getLogger from "../../util/logger.ts";

const logger = getLogger("installDirResolver");

/**
 * The lowest Bun version whose runtime `Bun.plugin` `onResolve` hooks are called for imports in a
 * compiled executable.
 */
export const MINIMUM_BUN_VERSION = "1.5.0";

const nodeModulesPaths: string[] = [];
let hookRegistered = false;

function isBuiltin(specifier: string): boolean {
  return (
    specifier.startsWith("node:") ||
    specifier.startsWith("bun:") ||
    specifier === "bun" ||
    builtinModules.includes(specifier)
  );
}

/**
 * @returns `true` if the specifier is a package name (bare), as opposed to a relative or absolute
 *   path, a URL or a builtin.
 */
export function isInstalledPackageSpecifier(specifier: string): boolean {
  return (
    /^[^./\\]/.test(specifier) &&
    !path.isAbsolute(specifier) &&
    !/^[a-z][a-z0-9+.-]*:/i.test(specifier) &&
    !isBuiltin(specifier)
  );
}

function tryResolve(specifier: string, from: string): string | undefined {
  try {
    return Bun.resolveSync(specifier, from);
  } catch {
    return undefined;
  }
}

/**
 * Resolve a package name the way the install directory resolver does: from the importing file's
 * folder first, so a package keeps resolving its own dependencies and the host its own, then from
 * each `node_modules` folder in order.
 *
 * @param specifier the import specifier.
 * @param importer the absolute path of the importing file, if any.
 * @param installDirs the `node_modules` folders to try; defaults to those registered with
 *   {@link registerInstallDirResolver}.
 * @returns the resolved path, or `undefined` if the specifier isn't a package name or isn't found.
 */
export function resolveInstalledPackage(
  specifier: string,
  importer?: string,
  installDirs: ReadonlyArray<string> = nodeModulesPaths,
): string | undefined {
  if (!isInstalledPackageSpecifier(specifier)) {
    return undefined;
  }
  if (
    importer !== undefined &&
    importer.length > 0 &&
    path.isAbsolute(importer)
  ) {
    const resolved = tryResolve(specifier, path.dirname(importer));
    if (resolved !== undefined) {
      return resolved;
    }
  }
  for (const nodeModulesPath of installDirs) {
    const resolved = tryResolve(specifier, nodeModulesPath);
    if (resolved !== undefined) {
      return resolved;
    }
  }
  return undefined;
}

/**
 * @returns `true` if the running Bun calls runtime `onResolve` hooks in a compiled executable.
 */
export function isResolverSupported(version: string = Bun.version): boolean {
  return Bun.semver.order(version, MINIMUM_BUN_VERSION) >= 0;
}

/**
 * Let `import()` and `import` statements of REPL lines, scripts and installed plugins resolve
 * package names from the specified `node_modules` folder (the plugin install location), including
 * packages installed after the process started.
 *
 * One runtime `Bun.plugin` `onResolve` hook is registered for the process, the first time this is
 * called; later calls add folders to it. Modules registered with `registerSharedModules` are virtual
 * modules, which Bun serves before calling the hook, so a plugin and the host still share one copy. Needs Bun {@link MINIMUM_BUN_VERSION} or
 * later in a compiled executable; on an older Bun a warning is logged and only `bun run` resolves.
 *
 * @param nodeModulesPath the absolute path of a `node_modules` folder.
 */
export function registerInstallDirResolver(nodeModulesPath: string): void {
  if (
    nodeModulesPath.length === 0 ||
    nodeModulesPaths.includes(nodeModulesPath)
  ) {
    return;
  }
  nodeModulesPaths.push(nodeModulesPath);
  if (hookRegistered) {
    return;
  }
  hookRegistered = true;
  if (!isResolverSupported()) {
    logger.warn(
      `Bun ${Bun.version} does not call onResolve hooks in a compiled executable, Bun ${MINIMUM_BUN_VERSION} or later is needed to import installed packages by name`,
    );
  }
  Bun.plugin({
    name: "flowscripter-install-dir-resolver",
    setup(build) {
      build.onResolve({ filter: /^[^./\\]/ }, (args) => {
        const resolved = resolveInstalledPackage(args.path, args.importer);
        return resolved === undefined ? undefined : { path: resolved };
      });
    },
  });
}

/**
 * @returns the `node_modules` folders registered with {@link registerInstallDirResolver}.
 */
export function getInstallDirs(): ReadonlyArray<string> {
  return nodeModulesPaths;
}
