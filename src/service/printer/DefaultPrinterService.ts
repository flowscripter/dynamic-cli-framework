import { default as Spinner } from "./terminal/Spinner.ts";
import { default as Progress } from "./terminal/Progress.ts";
import { default as Quote } from "./terminal/Quote.ts";
import type { PrinterService } from "@flowscripter/dynamic-cli-framework-api";
import {
  type Icon,
  Level,
  type ProgressBarOptions,
  type SpinnerStyle,
} from "@flowscripter/dynamic-cli-framework-api";
import type Terminal from "../../terminal/Terminal.ts";
import { Color } from "./terminal/Color.ts";
import { getDarkModeTheme, getLightModeTheme } from "./terminal/Theme.ts";
import { WritableStream } from "node:stream/web";
import type Styler from "../../terminal/Styler.ts";

export default class DefaultPrinterService implements PrinterService {
  readonly stdoutWritable: WritableStream;
  readonly stderrWritable: WritableStream;
  #stdoutIsColor: boolean;
  #stdoutTerminal: Terminal;
  #stderrTerminal: Terminal;
  #styler: Styler;
  #isDarkMode = true;
  #threshold = Level.INFO;
  #iconDefinitions: Array<string> = [];
  #theme: Array<number> = [];
  #encoder = new TextEncoder();
  #spinner: Spinner;
  #progress: Progress;
  #quote: Quote;
  #markedLineCount: number | undefined;
  #markEndedAt: number | undefined;

