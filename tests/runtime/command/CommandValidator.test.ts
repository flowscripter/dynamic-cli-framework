import { describe, expect, test } from "bun:test";
import { getCLIConfig } from "../../fixtures/CLIConfig.ts";
import CommandValidator from "../../../src/runtime/command/CommandValidator.ts";
import {
  getGlobalCommandWithShortAlias,
  getGroupCommand,
  getSubCommandWithComplexOptions,
} from "../../fixtures/Command.ts";
import type { ComplexOption } from "@flowscripter/dynamic-cli-framework-api";
import {
  ValueTypeName,
  ComplexValueTypeName,
} from "@flowscripter/dynamic-cli-framework-api";
import type { Option } from "@flowscripter/dynamic-cli-framework-api";
import type { Positional } from "@flowscripter/dynamic-cli-framework-api";
import type { SubCommand } from "@flowscripter/dynamic-cli-framework-api";

function getSubCommand(
  name: string,
  options: ReadonlyArray<Option | ComplexOption>,
  positionals: ReadonlyArray<Positional>,
  enableConfiguration = false,
): SubCommand {
  return {
    name,
    options,
    positionals,
    enableConfiguration,
    execute: async (): Promise<void> => {},
  };
}
describe("CommandValidator tests", () => {
  test("SubCommand validation fails due to duplicate argument names", () => {
    let command = getSubCommand(
      "command",
      [
        {
          name: "foo",
          type: ValueTypeName.STRING,
        },
        {
          name: "foo",
          type: ValueTypeName.STRING,
        },
      ],
      [],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();

    command = getSubCommand(
      "command",
      [
        {
          name: "foo",
          type: ValueTypeName.STRING,
        },
      ],
      [
        {
          name: "foo",
          type: ValueTypeName.STRING,
        },
      ],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
    command = getSubCommand(
      "command",
      [],
      [
        {
          name: "foo",
          type: ValueTypeName.STRING,
        },
        {
          name: "foo",
          type: ValueTypeName.STRING,
        },
      ],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
  });

  test("SubCommand validation fails due to duplicate argument names or short aliases", () => {
    let command = getSubCommand(
      "command",
      [
        {
          name: "f",
          type: ValueTypeName.STRING,
        },
        {
          name: "foo",
          shortAlias: "f",
          type: ValueTypeName.STRING,
        },
      ],
      [],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
    command = getSubCommand(
      "command",
      [
        {
          name: "foo1",
          shortAlias: "f",
          type: ValueTypeName.STRING,
        },
        {
          name: "foo2",
          shortAlias: "f",
          type: ValueTypeName.STRING,
        },
      ],
      [],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
  });

  test("SubCommand validation fails due to boolean argument type not supporting allowable values", () => {
    const command = getSubCommand(
      "command",
      [
        {
          name: "foo",
          type: ValueTypeName.BOOLEAN,
          allowableValues: ["goo"],
        },
      ],
      [],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
  });

  test("SubCommand validation fails due to boolean argument type not supporting case sensitivity", () => {
    const command = getSubCommand(
      "command",
      [
        {
          name: "foo",
          type: ValueTypeName.BOOLEAN,
          isCaseInsensitive: true,
        },
      ],
      [],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
  });

  test("SubCommand validation fails due to number argument type not supporting case insensitivity", () => {
    const command = getSubCommand(
      "command",
      [
        {
          name: "foo",
          type: ValueTypeName.NUMBER,
          isCaseInsensitive: false,
        },
      ],
      [],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
  });

  test("SubCommand validation fails due to string argument type not supporting value range", () => {
    const command = getSubCommand(
      "command",
      [
        {
          name: "foo",
          type: ValueTypeName.STRING,
          minValueInclusive: 1,
        },
      ],
      [],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
  });

  test("SubCommand validation fails due to number argument type not supporting value range and allowable values", () => {
    const command = getSubCommand(
      "command",
      [
        {
          name: "foo",
          type: ValueTypeName.NUMBER,
          allowableValues: [1],
          minValueInclusive: 1,
        },
      ],
      [],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
  });

  test(
    "SubCommand validation fails due to option default value" +
      " not matching any values specified in argument valid values",
    () => {
      const command = getSubCommand(
        "command",
        [
          {
            name: "foo",
            type: ValueTypeName.STRING,
            defaultValue: "bar",
            allowableValues: ["goo"],
          },
        ],
        [],
      );

      expect(() =>
        new CommandValidator(getCLIConfig()).validate(command),
      ).toThrow();
    },
  );

  test(
    "SubCommand validation fails due to option default value" +
      " not matching any values specified in argument valid values with case sensitivity",
    () => {
      const command = getSubCommand(
        "command",
        [
          {
            name: "foo",
            type: ValueTypeName.STRING,
            defaultValue: "bar",
            allowableValues: ["BAR"],
          },
        ],
        [],
      );

      expect(() =>
        new CommandValidator(getCLIConfig()).validate(command),
      ).toThrow();
    },
  );

  test(
    "SubCommand validation successed with option default value" +
      " matching value specified in argument valid values with case insensitivity",
    () => {
      const command = getSubCommand(
        "command",
        [
          {
            name: "foo",
            type: ValueTypeName.STRING,
            defaultValue: "bar",
            allowableValues: ["BAR"],
            isCaseInsensitive: true,
          },
        ],
        [],
      );

      new CommandValidator(getCLIConfig()).validate(command);
    },
  );

  test(
    "SubCommand validation fails due to the type of option defaultValue" +
      " not matching the type specified in argument type",
    () => {
      const command = getSubCommand(
        "command",
        [
          {
            name: "foo",
            defaultValue: "bar",
            type: ValueTypeName.BOOLEAN,
          },
        ],
        [],
      );

      expect(() =>
        new CommandValidator(getCLIConfig()).validate(command),
      ).toThrow();
    },
  );

  test(
    "SubCommand validation fails due to option defaultValue" +
      " being an array and option does not support array",
    () => {
      const command = getSubCommand(
        "command",
        [
          {
            name: "foo",
            defaultValue: ["bar1", "bar2"],
            type: ValueTypeName.STRING,
          },
        ],
        [],
      );

      expect(() =>
        new CommandValidator(getCLIConfig()).validate(command),
      ).toThrow();
    },
  );

  test(
    "SubCommand validation fails due to the type of values in argument" +
      " allowableValues not matching the type specified in argument type",
    () => {
      const command = getSubCommand(
        "command",
        [
          {
            name: "foo",
            defaultValue: "bar",
            allowableValues: [1],
            type: ValueTypeName.STRING,
          },
        ],
        [],
      );

      expect(() =>
        new CommandValidator(getCLIConfig()).validate(command),
      ).toThrow();
    },
  );

  test("SubCommand validation fails due to invalid command name", () => {
    const command = getSubCommand(
      "command",
      [
        {
          name: "-foo",
          type: ValueTypeName.STRING,
        },
      ],
      [],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
  });

  test("SubCommand validation fails due to invalid command short alias", () => {
    const command = getSubCommand(
      "command",
      [
        {
          name: "foo",
          shortAlias: "foo",
          type: ValueTypeName.STRING,
        },
      ],
      [],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
  });

  test("SubCommand validation fails due to non-last positional being varargs", () => {
    let command = getSubCommand(
      "command",
      [],
      [
        {
          name: "foo",
          isVarargMultiple: true,
          type: ValueTypeName.STRING,
        },
        {
          name: "goo",
          type: ValueTypeName.STRING,
        },
      ],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
    command = getSubCommand(
      "command",
      [],
      [
        {
          name: "foo",
          isVarargOptional: true,
          type: ValueTypeName.STRING,
        },
        {
          name: "goo",
          type: ValueTypeName.STRING,
        },
      ],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
  });

  test("SubCommand validation fails due to more than one positional being varargs", () => {
    let command = getSubCommand(
      "command",
      [],
      [
        {
          name: "foo",
          isVarargMultiple: true,
          type: ValueTypeName.STRING,
        },
        {
          name: "goo",
          isVarargMultiple: true,
          type: ValueTypeName.STRING,
        },
      ],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
    command = getSubCommand(
      "command",
      [],
      [
        {
          name: "foo",
          isVarargOptional: true,
          type: ValueTypeName.STRING,
        },
        {
          name: "goo",
          isVarargOptional: true,
          type: ValueTypeName.STRING,
        },
      ],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
    command = getSubCommand(
      "command",
      [],
      [
        {
          name: "foo",
          isVarargOptional: true,
          type: ValueTypeName.STRING,
        },
        {
          name: "goo",
          isVarargMultiple: true,
          type: ValueTypeName.STRING,
        },
      ],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
    command = getSubCommand(
      "command",
      [],
      [
        {
          name: "foo",
          isVarargMultiple: true,
          type: ValueTypeName.STRING,
        },
        {
          name: "goo",
          isVarargOptional: true,
          type: ValueTypeName.STRING,
        },
      ],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
  });

  test("SubCommand validation succeeds", () => {
    const command = getSubCommand(
      "command",
      [
        {
          name: "foo",
          defaultValue: "bar",
          allowableValues: ["bar", "gar"],
          shortAlias: "f",
          type: ValueTypeName.STRING,
        },
      ],
      [
        {
          name: "boo",
          type: ValueTypeName.NUMBER,
          isVarargMultiple: true,
          allowableValues: [1, 2],
        },
      ],
    );

    new CommandValidator(getCLIConfig()).validate(command);
  });

  test("SubCommand validation fails due to complex default value failing a nested validator", () => {
    const command = getSubCommand(
      "command",
      [
        {
          name: "opt",
          type: ComplexValueTypeName.COMPLEX,
          defaultValue: { sub: { field: "bad" } },
          properties: [
            {
              name: "sub",
              type: ComplexValueTypeName.COMPLEX,
              properties: [
                {
                  name: "field",
                  type: ValueTypeName.STRING,
                  validate: (value) =>
                    value === "bad" ? "no bad values" : undefined,
                },
              ],
            },
          ],
        },
      ],
      [],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow(
      "Illegal default value for option: 'opt' => 'bad' (custom validation: no bad values)",
    );
  });

  test(
    "GlobalCommand validation fails due to the default value" +
      " not matching any values specified in argument valid values",
    () => {
      const command = getGlobalCommandWithShortAlias("command", "c", {
        type: ValueTypeName.STRING,
        defaultValue: "bar",
        allowableValues: ["goo"],
      });

      expect(() =>
        new CommandValidator(getCLIConfig()).validate(command),
      ).toThrow();
    },
  );

  test(
    "GlobalCommand validation fails due to the type of defaultValue" +
      " not matching the type specified in global argument type",
    () => {
      const command = getGlobalCommandWithShortAlias("command", "c", {
        type: ValueTypeName.BOOLEAN,
        defaultValue: "bar",
      });

      expect(() =>
        new CommandValidator(getCLIConfig()).validate(command),
      ).toThrow();
    },
  );

  test(
    "GlobalCommand validation fails due to the type of values in argument" +
      " allowableValues not matching the type specified in argument type",
    () => {
      const command = getGlobalCommandWithShortAlias("command", "c", {
        defaultValue: "bar",
        allowableValues: [1],
        type: ValueTypeName.STRING,
      });

      expect(() =>
        new CommandValidator(getCLIConfig()).validate(command),
      ).toThrow();
    },
  );

  test("GlobalCommand validation fails due to invalid command name", () => {
    const command = getGlobalCommandWithShortAlias("-command", "c", {
      type: ValueTypeName.STRING,
    });

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
  });

  test("GlobalCommand validation fails due to invalid command short alias", () => {
    const command = getGlobalCommandWithShortAlias("command", "command", {
      type: ValueTypeName.STRING,
    });

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
  });

  test("GlobalCommand validation succeeds with global argument", () => {
    const command = getGlobalCommandWithShortAlias("command", "c", {
      defaultValue: "bar",
      allowableValues: ["bar", "gar"],
      type: ValueTypeName.STRING,
    });

    new CommandValidator(getCLIConfig()).validate(command);
  });

  test("GlobalCommand validation succeeds without global argument", () => {
    const command = getGlobalCommandWithShortAlias("command", "c");

    new CommandValidator(getCLIConfig()).validate(command);
  });

  test("GrouoCommand validation fails due to name and member duplicate names", () => {
    const command = getGroupCommand("command", [
      getSubCommand("command", [], []),
    ]);

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
  });

  test("GrouoCommand validation fails due to duplicate member command names", () => {
    const command = getGroupCommand("group", [
      getSubCommand("command", [], []),
      getSubCommand("command", [], []),
    ]);

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
  });

  test("GrouoCommand validation fails due to invalid command name", () => {
    const command = getGroupCommand("-group", [
      getSubCommand("command", [], []),
    ]);

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
  });

  test("GroupCommand validation succeeds", () => {
    const command = getGroupCommand("group", [
      getSubCommand("command1", [], []),
      getSubCommand(
        "command2",
        [
          {
            name: "foo",
            defaultValue: "bar",
            allowableValues: ["bar", "gar"],
            shortAlias: "f",
            type: ValueTypeName.STRING,
          },
        ],
        [
          {
            name: "boo",
            type: ValueTypeName.NUMBER,
            isVarargMultiple: true,
            allowableValues: [1, 2],
          },
        ],
      ),
    ]);

    new CommandValidator(getCLIConfig()).validate(command);
  });

  test("SubCommand validation succeeds", () => {
    new CommandValidator(getCLIConfig()).validate(
      getSubCommandWithComplexOptions(true),
    );
  });

  test("SubCommand validation fails due to nested duplicate property paths", () => {
    const command = getSubCommand(
      "command",
      [
        {
          name: "alpha",
          shortAlias: "a",
          type: ComplexValueTypeName.COMPLEX,
          isArray: true,
          properties: [
            {
              name: "beta",
              shortAlias: "b",
              type: ComplexValueTypeName.COMPLEX,
              isArray: true,
              properties: [
                {
                  name: "gamma",
                  shortAlias: "g",
                  type: ValueTypeName.STRING,
                },
              ],
            },
          ],
        },
        {
          name: "alpha",
          shortAlias: "a",
          type: ComplexValueTypeName.COMPLEX,
          isArray: true,
          properties: [
            {
              name: "beta",
              shortAlias: "b",
              type: ComplexValueTypeName.COMPLEX,
              isArray: true,
              properties: [
                {
                  name: "gamma",
                  shortAlias: "g",
                  type: ValueTypeName.STRING,
                },
              ],
            },
          ],
        },
      ],
      [],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
  });

  test("SubCommand validation fails due to duplicate argument names or short aliases in sibling nested properties", () => {
    const command = getSubCommand(
      "command",
      [
        {
          name: "alpha",
          shortAlias: "a",
          type: ComplexValueTypeName.COMPLEX,
          isArray: true,
          properties: [
            {
              name: "beta",
              shortAlias: "b",
              type: ComplexValueTypeName.COMPLEX,
              isArray: true,
              properties: [
                {
                  name: "gamma",
                  shortAlias: "g",
                  type: ValueTypeName.STRING,
                },
              ],
            },
          ],
        },
        {
          name: "a",
          type: ComplexValueTypeName.COMPLEX,
          isArray: true,
          properties: [
            {
              name: "b",
              type: ComplexValueTypeName.COMPLEX,
              isArray: true,
              properties: [
                {
                  name: "g",
                  type: ValueTypeName.STRING,
                },
              ],
            },
          ],
        },
      ],
      [],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
  });

  test(
    "SubCommand validation fails due to nested property option default value" +
      " not matching any values specified in argument valid values",
    () => {
      let command = getSubCommand(
        "command",
        [
          {
            name: "alpha",
            shortAlias: "a",
            type: ComplexValueTypeName.COMPLEX,
            isArray: true,
            properties: [
              {
                name: "beta",
                shortAlias: "b",
                type: ComplexValueTypeName.COMPLEX,
                isArray: true,
                properties: [
                  {
                    name: "gamma",
                    shortAlias: "g",
                    type: ValueTypeName.STRING,
                    allowableValues: ["foo"],
                    defaultValue: "bar",
                  },
                ],
              },
            ],
          },
        ],
        [],
      );

      expect(() =>
        new CommandValidator(getCLIConfig()).validate(command),
      ).toThrow();

      command = getSubCommand(
        "command",
        [
          {
            name: "alpha",
            shortAlias: "a",
            type: ComplexValueTypeName.COMPLEX,
            isArray: true,
            properties: [
              {
                name: "beta",
                shortAlias: "b",
                type: ComplexValueTypeName.COMPLEX,
                isArray: true,
                properties: [
                  {
                    name: "gamma",
                    shortAlias: "g",
                    type: ValueTypeName.STRING,
                    allowableValues: ["foo", "bar"],
                    defaultValue: "bar",
                  },
                ],
              },
            ],
          },
        ],
        [],
      );
      new CommandValidator(getCLIConfig()).validate(command);
    },
  );

  test(
    "SubCommand validation fails due to the type of nested property complex option defaultValue" +
      " not matching the type specified in argument type",
    () => {
      const command = getSubCommand(
        "command",
        [
          {
            name: "alpha",
            shortAlias: "a",
            type: ComplexValueTypeName.COMPLEX,
            isArray: true,
            properties: [
              {
                name: "beta",
                shortAlias: "b",
                type: ComplexValueTypeName.COMPLEX,
                isArray: true,
                properties: [
                  {
                    name: "gamma",
                    shortAlias: "g",
                    type: ValueTypeName.BOOLEAN,
                    defaultValue: 1,
                  },
                ],
              },
            ],
          },
        ],
        [],
      );

      expect(() =>
        new CommandValidator(getCLIConfig()).validate(command),
      ).toThrow();
    },
  );

  test(
    "SubCommand validation fails due to nested property complex option defaultValue" +
      " being an array and option does not support array",
    () => {
      const command = getSubCommand(
        "command",
        [
          {
            name: "alpha",
            shortAlias: "a",
            type: ComplexValueTypeName.COMPLEX,
            isArray: true,
            properties: [
              {
                name: "beta",
                shortAlias: "b",
                type: ComplexValueTypeName.COMPLEX,
                isArray: true,
                properties: [
                  {
                    name: "gamma",
                    shortAlias: "g",
                    type: ValueTypeName.STRING,
                    defaultValue: ["foo", "bar"],
                  },
                ],
              },
            ],
          },
        ],
        [],
      );

      expect(() =>
        new CommandValidator(getCLIConfig()).validate(command),
      ).toThrow();
    },
  );

  test(
    "SubCommand validation fails due to the type of nested property values in complex option" +
      " allowableValues not matching the type specified in argument type",
    () => {
      let command = getSubCommand(
        "command",
        [
          {
            name: "alpha",
            type: ComplexValueTypeName.COMPLEX,
            isArray: true,
            defaultValue: [
              {
                beta: 1,
              },
            ],
            properties: [
              {
                name: "beta",
                type: ComplexValueTypeName.COMPLEX,
                properties: [
                  {
                    name: "gamma",
                    type: ValueTypeName.BOOLEAN,
                  },
                ],
              },
            ],
          },
        ],
        [],
      );

      expect(() =>
        new CommandValidator(getCLIConfig()).validate(command),
      ).toThrow();

      command = getSubCommand(
        "command",
        [
          {
            name: "alpha",
            type: ComplexValueTypeName.COMPLEX,
            isArray: true,
            defaultValue: [
              {
                beta: {
                  gamma: 1,
                },
              },
            ],
            properties: [
              {
                name: "beta",
                type: ComplexValueTypeName.COMPLEX,
                properties: [
                  {
                    name: "gamma",
                    type: ValueTypeName.BOOLEAN,
                  },
                ],
              },
            ],
          },
        ],
        [],
      );

      expect(() =>
        new CommandValidator(getCLIConfig()).validate(command),
      ).toThrow();

      command = getSubCommand(
        "command",
        [
          {
            name: "alpha",
            type: ComplexValueTypeName.COMPLEX,
            isArray: true,
            defaultValue: [
              {
                beta: {
                  gamma: "foo",
                },
              },
            ],
            properties: [
              {
                name: "beta",
                type: ComplexValueTypeName.COMPLEX,
                properties: [
                  {
                    name: "gamma",
                    type: ValueTypeName.STRING,
                  },
                ],
              },
            ],
          },
        ],
        [],
      );

      new CommandValidator(getCLIConfig()).validate(command);
    },
  );

  test("SubCommand validation fails due to invalid complex option property name", () => {
    let command = getSubCommand(
      "command",
      [
        {
          name: "alpha",
          type: ComplexValueTypeName.COMPLEX,
          isArray: true,
          properties: [
            {
              name: "-beta",
              type: ComplexValueTypeName.COMPLEX,
              properties: [
                {
                  name: "gamma",
                  type: ValueTypeName.STRING,
                },
              ],
            },
          ],
        },
      ],
      [],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();
    command = getSubCommand(
      "command",
      [
        {
          name: "alpha",
          type: ComplexValueTypeName.COMPLEX,
          isArray: true,
          properties: [
            {
              name: "beta",
              type: ComplexValueTypeName.COMPLEX,
              properties: [
                {
                  name: "gamma",
                  type: ValueTypeName.STRING,
                },
              ],
            },
          ],
        },
      ],
      [],
    );

    new CommandValidator(getCLIConfig()).validate(command);
  });

  test("SubCommand validation fails due to invalid complex option property short alias", () => {
    let command = getSubCommand(
      "command",
      [
        {
          name: "alpha",
          type: ComplexValueTypeName.COMPLEX,
          isArray: true,
          properties: [
            {
              name: "beta",
              shortAlias: "-",
              type: ComplexValueTypeName.COMPLEX,
              properties: [
                {
                  name: "gamma",
                  type: ValueTypeName.STRING,
                },
              ],
            },
          ],
        },
      ],
      [],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrow();

    command = getSubCommand(
      "command",
      [
        {
          name: "alpha",
          type: ComplexValueTypeName.COMPLEX,
          isArray: true,
          properties: [
            {
              name: "beta",
              shortAlias: "b",
              type: ComplexValueTypeName.COMPLEX,
              properties: [
                {
                  name: "gamma",
                  type: ValueTypeName.STRING,
                },
              ],
            },
          ],
        },
      ],
      [],
    );

    new CommandValidator(getCLIConfig()).validate(command);
  });

  test("SubCommand validation fails due to custom configuration key when not enabled", () => {
    let command = getSubCommand(
      "command",
      [
        {
          name: "foo",
          type: ValueTypeName.STRING,
          configurationKey: "FOO_BAR",
        },
      ],
      [],
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrowError(
      "Command: 'command' enableConfiguration is false, but an argument defines a configurationKey: 'FOO_BAR'",
    );

    command = getSubCommand(
      "command",
      [
        {
          name: "foo",
          type: ValueTypeName.STRING,
          configurationKey: "FOO_BAR",
        },
      ],
      [],
      true,
    );

    new CommandValidator(getCLIConfig()).validate(command);
  });

  test("Group members with the same name in different groups do not share configuration keys", () => {
    const validator = new CommandValidator(getCLIConfig());
    const option = { name: "foo", type: ValueTypeName.STRING };
    validator.validate(
      getGroupCommand("a", [getSubCommand("list", [option], [], true)]),
    );
    validator.validate(
      getGroupCommand("b", [getSubCommand("list", [option], [], true)]),
    );

    expect(() =>
      validator.validate(getSubCommand("list", [option], [], true)),
    ).not.toThrow();
    expect(() =>
      validator.validate(
        getGroupCommand("a", [getSubCommand("list", [option], [], true)]),
      ),
    ).toThrowError(
      "Command: 'list' contains arguments with the same configuration key: 'FOO_A_LIST_FOO'",
    );
  });

  test("SubCommand validation fails due to duplicate custom configuration key", () => {
    let command = getSubCommand(
      "command",
      [
        {
          name: "foo1",
          type: ValueTypeName.STRING,
          configurationKey: "FOO_BAR",
        },
      ],
      [
        {
          name: "foo2",
          type: ValueTypeName.STRING,
          configurationKey: "FOO_BAR",
        },
      ],
      true,
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrowError(
      "Command: 'command' contains arguments with the same configuration key: 'FOO_BAR'",
    );

    command = getSubCommand(
      "command",
      [
        {
          name: "foo1",
          type: ValueTypeName.STRING,
          configurationKey: "FOO_BAR_1",
        },
      ],
      [
        {
          name: "foo2",
          type: ValueTypeName.STRING,
          configurationKey: "FOO_BAR_2",
        },
      ],
      true,
    );

    new CommandValidator(getCLIConfig()).validate(command);
  });

  test("SubCommand validation fails due to invalid configuration key", () => {
    let command = getSubCommand(
      "command",
      [
        {
          name: "foo1",
          type: ValueTypeName.STRING,
          configurationKey: "-FOO_BAR",
        },
      ],
      [],
      true,
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrowError("Illegal configuration key: '-FOO_BAR'");

    command = getSubCommand(
      "command",
      [
        {
          name: "foo1",
          type: ValueTypeName.STRING,
          configurationKey: "3_FOO_BAR_1",
        },
      ],
      [],
      true,
    );

    expect(() =>
      new CommandValidator(getCLIConfig()).validate(command),
    ).toThrowError("Illegal configuration key: '3_FOO_BAR_1'");
  });

  function getShape(
    discriminator: string,
    kind: Option | ComplexOption = {
      name: "kind",
      type: ValueTypeName.STRING,
      allowableValues: ["circle", "rectangle"],
    },
  ): ComplexOption {
    return {
      name: "shape",
      type: ComplexValueTypeName.COMPLEX,
      discriminator,
      properties: [
        kind,
        { name: "circle", type: ValueTypeName.NUMBER },
        {
          name: "rectangle",
          type: ComplexValueTypeName.COMPLEX,
          properties: [
            { name: "width", type: ValueTypeName.NUMBER },
            { name: "height", type: ValueTypeName.NUMBER },
          ],
        },
      ],
    };
  }

  function validateShape(shape: ComplexOption): void {
    new CommandValidator(getCLIConfig()).validate(
      getSubCommand("foo", [shape], []),
    );
  }

  test("Discriminated complex option with simple and complex groups is valid", () => {
    expect(() => validateShape(getShape("kind"))).not.toThrow();
  });

  test("Discriminated complex option with empty allowable values is valid", () => {
    expect(() =>
      validateShape(
        getShape("kind", {
          name: "kind",
          type: ValueTypeName.STRING,
          allowableValues: [],
        }),
      ),
    ).not.toThrow();
  });

  test("Discriminated complex option fails when the discriminator is not a property", () => {
    expect(() => validateShape(getShape("type"))).toThrow(
      "Discriminator: 'type' for complex option: 'shape' is not a property of the option",
    );
  });

  test("Discriminated complex option fails when the discriminator has no allowable values", () => {
    expect(() =>
      validateShape(
        getShape("kind", { name: "kind", type: ValueTypeName.STRING }),
      ),
    ).toThrow(
      "Discriminator: 'kind' for complex option: 'shape' has no allowable values",
    );
  });

  test("Discriminated complex option fails when the discriminator is complex", () => {
    expect(() =>
      validateShape(
        getShape("kind", {
          name: "kind",
          type: ComplexValueTypeName.COMPLEX,
          properties: [{ name: "x", type: ValueTypeName.STRING }],
        }),
      ),
    ).toThrow(
      "Discriminator: 'kind' for complex option: 'shape' is a complex option",
    );
  });

  test("Discriminated complex option fails when an allowable value names no property", () => {
    expect(() =>
      validateShape(
        getShape("kind", {
          name: "kind",
          type: ValueTypeName.STRING,
          allowableValues: ["circle", "triangle"],
        }),
      ),
    ).toThrow(
      "Discriminator: 'kind' for complex option: 'shape' has an allowable value: 'triangle' which is not a property of the option",
    );
  });

  test("Discriminated complex option fails when an allowable value names the discriminator", () => {
    expect(() =>
      validateShape(
        getShape("kind", {
          name: "kind",
          type: ValueTypeName.STRING,
          allowableValues: ["circle", "kind"],
        }),
      ),
    ).toThrow(
      "Discriminator: 'kind' for complex option: 'shape' has an allowable value naming the discriminator itself",
    );
  });
});
