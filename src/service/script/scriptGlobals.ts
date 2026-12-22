import type { Context } from "@flowscripter/dynamic-cli-framework-api";

/**
 * Name of the global through which REPL lines and scripts reach the CLI's {@link Context}, and
 * through it every service (for example `cli.getServiceById("plugin")`).
 */
export const CLI_CONTEXT_GLOBAL = "cli";

/**
 * Make the context available to REPL lines and scripts as `globalThis.cli`.
 *
 * @returns a function which restores the previous value.
 */
export function exposeContext(context: Context): () => void {
  const target = globalThis as Record<string, unknown>;
  const had = Object.hasOwn(target, CLI_CONTEXT_GLOBAL);
  const previous = target[CLI_CONTEXT_GLOBAL];
  target[CLI_CONTEXT_GLOBAL] = context;
  return () => {
    if (had) {
      target[CLI_CONTEXT_GLOBAL] = previous;
    } else {
      delete target[CLI_CONTEXT_GLOBAL];
    }
  };
}
