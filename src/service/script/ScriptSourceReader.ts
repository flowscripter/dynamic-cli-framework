import path from "node:path";

/**
 * The source of a script to run.
 */
export interface ScriptSource {
  /**
   * The script text. TypeScript or JavaScript, evaluated as one ES module.
   */
  readonly source: string;

  /**
   * The absolute path of the script file, when it is a local file. The script is then imported from
   * this path, so its relative imports resolve from its folder. Without it the source is imported
   * from a temporary file and relative imports are not supported.
   */
  readonly filePath?: string;
}

/**
 * Reads the source of the script named by the `script` command's location argument. A CLI can
 * supply its own, for example one that reads from any location its IO plugins support.
 */
export interface ScriptSourceReader {
  /**
   * @param location the location argument as given on the command line.
   * @throws *Error* if the location can't be read.
   */
  read(location: string): Promise<ScriptSource>;
}

/**
 * Reads a local file path, or stdin when the location is `-`.
 */
export class DefaultScriptSourceReader implements ScriptSourceReader {
  readonly #stdin: () => Promise<string>;

  /**
   * @param stdin reads all of stdin as text; defaults to `Bun.stdin`.
   */
  constructor(stdin: () => Promise<string> = () => Bun.stdin.text()) {
    this.#stdin = stdin;
  }

  async read(location: string): Promise<ScriptSource> {
    if (location === "-") {
      return { source: await this.#stdin() };
    }
    const filePath = path.resolve(location);
    const file = Bun.file(filePath);
    if (!(await file.exists())) {
      throw new Error(`Script not found: ${location}`);
    }
    return { source: await file.text(), filePath };
  }
}
