import process from "node:process";
import path from "node:path";
import { describe, expect, test } from "bun:test";
import FishShellHandler from "../../../../src/service/completion/shell/fish.ts";

describe("FishShellHandler", () => {
  const handler = new FishShellHandler();

  test("getDefaultConfigPath returns fish config.fish", () => {
    const configPath = handler.getDefaultConfigPath();
    expect(configPath).toEndWith(
      path.sep + path.join(".config", "fish", "config.fish"),
    );
  });

  test("getBootstrapScript generates correct complete command", () => {
    const script = handler.getBootstrapScript("mycli", "/opt/bin/mycli");
    expect(script).toContain("complete -c mycli");
    expect(script).toContain('"/opt/bin/mycli" completion:complete fish');
    expect(script).toContain("commandline -cp");
    expect(script).toContain("commandline -C");
    expect(script).toContain("2>/dev/null");
  });

  test("formatCompletions uses tab separator for descriptions", () => {
    const result = handler.formatCompletions([
      { value: "help", description: "Display help" },
      { value: "version" },
    ]);
    expect(result).toEqual("help\tDisplay help\nversion");
  });

  test("parseCompletionContext extracts line and cursor position", () => {
    const ctx = handler.parseCompletionContext(["mycli he", "8"]);
    expect(ctx.line).toEqual("mycli he");
    expect(ctx.cursorPosition).toEqual(8);
  });

  describe("validateEnvironment", () => {
    const originalShell = process.env.SHELL;

    test("returns true when SHELL ends with /fish", async () => {
      process.env.SHELL = "/usr/bin/fish";
      const result = await handler.validateEnvironment();
      expect(result).toBe(true);
      process.env.SHELL = originalShell;
    });

    test("falls back to spawning fish --version when SHELL is not fish", async () => {
      process.env.SHELL = "/bin/bash";
      const result = await handler.validateEnvironment();
      expect(typeof result).toBe("boolean");
      process.env.SHELL = originalShell;
    });

    test("falls back to spawning fish --version when SHELL is empty", async () => {
      process.env.SHELL = "";
      const result = await handler.validateEnvironment();
      expect(typeof result).toBe("boolean");
      process.env.SHELL = originalShell;
    });
  });
});
