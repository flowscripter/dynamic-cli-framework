import repl, { type REPLServer } from "node:repl";
import { PassThrough, type Readable, type Writable } from "node:stream";
import type {
  Context,
  SubCommand,
} from "@flowscripter/dynamic-cli-framework-api";
import { exposeContext } from "./scriptGlobals.ts";

type EvalCallback = (err: Error | null, result?: unknown) => void;
type Eval = (
  code: string,
  context: object,
  file: string,
  cb: EvalCallback,
) => void;

/**
 * The streams a {@link ReplSubCommand} reads and writes.
 */
export interface ReplStreams {
  readonly input: Readable & { isTTY?: boolean };
  readonly output: Writable & { isTTY?: boolean };
}

/**
 * Starts an interactive JavaScript session. The CLI's context is the global `cli`, and
 * `await import("<package>")` resolves package names from the plugin install location (see
 * `registerInstallDirResolver`).
 *
 * Each line is evaluated only after the previous one has finished, including any `await`, so
 * `const a = await f()` followed by `a * 2` works when lines are pasted or piped. An error is printed
 * and the session continues. `.exit` or Ctrl-D ends it with exit code 0.
 */
export default class ReplSubCommand implements SubCommand {
  readonly name = "repl";
  readonly description =
    "Start an interactive session with access to the CLI and installed plugins";
  readonly enableConfiguration = false;
  readonly options = [];
  readonly positionals = [];
  readonly #streams: () => ReplStreams;

  /**
   * @param streams supplies the input and output streams; defaults to `process.stdin` and
   *   `process.stdout`.
   */
  constructor(
    streams: () => ReplStreams = () => ({
      input: process.stdin,
      output: process.stdout,
    }),
  ) {
    this.#streams = streams;
  }

  async execute(context: Context): Promise<void> {
    const { input, output } = this.#streams();
    const terminal = input.isTTY === true && output.isTTY === true;
    const restore = exposeContext(context);
    try {
      await new Promise<void>((resolve) => {
        // A terminal delivers lines as they are typed. Other input (a pipe, a file) is fed to the
        // REPL one line at a time, each after the previous line's evaluation has settled.
        const replInput = terminal ? input : new PassThrough();
        const server = repl.start({
          input: replInput,
          output,
          prompt: terminal ? `${context.cliConfig.name}> ` : "",
          terminal,
          ignoreUndefined: true,
        });
        holdUntilSettled(server);
        const feeder = terminal
          ? undefined
          : new LineFeeder(replInput as PassThrough);
        if (feeder !== undefined) {
          // the REPL displays its prompt once it has handled a line: evaluated it (successfully or
          // not), buffered an incomplete statement, or run a command such as .help
          const displayPrompt = server.displayPrompt.bind(server);
          server.displayPrompt = (preserveCursor?: boolean) => {
            displayPrompt(preserveCursor);
            feeder.next();
          };
        }
        server.on("exit", () => {
          resolve();
        });
        if (feeder !== undefined) {
          input.on("data", (chunk: Buffer | string) =>
            feeder.push(chunk.toString()),
          );
          input.on("end", () => feeder.end());
        }
      });
    } finally {
      restore();
    }
  }
}

/**
 * Wraps the REPL's eval so that a returned promise settles before the result is reported, and with
 * it before the next prompt and line.
 */
function holdUntilSettled(server: REPLServer): void {
  const defaultEval = server.eval as unknown as Eval;
  (server as unknown as { eval: Eval }).eval = (code, context, file, cb) => {
    defaultEval.call(server, code, context, file, (err, result) => {
      if (err !== null && err !== undefined) {
        cb(err);
        return;
      }
      void Promise.resolve(result).then(
        (value) => cb(null, value),
        (rejection: unknown) =>
          cb(
            rejection instanceof Error
              ? rejection
              : new Error(String(rejection)),
          ),
      );
    });
  };
}

/**
 * Writes queued lines to the REPL input one at a time, each after the REPL has handled the previous
 * one (signalled by `next()`). Nothing is sent after `.exit`.
 */
class LineFeeder {
  readonly #target: PassThrough;
  readonly #pending: string[] = [];
  #partial = "";
  #busy = false;
  #ended = false;
  #exited = false;

  constructor(target: PassThrough) {
    this.#target = target;
  }

  push(text: string): void {
    const lines = (this.#partial + text).split(/\r?\n/);
    this.#partial = lines.pop()!;
    this.#pending.push(...lines);
    this.#forward();
  }

  end(): void {
    if (this.#partial.length > 0) {
      this.#pending.push(this.#partial);
      this.#partial = "";
    }
    this.#ended = true;
    this.#forward();
  }

  next(): void {
    this.#busy = false;
    setTimeout(() => this.#forward(), 0);
  }

  #forward(): void {
    if (this.#busy || this.#exited) {
      return;
    }
    const line = this.#pending.shift();
    if (line === undefined) {
      if (this.#ended) {
        this.#target.end();
      }
      return;
    }
    this.#busy = true;
    this.#exited = line.trim() === ".exit";
    this.#target.write(`${line}\n`);
  }
}