  #countLines(message: string): number {
    // Strip ANSI escape sequences first: colorText()/italicText() etc. wrap the *entire*
    // passed-in text (including a trailing "\n", when the caller's message already ends with
    // one) with a reset sequence appended *after* that newline, e.g. "foo\n" -> "<color>foo\n
    // <reset>". Checking endsWith("\n") on the styled text is then always false, so the
    // subtraction below never fires and every such line is over-counted by one - which, summed
    // across every write in a marked region, causes clearMarked() to erase far more physical
    // rows than were actually written.
    const stripped = Bun.stripANSI(message);
    return stripped.split("\n").length - (stripped.endsWith("\n") ? 1 : 0);
  }

  #recordMarkedWrite(message: string): void {
    if (this.#markedLineCount === undefined) {
      return;
    }
    this.#markedLineCount += this.#countLines(message);
  }

  async #log(level: number, message: string, icon?: Icon): Promise<void> {
    if (this.#threshold > level) {
      return;
    }
    await this.#spinner.pause();
    await this.#progress.pause();
    const composed = `${icon !== undefined ? `${this.#iconDefinitions[icon]} ` : ""}${message}`;
    this.#recordMarkedWrite(composed);
    await this.#stderrTerminal.write(this.#quote.prefixLines(composed));
    this.#spinner.resume();
    this.#progress.resume();
  }

  public constructor(
    stdoutWritableStream: WritableStream,
    stderrWritableStream: WritableStream,
    stdoutIsColor: boolean,
    stderrIsColor: boolean,
    stdoutTerminal: Terminal,
    stderrTerminal: Terminal,
    styler: Styler,
  ) {
    this.stdoutWritable = stdoutWritableStream;
    this.stderrWritable = stderrWritableStream;
    this.#stdoutIsColor = stdoutIsColor;
    this.#stdoutTerminal = stdoutTerminal;
    this.#stderrTerminal = stderrTerminal;
    this.#styler = styler;
    this.#styler.colorEnabled = stderrIsColor;
    this.#spinner = new Spinner(this.#stderrTerminal, this.#styler);
    this.#progress = new Progress(this.#stderrTerminal, this.#styler);
    this.#quote = new Quote(this.#styler);
    this.darkMode = false;
    this.#iconDefinitions = [
      this.green("✔"),
      this.red("✖"),
      this.yellow("‼"),
      this.blue("ℹ"),
    ];
  }

  set colorEnabled(enabled: boolean) {
    this.#styler.colorEnabled = enabled;
    this.#stdoutIsColor = enabled;
    if (enabled) {
      this.#iconDefinitions = [
        this.green("✔"),
        this.red("✖"),
        this.yellow("‼"),
        this.blue("ℹ"),
      ];
    } else {
      this.#iconDefinitions = ["✔", "✖", "‼", "ℹ"];
    }
  }

  get colorEnabled(): boolean {
    return this.#styler.colorEnabled;
  }

  set hyperlinksEnabled(enabled: boolean) {
    this.#styler.hyperlinksEnabled = enabled;
  }

  get hyperlinksEnabled(): boolean {
    return this.#styler.hyperlinksEnabled;
  }

  public hyperlink(text: string, url: string): string {
    return this.#styler.hyperlink(text, url);
  }

  public stdoutColumns(): number {
    return this.#stdoutTerminal.columns();
  }

  public stderrColumns(): number {
    return this.#stderrTerminal.columns();
  }

  set darkMode(isDarkMode: boolean) {
    this.#isDarkMode = isDarkMode;
    if (isDarkMode) {
      this.#theme = getDarkModeTheme();
    } else {
      this.#theme = getLightModeTheme();
    }
    this.#spinner.spinnerColor = this.#theme[Color.EMPHASISED]!;
    this.#spinner.messageColor = this.#theme[Color.PRIMARY]!;
    this.#progress.completeColor = this.#theme[Color.GREEN]!;
    this.#progress.remainingColor = this.#theme[Color.SECONDARY]!;
    this.#progress.labelColor = this.#theme[Color.SECONDARY]!;
    this.#progress.valueColor = this.#theme[Color.PRIMARY]!;
  }

  get darkMode(): boolean {
    return this.#isDarkMode;
  }

  public primary(message: string): string {
    return this.#styler.colorText(message, this.#theme[Color.PRIMARY]!);
  }

  public secondary(message: string): string {
    return this.#styler.colorText(message, this.#theme[Color.SECONDARY]!);
  }

  public emphasised(message: string): string {
    return this.#styler.colorText(message, this.#theme[Color.EMPHASISED]!);
  }

  public selected(message: string): string {
    return this.#styler.colorText(message, this.#theme[Color.SELECTED]!);
  }

  public italic(message: string): string {
    return this.#styler.italicText(message);
  }

  public yellow(message: string): string {
    return this.#styler.colorText(message, this.#theme[Color.YELLOW]!);
  }

  public orange(message: string): string {
    return this.#styler.colorText(message, this.#theme[Color.ORANGE]!);
  }

  public red(message: string): string {
    return this.#styler.colorText(message, this.#theme[Color.RED]!);
  }

  public magenta(message: string): string {
    return this.#styler.colorText(message, this.#theme[Color.MAGENTA]!);
  }

  public violet(message: string): string {
    return this.#styler.colorText(message, this.#theme[Color.VIOLET]!);
  }

  public blue(message: string): string {
    return this.#styler.colorText(message, this.#theme[Color.BLUE]!);
  }

  public cyan(message: string): string {
    return this.#styler.colorText(message, this.#theme[Color.CYAN]!);
  }

  public green(message: string): string {
    return this.#styler.colorText(message, this.#theme[Color.GREEN]!);
  }

  #parseHexColor(hexFormattedColor: string): number {
    if (
      hexFormattedColor.length !== 7 ||
      !hexFormattedColor.toLowerCase().startsWith("#")
    ) {
      throw new Error(`Invalid color: ${hexFormattedColor}`);
    }
    const colorValue = parseInt(hexFormattedColor.slice(1), 16);
    if (isNaN(colorValue) || colorValue < 0 || colorValue > 0xffffff) {
      throw new Error(`Invalid color: ${hexFormattedColor}`);
    }
    return colorValue;
  }

  public color(message: string, hexFormattedColor: string): string {
    return this.#styler.colorText(
      message,
      this.#parseHexColor(hexFormattedColor),
    );
  }

  public backgroundPrimary(message: string): string {
    return this.#styler.backgroundColorText(
      message,
      this.#theme[Color.PRIMARY]!,
    );
  }

  public backgroundSecondary(message: string): string {
    return this.#styler.backgroundColorText(
      message,
      this.#theme[Color.SECONDARY]!,
    );
  }

  public backgroundEmphasised(message: string): string {
    return this.#styler.backgroundColorText(
      message,
      this.#theme[Color.EMPHASISED]!,
    );
  }

  public backgroundSelected(message: string): string {
    return this.#styler.backgroundColorText(
      message,
      this.#theme[Color.SELECTED]!,
    );
  }

  public backgroundYellow(message: string): string {
    return this.#styler.backgroundColorText(
      message,
      this.#theme[Color.YELLOW]!,
    );
  }

  public backgroundOrange(message: string): string {
    return this.#styler.backgroundColorText(
      message,
      this.#theme[Color.ORANGE]!,
    );
  }

  public backgroundRed(message: string): string {
    return this.#styler.backgroundColorText(message, this.#theme[Color.RED]!);
  }

  public backgroundMagenta(message: string): string {
    return this.#styler.backgroundColorText(
      message,
      this.#theme[Color.MAGENTA]!,
    );
  }

  public backgroundViolet(message: string): string {
    return this.#styler.backgroundColorText(
      message,
      this.#theme[Color.VIOLET]!,
    );
  }

  public backgroundBlue(message: string): string {
    return this.#styler.backgroundColorText(message, this.#theme[Color.BLUE]!);
  }

  public backgroundCyan(message: string): string {
    return this.#styler.backgroundColorText(message, this.#theme[Color.CYAN]!);
  }

  public backgroundGreen(message: string): string {
    return this.#styler.backgroundColorText(message, this.#theme[Color.GREEN]!);
  }

  public backgroundColor(message: string, hexFormattedColor: string): string {
    return this.#styler.backgroundColorText(
      message,
      this.#parseHexColor(hexFormattedColor),
    );
  }

  public async debug(message: string, icon?: Icon): Promise<void> {
    await this.#log(Level.DEBUG, this.secondary(message), icon);
  }

  public async info(message: string, icon?: Icon): Promise<void> {
    await this.#log(Level.INFO, this.primary(message), icon);
  }

  public async warn(message: string, icon?: Icon): Promise<void> {
    await this.#log(Level.WARN, this.yellow(message), icon);
  }

  public async error(message: string, icon?: Icon): Promise<void> {
    await this.#log(Level.ERROR, this.red(message), icon);
  }

  public async print(message: string, icon?: Icon): Promise<void> {
    await this.#spinner.pause();
    await this.#progress.pause();
    const writer = this.stdoutWritable.getWriter();
    const colorMessage = this.#stdoutIsColor ? this.primary(message) : message;

    const composed = `${
      icon !== undefined ? `${this.#iconDefinitions[icon]} ` : ""
    }${colorMessage}`;
    const encoded = this.#encoder.encode(composed);

    await writer.ready;
    await writer.write(encoded);

    writer.releaseLock();
    this.#spinner.resume();
    this.#progress.resume();
  }

  public startQuote(hexFormattedColor?: string): void {
    const color = hexFormattedColor
      ? this.#parseHexColor(hexFormattedColor)
      : this.#theme[Color.SECONDARY]!;
    this.#quote.push(color);
  }

  public endQuote(): void {
    this.#quote.pop();
  }

  public startMark(): void {
    if (this.#markedLineCount !== undefined) {
      throw new Error("startMark() called while already marking");
    }
    this.#markedLineCount = 0;
    this.#markEndedAt = undefined;
  }

  public endMark(): void {
    if (this.#markedLineCount === undefined) {
      throw new Error("endMark() called without a matching startMark()");
    }
    this.#markEndedAt = Date.now();
  }

  /**
   * Stop tracking rows for the current mark region without erasing them - e.g. when the marked
   * output should be left on screen (such as a spawned command's output on failure), but the
   * mark/quote bookkeeping still needs to be reset so a later startMark() doesn't throw.
   */
  public discardMark(): void {
    if (this.#markedLineCount === undefined) {
      throw new Error("discardMark() called without a preceding startMark()");
    }
    this.#markedLineCount = undefined;
    this.#markEndedAt = undefined;
  }

  public async clearMarked(minimumDisplayTimeMs = 0): Promise<void> {
    if (
      this.#markedLineCount === undefined ||
      this.#markEndedAt === undefined
    ) {
      throw new Error("clearMarked() called without a preceding endMark()");
    }
    if (!this.#stderrTerminal.isTty()) {
      this.#markedLineCount = undefined;
      this.#markEndedAt = undefined;
      return;
    }
    const remaining = minimumDisplayTimeMs - (Date.now() - this.#markEndedAt);
    if (remaining > 0) {
      await new Promise((resolve) => setTimeout(resolve, remaining));
    }
    // A spinner left running through the marked region resumes on its own row once the last
    // marked write's pause/resume cycle completes - that row isn't part of #markedLineCount, so
    // it must be cleared separately before erasing the counted rows.
    await this.#spinner.hide();
    await this.#stderrTerminal.clearUpLines(this.#markedLineCount);
    this.#markedLineCount = undefined;
    this.#markEndedAt = undefined;
  }

  public async setLevel(level: Level): Promise<void> {
    if (this.#threshold > Level.INFO) {
      await this.#spinner.hide();
      await this.#progress.hideAll();
    }
    this.#threshold = level;
  }

  public getLevel(): Level {
    return this.#threshold;
  }

  public async showSpinner(
    message?: string,
    style?: SpinnerStyle,
  ): Promise<void> {
    if (!this.#stderrTerminal.isTty()) {
      return;
    }
    await this.#progress.hideAll();
    if (this.#threshold > Level.INFO) {
      return;
    }
    if (style != null) {
      this.#spinner.spinnerStyle = style;
    }
    await this.#spinner.show(message);
  }

  public async hideSpinner(): Promise<void> {
    await this.#spinner.hide();
  }

  public async showProgressBar(
    options: ProgressBarOptions = {},
  ): Promise<number> {
    if (!this.#stderrTerminal.isTty()) {
      return -1;
    }
    await this.#spinner.hide();
    if (this.#threshold > Level.INFO) {
      return -1;
    }
    if (options.style != null) {
      this.#progress.progressStyle = options.style;
    }

    const format = options.format ?? ((value: number) => String(value));
    const formatRate =
      options.formatRate ?? ((rate: number) => `${format(rate)}/s`);

    return this.#progress.add(
      options.message ?? "",
      options.total ?? 100,
      options.current ?? 0,
      format,
      formatRate,
    );
  }

  public async hideProgressBar(handle: number): Promise<void> {
    await this.#progress.hide(handle);
  }

  public async hideAllProgressBars(): Promise<void> {
    await this.#progress.hideAll();
  }

  public updateProgressBar(
    handle: number,
    current: number,
    message?: string,
  ): void {
    if (this.#threshold > Level.INFO) {
      return;
    }
    this.#progress.update(handle, current, message);
  }
}
