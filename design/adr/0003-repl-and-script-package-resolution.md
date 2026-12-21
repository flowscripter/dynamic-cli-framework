# 0003 - REPL and Script Resolve Package Names Through One Runtime onResolve Hook

## Status

Accepted

## Context

The `repl` and `script` commands (#244) must let a line or a script import an installed plugin by
package name (`await import("@scope/plugin")`) in a compiled Bun executable. The name has to
resolve from the CLI's plugin install location, not the working directory or the executable, the
plugin's own dependencies from its install, and modules the host registers with
`registerSharedModules` to the host's single copy. A plugin installed during a session should be
importable without a restart.

The spike in #318 compiled a host and tried each approach on Bun 1.4.5 and 1.5.0 (Linux, macOS and
Windows). A runtime `Bun.plugin` `onResolve` hook covers every case on Bun 1.5.0, but Bun 1.4.5
never calls it in a compiled executable; there the only working approach was rewriting bare
specifiers in each script and REPL line into resolved paths. Setting `NODE_PATH` only works before
the process starts.

## Decision

- One runtime `onResolve` hook per process (`registerInstallDirResolver`) resolves a package name
  from the importing file's folder first, then from each registered `node_modules` folder.
  Builtins, relative and absolute paths and URLs are left alone. Shared modules are Bun virtual
  modules, which Bun serves before calling the hook.
- A CLI using `repl` or `script` must be compiled with Bun 1.5.0 or later. On an older Bun a
  warning is logged and only `bun run` resolves package names.
- The REPL uses `node:repl` with its default eval wrapped to await a returned promise before
  reporting the result. Piped input is fed one line at a time, each after the REPL displays its
  prompt for the previous line, because Bun's REPL otherwise evaluates the next line before an
  awaited one finishes.
- `script` imports a file from its own path, so relative imports work, and source without a path
  (stdin, or a custom `ScriptSourceReader`) from a temporary file.

## Consequences

- No source rewriting, so line and column numbers in errors match the input.
- `ScriptSourceReader` lets a CLI read scripts from other locations without this package
  depending on an IO framework.
- The spike's code is not merged; the compiled-executable test in
  `tests/service/script/CompiledBinary.test.ts` replaces it and is skipped on Bun before 1.5.0.
