import { describe, expect, test } from "bun:test";
import DefaultArgumentPrompterService from "../../../src/service/argumentPrompter/DefaultArgumentPrompterService.ts";
import type { PrompterService } from "@flowscripter/dynamic-cli-framework-api";
import {
  type Prompt,
  type PromptResult,
  PromptType,
} from "@flowscripter/dynamic-cli-framework-api";
import type { ParseResult } from "../../../src/runtime/parser.ts";
import { InvalidArgumentReason } from "@flowscripter/dynamic-cli-framework-api";
import {
  ValueTypeName,
  ComplexValueTypeName,
} from "@flowscripter/dynamic-cli-framework-api";
import type { SubCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { GlobalCommand } from "@flowscripter/dynamic-cli-framework-api";
import type { ComplexOption } from "@flowscripter/dynamic-cli-framework-api";

class MockPrompterService implements PrompterService {
  promptEnabled = true;
  #responses: Map<string, PromptResult> = new Map();
  readonly prompts: Prompt[] = [];

  addResponse(name: string, value: PromptResult["value"]) {
    this.#responses.set(name, { name, value });
  }

  prompt(promptDef: Prompt): Promise<PromptResult> {
    this.prompts.push(promptDef);
    const result = this.#responses.get(promptDef.name);
    if (!result) {
      return Promise.reject(
        new Error(`No mock response for prompt: ${promptDef.name}`),
      );
    }
    return Promise.resolve(result);
  }

  async promptAll(
    prompts: ReadonlyArray<Prompt>,
  ): Promise<ReadonlyArray<PromptResult>> {
    const results: PromptResult[] = [];
    for (const p of prompts) {
      results.push(await this.prompt(p));
    }
    return results;
  }
}

function makeSubCommand(
  name: string,
  options: SubCommand["options"] = [],
  positionals: SubCommand["positionals"] = [],
): SubCommand {
  return {
    name,
    description: `${name} description`,
    options,
    positionals,
    enableConfiguration: false,
    execute: () => Promise.resolve(),
  } as SubCommand;
}

function makeGlobalCommand(
  name: string,
  argType: ValueTypeName = ValueTypeName.STRING,
): GlobalCommand {
  return {
    name,
    description: `${name} description`,
    argument: {
      type: argType,
    },
  } as GlobalCommand;
}

describe("DefaultArgumentPrompterService tests", () => {
  test("promptEnabled=false returns original parseResult", async () => {
    const prompter = new MockPrompterService();
    prompter.promptEnabled = false;
    const service = new DefaultArgumentPrompterService(prompter);

    const command = makeSubCommand("test", [
      {
        name: "foo",
        description: "foo option",
        type: ValueTypeName.STRING,
        isOptional: false,
      },
    ]);

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: {},
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "foo",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result).toBe(parseResult);
  });

  test("non-MISSING_VALUE invalidArguments returns original parseResult", async () => {
    const prompter = new MockPrompterService();
    const service = new DefaultArgumentPrompterService(prompter);

    const command = makeSubCommand("test");
    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: {},
      invalidArguments: [
        {
          reason: InvalidArgumentReason.INCORRECT_VALUE_TYPE,
          name: "foo",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result).toBe(parseResult);
  });

  test("empty invalidArguments returns original parseResult", async () => {
    const prompter = new MockPrompterService();
    const service = new DefaultArgumentPrompterService(prompter);

    const command = makeSubCommand("test");
    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: {},
      invalidArguments: [],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result).toBe(parseResult);
  });

  test("missing STRING option prompts TEXT", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("foo", "bar");
    const service = new DefaultArgumentPrompterService(prompter);

    const command = makeSubCommand("test", [
      {
        name: "foo",
        description: "foo option",
        type: ValueTypeName.STRING,
        isOptional: false,
      },
    ]);

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: {},
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "foo",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result.invalidArguments.length).toEqual(0);
    expect(
      (result.populatedArgumentValues as Record<string, unknown>)["foo"],
    ).toEqual("bar");
  });

  test("missing BOOLEAN option prompts TOGGLE", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("flag", true);
    const service = new DefaultArgumentPrompterService(prompter);

    const command = makeSubCommand("test", [
      {
        name: "flag",
        description: "flag option",
        type: ValueTypeName.BOOLEAN,
        isOptional: false,
      },
    ]);

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: {},
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "flag",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result.invalidArguments.length).toEqual(0);
    expect(
      (result.populatedArgumentValues as Record<string, unknown>)["flag"],
    ).toEqual(true);
  });

  test("missing option with allowableValues prompts SINGLE_SELECT", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("color", "blue");
    const service = new DefaultArgumentPrompterService(prompter);

    const command = makeSubCommand("test", [
      {
        name: "color",
        description: "color option",
        type: ValueTypeName.STRING,
        isOptional: false,
        allowableValues: ["red", "blue", "green"],
      },
    ]);

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: {},
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "color",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result.invalidArguments.length).toEqual(0);
    expect(
      (result.populatedArgumentValues as Record<string, unknown>)["color"],
    ).toEqual("blue");
  });

  test("missing INTEGER option coerces string to number", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("count", "42");
    const service = new DefaultArgumentPrompterService(prompter);

    const command = makeSubCommand("test", [
      {
        name: "count",
        description: "count option",
        type: ValueTypeName.INTEGER,
        isOptional: false,
      },
    ]);

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: {},
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "count",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result.invalidArguments.length).toEqual(0);
    expect(
      (result.populatedArgumentValues as Record<string, unknown>)["count"],
    ).toEqual(42);
  });

  test("SubCommand with multiple missing values prompts for each", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("name", "Alice");
    prompter.addResponse("age", "30");
    const service = new DefaultArgumentPrompterService(prompter);

    const command = makeSubCommand("test", [
      {
        name: "name",
        description: "name option",
        type: ValueTypeName.STRING,
        isOptional: false,
      },
      {
        name: "age",
        description: "age option",
        type: ValueTypeName.INTEGER,
        isOptional: false,
      },
    ]);

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: {},
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "name",
        },
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "age",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result.invalidArguments.length).toEqual(0);
    const values = result.populatedArgumentValues as Record<string, unknown>;
    expect(values["name"]).toEqual("Alice");
    expect(values["age"]).toEqual(30);
  });

  test("GlobalCommand with missing argument prompts and returns value", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("myglob", "hello");
    const service = new DefaultArgumentPrompterService(prompter);

    const command = makeGlobalCommand("myglob");

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: undefined,
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "myglob",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result.invalidArguments.length).toEqual(0);
    expect(result.populatedArgumentValues).toEqual("hello");
  });

  test("GlobalCommand with no argument returns original parseResult", async () => {
    const prompter = new MockPrompterService();
    const service = new DefaultArgumentPrompterService(prompter);

    // GlobalCommand with no argument property
    const command = {
      name: "noarg",
      description: "no arg command",
    } as GlobalCommand;

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: undefined,
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "noarg",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result).toBe(parseResult);
  });

  test("GlobalCommand with INTEGER argument coerces value", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("count", "99");
    const service = new DefaultArgumentPrompterService(prompter);

    const command = makeGlobalCommand("count", ValueTypeName.INTEGER);

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: undefined,
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "count",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result.invalidArguments.length).toEqual(0);
    expect(result.populatedArgumentValues).toEqual(99);
  });

  test("SubCommand with complex option prompts for nested properties", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("addr.street", "123 Main St");
    prompter.addResponse("addr.city", "Springfield");
    const service = new DefaultArgumentPrompterService(prompter);

    const complexOption: ComplexOption = {
      name: "addr",
      description: "address",
      type: ComplexValueTypeName.COMPLEX,
      properties: [
        {
          name: "street",
          description: "street name",
          type: ValueTypeName.STRING,
          isOptional: false,
        },
        {
          name: "city",
          description: "city name",
          type: ValueTypeName.STRING,
          isOptional: false,
        },
      ],
    };

    const command = makeSubCommand("test", [
      complexOption as unknown as SubCommand["options"][number],
    ]);

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: {},
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "addr",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result.invalidArguments.length).toEqual(0);
    const values = result.populatedArgumentValues as Record<string, unknown>;
    const addr = values["addr"] as Record<string, unknown>;
    expect(addr["street"]).toEqual("123 Main St");
    expect(addr["city"]).toEqual("Springfield");
  });

  test("SubCommand with complex option prompts optional properties with defaults", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("addr.street", "123 Main St");
    prompter.addResponse("addr.zip", "00000");
    const service = new DefaultArgumentPrompterService(prompter);

    const complexOption: ComplexOption = {
      name: "addr",
      description: "address",
      type: ComplexValueTypeName.COMPLEX,
      properties: [
        {
          name: "street",
          description: "street name",
          type: ValueTypeName.STRING,
          isOptional: false,
        },
        {
          name: "zip",
          description: "zip code",
          type: ValueTypeName.STRING,
          isOptional: true,
          defaultValue: "00000",
        },
      ],
    };

    const command = makeSubCommand("test", [
      complexOption as unknown as SubCommand["options"][number],
    ]);

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: {},
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "addr",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result.invalidArguments.length).toEqual(0);
    const values = result.populatedArgumentValues as Record<string, unknown>;
    const addr = values["addr"] as Record<string, unknown>;
    expect(addr["street"]).toEqual("123 Main St");
    expect(addr["zip"]).toEqual("00000");
    const zipPrompt = prompter.prompts.find((p) => p.name === "addr.zip")!;
    expect(zipPrompt.defaultOption).toEqual({
      displayValue: "00000",
      returnedValue: "00000",
    });
    expect(zipPrompt.description).toBeUndefined();
  });

  function locationParseResult(complexOption: ComplexOption): ParseResult {
    return {
      command: makeSubCommand("test", [
        complexOption as unknown as SubCommand["options"][number],
      ]),
      populatedArgumentValues: {},
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: complexOption.name,
        },
      ],
      unusedArgs: [],
    };
  }

  const fileLocation: ComplexOption = {
    name: "location",
    description: "location",
    type: ComplexValueTypeName.COMPLEX,
    properties: [
      {
        name: "protocol",
        description: "protocol",
        type: ValueTypeName.STRING,
        allowableValues: ["file"],
      },
      {
        name: "file",
        description: "file fields",
        type: ComplexValueTypeName.COMPLEX,
        isOptional: true,
        properties: [
          { name: "path", description: "path", type: ValueTypeName.STRING },
          {
            name: "filename",
            description: "filename",
            type: ValueTypeName.STRING,
            isOptional: true,
          },
          {
            name: "pattern",
            description: "pattern",
            type: ValueTypeName.STRING,
            isOptional: true,
          },
          {
            name: "mode",
            description: "mode",
            type: ValueTypeName.STRING,
            isOptional: true,
            allowableValues: ["a", "b"],
          },
          {
            name: "depth",
            description: "depth",
            type: ValueTypeName.INTEGER,
            isOptional: true,
          },
        ],
      },
    ],
  };

  test("SubCommand with complex option leaves skipped optional properties unset", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("location.protocol", "file");
    prompter.addResponse("location.file_specify", true);
    prompter.addResponse("location.file.path", "/data");
    prompter.addResponse("location.file.filename", "a.txt");
    prompter.addResponse("location.file.pattern", "");
    prompter.addResponse("location.file.mode", "");
    prompter.addResponse("location.file.depth", "");
    const service = new DefaultArgumentPrompterService(prompter);

    const result = await service.promptForMissingArguments(
      locationParseResult(fileLocation),
    );
    expect(result.invalidArguments.length).toEqual(0);
    expect(
      (result.populatedArgumentValues as Record<string, unknown>)["location"],
    ).toEqual({
      protocol: "file",
      file: { path: "/data", filename: "a.txt" },
    });
  });

  test("SubCommand with complex option makes optional property prompts skippable", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("location.protocol", "file");
    prompter.addResponse("location.file_specify", true);
    prompter.addResponse("location.file.path", "/data");
    prompter.addResponse("location.file.filename", "");
    prompter.addResponse("location.file.pattern", "*.txt");
    prompter.addResponse("location.file.mode", "b");
    prompter.addResponse("location.file.depth", "2");
    const service = new DefaultArgumentPrompterService(prompter);

    const result = await service.promptForMissingArguments(
      locationParseResult(fileLocation),
    );
    expect(
      (result.populatedArgumentValues as Record<string, unknown>)["location"],
    ).toEqual({
      protocol: "file",
      file: { path: "/data", pattern: "*.txt", mode: "b", depth: 2 },
    });

    const byName = new Map(prompter.prompts.map((p) => [p.name, p]));
    expect(byName.get("location.file_specify")!.type).toEqual(
      PromptType.ACKNOWLEDGE,
    );
    expect(byName.get("location.file.path")!.defaultOption).toBeUndefined();
    expect(
      byName.get("location.file.filename")!.defaultOption?.returnedValue,
    ).toEqual("");
    const mode = byName.get("location.file.mode")!;
    expect(mode.defaultOption?.returnedValue).toEqual("");
    expect(mode.options.map((o) => o.returnedValue)).toEqual(["", "a", "b"]);
  });

  test("SubCommand with complex option omits a declined optional nested option", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("location.protocol", "file");
    prompter.addResponse("location.file_specify", false);
    const service = new DefaultArgumentPrompterService(prompter);

    const result = await service.promptForMissingArguments(
      locationParseResult(fileLocation),
    );
    expect(
      (result.populatedArgumentValues as Record<string, unknown>)["location"],
    ).toEqual({
      protocol: "file",
    });
    expect(prompter.prompts.map((p) => p.name)).toEqual([
      "location.protocol",
      "location.file_specify",
    ]);
  });

  test("SubCommand with array option prompts for multiple values", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("tags", "alpha");
    prompter.addResponse("tags_more", true);
    const service = new DefaultArgumentPrompterService(prompter);

    // Override prompt to return different values on successive calls
    let callCount = 0;
    const responses: Array<{ name: string; value: unknown }> = [
      { name: "tags", value: "alpha" },
      { name: "tags_more", value: true },
      { name: "tags", value: "beta" },
      { name: "tags_more", value: false },
    ];
    prompter.prompt = () => {
      const resp = responses[callCount]!;
      callCount++;
      return Promise.resolve(resp as PromptResult);
    };

    const command = makeSubCommand("test", [
      {
        name: "tags",
        description: "tags list",
        type: ValueTypeName.STRING,
        isOptional: false,
        isArray: true,
      },
    ]);

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: {},
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "tags",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result.invalidArguments.length).toEqual(0);
    const values = result.populatedArgumentValues as Record<string, unknown>;
    expect(values["tags"]).toEqual(["alpha", "beta"]);
  });

  test("SubCommand with missing positional prompts for value", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("file", "/tmp/data.txt");
    const service = new DefaultArgumentPrompterService(prompter);

    const command = makeSubCommand(
      "test",
      [],
      [
        {
          name: "file",
          description: "file path",
          type: ValueTypeName.STRING,
        },
      ],
    );

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: {},
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "file",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result.invalidArguments.length).toEqual(0);
    const values = result.populatedArgumentValues as Record<string, unknown>;
    expect(values["file"]).toEqual("/tmp/data.txt");
  });

  test("SubCommand with unknown argument name pushes to remainingInvalid", async () => {
    const prompter = new MockPrompterService();
    const service = new DefaultArgumentPrompterService(prompter);

    const command = makeSubCommand("test", [
      {
        name: "known",
        description: "known option",
        type: ValueTypeName.STRING,
        isOptional: false,
      },
    ]);

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: {},
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "unknown_arg",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result.invalidArguments.length).toEqual(1);
    expect(result.invalidArguments[0]!.name).toEqual("unknown_arg");
  });

  test("SubCommand with invalid name=undefined pushes to remainingInvalid", async () => {
    const prompter = new MockPrompterService();
    const service = new DefaultArgumentPrompterService(prompter);

    const command = makeSubCommand("test");

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: {},
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result.invalidArguments.length).toEqual(1);
  });

  test("NUMBER type coerces string to float", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("ratio", "3.14");
    const service = new DefaultArgumentPrompterService(prompter);

    const command = makeSubCommand("test", [
      {
        name: "ratio",
        description: "ratio option",
        type: ValueTypeName.NUMBER,
        isOptional: false,
      },
    ]);

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: {},
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "ratio",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result.invalidArguments.length).toEqual(0);
    const values = result.populatedArgumentValues as Record<string, unknown>;
    expect(values["ratio"]).toBeCloseTo(3.14);
  });

  test("BOOLEAN type coerces string 'true' to boolean true", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("enabled", "true");
    const service = new DefaultArgumentPrompterService(prompter);

    const command = makeSubCommand("test", [
      {
        name: "enabled",
        description: "enabled option",
        type: ValueTypeName.BOOLEAN,
        isOptional: false,
      },
    ]);

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: {},
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "enabled",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result.invalidArguments.length).toEqual(0);
    const values = result.populatedArgumentValues as Record<string, unknown>;
    expect(values["enabled"]).toEqual(true);
  });

  test("prompt error returns original parseResult", async () => {
    const prompter = new MockPrompterService();
    const service = new DefaultArgumentPrompterService(prompter);

    // No mock responses added, so prompt will reject
    const command = makeGlobalCommand("failing");

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: undefined,
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "failing",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result).toBe(parseResult);
  });

  test("vararg positional triggers array prompting", async () => {
    const prompter = new MockPrompterService();
    const service = new DefaultArgumentPrompterService(prompter);

    let callCount = 0;
    const responses: Array<{ name: string; value: unknown }> = [
      { name: "files", value: "a.txt" },
      { name: "files_more", value: false },
    ];
    prompter.prompt = () => {
      const resp = responses[callCount]!;
      callCount++;
      return Promise.resolve(resp as PromptResult);
    };

    const command = makeSubCommand(
      "test",
      [],
      [
        {
          name: "files",
          description: "file paths",
          type: ValueTypeName.STRING,
          isVarargMultiple: true,
        },
      ],
    );

    const parseResult: ParseResult = {
      command,
      populatedArgumentValues: {},
      invalidArguments: [
        {
          reason: InvalidArgumentReason.MISSING_VALUE,
          name: "files",
        },
      ],
      unusedArgs: [],
    };

    const result = await service.promptForMissingArguments(parseResult);
    expect(result.invalidArguments.length).toEqual(0);
    const values = result.populatedArgumentValues as Record<string, unknown>;
    expect(values["files"]).toEqual(["a.txt"]);
  });

  test("promptForArguments returns prompted values only, converted to native types", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("count", "3");
    prompter.addResponse("flag", true);
    const service = new DefaultArgumentPrompterService(prompter);

    const result = await service.promptForArguments(
      [
        { name: "count", type: ValueTypeName.INTEGER },
        { name: "flag", type: ValueTypeName.BOOLEAN },
        { name: "given", type: ValueTypeName.STRING },
      ],
      { given: "already" },
    );
    expect(result).toEqual({ count: 3, flag: true });
  });

  test("promptForArguments returns undefined when prompting is disabled", async () => {
    const prompter = new MockPrompterService();
    prompter.promptEnabled = false;
    const service = new DefaultArgumentPrompterService(prompter);
    expect(
      await service.promptForArguments([
        { name: "count", type: ValueTypeName.INTEGER },
      ]),
    ).toBeUndefined();
  });

  test("promptForArguments validators see existing and previously prompted values", async () => {
    const prompts: Array<Prompt> = [];
    const prompter = new MockPrompterService();
    const originalPrompt = prompter.prompt.bind(prompter);
    prompter.prompt = (p: Prompt) => {
      prompts.push(p);
      if (p.name === "second") {
        expect(p.options[0]!.validate!("two")).toBeUndefined();
      }
      return originalPrompt(p);
    };
    prompter.addResponse("first", "one");
    prompter.addResponse("second", "two");
    const service = new DefaultArgumentPrompterService(prompter);

    const contexts: Array<unknown> = [];
    await service.promptForArguments(
      [
        { name: "first", type: ValueTypeName.STRING },
        {
          name: "second",
          type: ValueTypeName.STRING,
          validate: (_value, ctx) => {
            contexts.push({
              path: ctx.path,
              values: { ...(ctx.values as object) },
            });
            return undefined;
          },
        },
      ],
      { existing: "e" },
    );
    expect(prompts.map((p) => p.name)).toEqual(["first", "second"]);
    expect(contexts).toEqual([
      { path: "second", values: { existing: "e", first: "one" } },
    ]);
  });

  const shape: ComplexOption = {
    name: "shape",
    description: "shape",
    type: ComplexValueTypeName.COMPLEX,
    discriminator: "kind",
    properties: [
      {
        name: "colour",
        description: "colour",
        type: ValueTypeName.STRING,
        isOptional: true,
      },
      {
        name: "circle",
        description: "radius",
        type: ValueTypeName.NUMBER,
        isOptional: true,
      },
      {
        name: "rectangle",
        description: "rectangle",
        type: ComplexValueTypeName.COMPLEX,
        isOptional: true,
        properties: [
          { name: "width", description: "width", type: ValueTypeName.NUMBER },
          { name: "height", description: "height", type: ValueTypeName.NUMBER },
          {
            name: "label",
            description: "label",
            type: ValueTypeName.STRING,
            isOptional: true,
            defaultValue: "box",
          },
        ],
      },
      {
        name: "kind",
        description: "kind",
        type: ValueTypeName.STRING,
        allowableValues: ["circle", "rectangle"],
      },
    ],
  };

  test("Discriminated option prompts the discriminator first and then only a simple group", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("shape.kind", "circle");
    prompter.addResponse("shape.circle", "2.5");
    prompter.addResponse("shape.colour", "");
    const service = new DefaultArgumentPrompterService(prompter);

    const result = await service.promptForMissingArguments(
      locationParseResult(shape),
    );
    expect(result.invalidArguments.length).toEqual(0);
    expect(
      (result.populatedArgumentValues as Record<string, unknown>)["shape"],
    ).toEqual({
      kind: "circle",
      circle: 2.5,
    });
    expect(prompter.prompts.map((p) => p.name)).toEqual([
      "shape.kind",
      "shape.circle",
      "shape.colour",
    ]);
    expect(prompter.prompts[0]!.type).toEqual(PromptType.SINGLE_SELECT);
    expect(prompter.prompts[1]!.defaultOption).toBeUndefined();
  });

  test("Discriminated option prompts a complex group without a Specify question", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("shape.kind", "rectangle");
    prompter.addResponse("shape.rectangle.width", "3");
    prompter.addResponse("shape.rectangle.height", "4");
    prompter.addResponse("shape.rectangle.label", "box");
    prompter.addResponse("shape.colour", "red");
    const service = new DefaultArgumentPrompterService(prompter);

    const result = await service.promptForMissingArguments(
      locationParseResult(shape),
    );
    expect(
      (result.populatedArgumentValues as Record<string, unknown>)["shape"],
    ).toEqual({
      kind: "rectangle",
      rectangle: { width: 3, height: 4, label: "box" },
      colour: "red",
    });
    expect(prompter.prompts.map((p) => p.name)).toEqual([
      "shape.kind",
      "shape.rectangle.width",
      "shape.rectangle.height",
      "shape.rectangle.label",
      "shape.colour",
    ]);
    expect(
      prompter.prompts.some((p) => p.promptText.startsWith("Specify")),
    ).toBe(false);
    expect(prompter.prompts[3]!.defaultOption).toEqual({
      displayValue: "box",
      returnedValue: "box",
    });
  });

  test("Discriminated option asks the discriminator even with one allowable value", async () => {
    const prompter = new MockPrompterService();
    prompter.addResponse("shape.kind", "circle");
    prompter.addResponse("shape.circle", "1");
    prompter.addResponse("shape.colour", "");
    const service = new DefaultArgumentPrompterService(prompter);
    const single: ComplexOption = {
      ...shape,
      properties: shape.properties.map((p) =>
        p.name === "kind" ? { ...p, allowableValues: ["circle"] } : p,
      ),
    };

    await service.promptForMissingArguments(locationParseResult(single));
    expect(prompter.prompts[0]!.name).toEqual("shape.kind");
    expect(prompter.prompts[0]!.options.map((o) => o.returnedValue)).toEqual([
      "circle",
    ]);
  });

  test("Discriminated option with no allowable values asks nothing", async () => {
    const prompter = new MockPrompterService();
    const service = new DefaultArgumentPrompterService(prompter);
    const empty: ComplexOption = {
      ...shape,
      properties: shape.properties.map((p) =>
        p.name === "kind" ? { ...p, allowableValues: [] } : p,
      ),
    };

    const result = await service.promptForMissingArguments(
      locationParseResult(empty),
    );
    expect(prompter.prompts.length).toEqual(0);
    expect(
      (result.populatedArgumentValues as Record<string, unknown>)["shape"],
    ).toEqual({});
  });
});
