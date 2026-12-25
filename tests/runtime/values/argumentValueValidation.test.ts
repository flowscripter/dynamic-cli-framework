import { describe, expect, test } from "bun:test";
import {
  getInvalidArgumentString,
  runCustomValidation,
  validateGlobalCommandArgumentValue as baseValidateGlobalCommandArgumentValue,
  validateOptionValue as baseValidateOptionValue,
  validatePositionalValue as baseValidatePositionalValue,
  type DeferredCustomValidation,
} from "../../../src/runtime/values/argumentValueValidation.ts";
import type { Command } from "@flowscripter/dynamic-cli-framework-api";
import {
  type InvalidArgument,
  InvalidArgumentReason,
} from "@flowscripter/dynamic-cli-framework-api";
import { getGlobalCommandWithShortAlias } from "../../fixtures/Command.ts";
import {
  ValueTypeName,
  ComplexValueTypeName,
  type PopulatedValues,
} from "@flowscripter/dynamic-cli-framework-api";
import type { ComplexOption } from "@flowscripter/dynamic-cli-framework-api";
import type { Positional } from "@flowscripter/dynamic-cli-framework-api";
import type { GlobalCommandArgument } from "@flowscripter/dynamic-cli-framework-api";
import type { Option } from "@flowscripter/dynamic-cli-framework-api";

const stubCommand = { name: "stub" } as Command;

// run the built-in validation followed by the deferred custom validation, as the parser does
function withCustom<A, V, R>(
  base: (
    arg: A,
    value: V,
    invalid: Array<InvalidArgument>,
    d: Array<DeferredCustomValidation>,
  ) => R,
  nameOf: (arg: A) => string,
) {
  return (arg: A, value: V, invalid: Array<InvalidArgument>): R | undefined => {
    const deferred: Array<DeferredCustomValidation> = [];
    const result = base(arg, value, invalid, deferred);
    if (invalid.length === 0) {
      runCustomValidation(
        deferred,
        stubCommand,
        { [nameOf(arg)]: result } as PopulatedValues,
        invalid,
      );
    }
    return invalid.length === 0 ? result : undefined;
  };
}

const validateOptionValue = withCustom(baseValidateOptionValue, (o) => o.name);
const validatePositionalValue = withCustom(
  baseValidatePositionalValue,
  (p) => p.name,
);
const validateGlobalCommandArgumentValue = withCustom(
  baseValidateGlobalCommandArgumentValue,
  (c) => c.name,
);

describe("argumentValueValidation tests", () => {
  test("Option types", () => {
    let option: Option = {
      name: "foo",
      type: ValueTypeName.STRING,
    };
    let invalidArguments: Array<InvalidArgument> = [];
    expect(validateOptionValue(option, "foo", invalidArguments)).toEqual("foo");
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.NUMBER,
    };
    expect(validateOptionValue(option, "1", invalidArguments)).toEqual(1);
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.NUMBER,
    };
    expect(validateOptionValue(option, "1.1", invalidArguments)).toEqual(1.1);
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.NUMBER,
    };
    expect(validateOptionValue(option, "-1.1", invalidArguments)).toEqual(-1.1);
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.INTEGER,
    };
    expect(validateOptionValue(option, "1", invalidArguments)).toEqual(1);
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.INTEGER,
    };
    expect(validateOptionValue(option, "-1", invalidArguments)).toEqual(-1);
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.SECRET,
    };
    expect(validateOptionValue(option, "xxx", invalidArguments)).toEqual("xxx");
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.BOOLEAN,
    };
    expect(validateOptionValue(option, "true", invalidArguments)).toBeTrue();
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.BOOLEAN,
    };
    expect(validateOptionValue(option, "TRUE", invalidArguments)).toBeTrue();
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.BOOLEAN,
    };
    expect(validateOptionValue(option, "True", invalidArguments)).toBeTrue();
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.BOOLEAN,
    };
    expect(validateOptionValue(option, "false", invalidArguments)).toBeFalse();
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.BOOLEAN,
    };
    expect(validateOptionValue(option, "FALSE", invalidArguments)).toBeFalse();
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.BOOLEAN,
    };
    expect(validateOptionValue(option, "False", invalidArguments)).toBeFalse();
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.BOOLEAN,
    };
    expect(validateOptionValue(option, true, invalidArguments)).toBeTrue();
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.BOOLEAN,
    };
    expect(validateOptionValue(option, false, invalidArguments)).toBeFalse();
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.STRING,
    };
    expect(validateOptionValue(option, "1", invalidArguments)).toEqual("1");
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.NUMBER,
    };
    expect(
      validateOptionValue(option, "foo", invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option,
        name: "foo",
        value: "foo",
        reason: InvalidArgumentReason.INCORRECT_VALUE_TYPE,
      },
    ]);

    option = {
      name: "foo",
      type: ValueTypeName.BOOLEAN,
    };
    invalidArguments = [];
    expect(
      validateOptionValue(option, "foo", invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option,
        name: "foo",
        value: "foo",
        reason: InvalidArgumentReason.INCORRECT_VALUE_TYPE,
      },
    ]);

    option = {
      name: "foo",
      type: ValueTypeName.INTEGER,
    };
    invalidArguments = [];
    expect(
      validateOptionValue(option, "1.1", invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option,
        name: "foo",
        value: "1.1",
        reason: InvalidArgumentReason.INCORRECT_VALUE_TYPE,
      },
    ]);
  });

  test("Option array", () => {
    let option: Option = {
      name: "foo",
      type: ValueTypeName.STRING,
      isArray: true,
    };
    const invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(option, ["foo", "bar"], invalidArguments),
    ).toEqual(["foo", "bar"]);
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.NUMBER,
      isArray: true,
    };
    expect(validateOptionValue(option, ["1", "2"], invalidArguments)).toEqual([
      1, 2,
    ]);
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.BOOLEAN,
      isArray: true,
    };
    expect(
      validateOptionValue(option, ["true", "false"], invalidArguments),
    ).toEqual([true, false]);
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.STRING,
    };
    expect(
      validateOptionValue(option, ["true", "false"], invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option,
        name: "foo",
        value: ["true", "false"],
        reason: InvalidArgumentReason.ILLEGAL_MULTIPLE_VALUES,
      },
    ]);
  });

  test("Optional option", () => {
    let option: Option = {
      name: "foo",
      type: ValueTypeName.STRING,
      isOptional: true,
    };
    let invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(option, undefined, invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.STRING,
      isArray: true,
      isOptional: true,
    };
    expect(
      validateOptionValue(option, undefined, invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.STRING,
    };
    expect(
      validateOptionValue(option, undefined, invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option,
        name: "foo",
        reason: InvalidArgumentReason.MISSING_VALUE,
      },
    ]);

    option = {
      name: "foo",
      type: ValueTypeName.STRING,
      isArray: true,
    };
    invalidArguments = [];
    expect(
      validateOptionValue(option, undefined, invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option,
        name: "foo",
        reason: InvalidArgumentReason.MISSING_VALUE,
      },
    ]);
  });

  test("Invalid option argument value - not an allowable value", () => {
    let option: Option = {
      name: "foo",
      type: ValueTypeName.STRING,
      allowableValues: ["bar", "two"],
    };
    const invalidArguments: Array<InvalidArgument> = [];
    expect(validateOptionValue(option, "bar", invalidArguments)).toBe("bar");
    expect(invalidArguments).toEqual([]);

    option = {
      name: "foo",
      type: ValueTypeName.STRING,
      allowableValues: ["bar", "two"],
    };
    expect(
      validateOptionValue(option, "goo", invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option,
        name: "foo",
        value: "goo",
        reason: InvalidArgumentReason.ILLEGAL_VALUE,
      },
    ]);
  });

  test("Invalid option argument value - not within range", () => {
    const option: Option = {
      name: "foo",
      type: ValueTypeName.INTEGER,
      minValueInclusive: 1,
    };
    const invalidArguments: Array<InvalidArgument> = [];
    expect(validateOptionValue(option, "1", invalidArguments)).toBe(1);
    expect(invalidArguments).toEqual([]);

    expect(validateOptionValue(option, "0", invalidArguments)).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option,
        name: "foo",
        value: "0",
        reason: InvalidArgumentReason.ILLEGAL_VALUE,
      },
    ]);
  });

  test("Complex options", () => {
    const option: ComplexOption = {
      name: "foo",
      type: ComplexValueTypeName.COMPLEX,
      properties: [
        {
          name: "a",
          type: ValueTypeName.NUMBER,
        },
        {
          name: "b",
          type: ValueTypeName.NUMBER,
        },
      ],
    };
    let invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(option, { a: 1, b: 2 }, invalidArguments),
    ).toEqual({ a: 1, b: 2 });
    expect(invalidArguments).toEqual([]);

    invalidArguments = [];

    expect(
      validateOptionValue(option, { a: "bar", b: 2 }, invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option.properties[0],
        name: "foo.a",
        value: "bar",
        reason: InvalidArgumentReason.INCORRECT_VALUE_TYPE,
      },
    ]);

    invalidArguments = [];

    expect(
      validateOptionValue(option, { b: 2 }, invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option.properties[0],
        name: "foo.a",
        reason: InvalidArgumentReason.MISSING_VALUE,
      },
    ]);

    invalidArguments = [];

    expect(
      validateOptionValue(option, { a: [1, 2], b: 2 }, invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option.properties[0],
        name: "foo.a",
        value: [1, 2],
        reason: InvalidArgumentReason.ILLEGAL_MULTIPLE_VALUES,
      },
    ]);

    invalidArguments = [];

    expect(
      validateOptionValue(option, "bar", invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option,
        name: "foo",
        value: "bar",
        reason: InvalidArgumentReason.INCORRECT_VALUE_TYPE,
      },
    ]);

    invalidArguments = [];

    expect(
      validateOptionValue(option, { a: 1, b: { c: 3 } }, invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option.properties[1],
        name: "foo.b",
        value: { c: 3 },
        reason: InvalidArgumentReason.INCORRECT_VALUE_TYPE,
      },
    ]);
  });

  test("Option array of complex options", () => {
    const option: ComplexOption = {
      name: "foo",
      type: ComplexValueTypeName.COMPLEX,
      isArray: true,
      properties: [
        {
          name: "a",
          type: ValueTypeName.NUMBER,
        },
        {
          name: "b",
          type: ValueTypeName.NUMBER,
        },
      ],
    };
    let invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(option, [{ a: 1, b: 2 }], invalidArguments),
    ).toEqual([{ a: 1, b: 2 }]);
    expect(invalidArguments).toEqual([]);

    expect(
      validateOptionValue(
        option,
        [
          { a: 1, b: 2 },
          { a: 3, b: 4 },
        ],
        invalidArguments,
      ),
    ).toEqual([
      { a: 1, b: 2 },
      { a: 3, b: 4 },
    ]);
    expect(invalidArguments).toEqual([]);

    invalidArguments = [];

    expect(
      validateOptionValue(
        option,
        [
          { a: 1, b: 2 },
          { a: "bar", b: 4 },
        ],
        invalidArguments,
      ),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option.properties[0],
        name: "foo[1].a",
        value: "bar",
        reason: InvalidArgumentReason.INCORRECT_VALUE_TYPE,
      },
    ]);

    invalidArguments = [];

    expect(
      validateOptionValue(option, [{ a: 1, b: 2 }, { b: 4 }], invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option.properties[0],
        name: "foo[1].a",
        reason: InvalidArgumentReason.MISSING_VALUE,
      },
    ]);

    invalidArguments = [];

    expect(
      validateOptionValue(
        option,
        [undefined, { a: 3, b: 4 }],
        invalidArguments,
      ),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option,
        name: "foo[0]",
        reason: InvalidArgumentReason.ILLEGAL_SPARSE_ARRAY,
      },
    ]);
  });

  test("Complex nested options", () => {
    const option: ComplexOption = {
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
            {
              name: "delta",
              shortAlias: "d",
              type: ValueTypeName.NUMBER,
              isArray: true,
            },
          ],
        },
      ],
    };
    let invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(
        option,
        [
          {
            beta: [
              {
                delta: [1],
                gamma: "foo1",
              },
              {
                delta: [3, 2],
                gamma: "foo2",
              },
            ],
          },
        ],
        invalidArguments,
      ),
    ).toEqual([
      {
        beta: [
          {
            delta: [1],
            gamma: "foo1",
          },
          {
            delta: [3, 2],
            gamma: "foo2",
          },
        ],
      },
    ]);
    expect(invalidArguments).toEqual([]);

    invalidArguments = [];

    expect(
      validateOptionValue(
        option,
        [
          {
            beta: 1,
          },
        ],
        invalidArguments,
      ),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option.properties[0],
        name: "alpha[0].beta",
        reason: InvalidArgumentReason.INCORRECT_VALUE_TYPE,
        value: 1,
      },
    ]);
  });

  test("Complex sparse array options", () => {
    const option: ComplexOption = {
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
            {
              name: "delta",
              shortAlias: "d",
              type: ValueTypeName.NUMBER,
              isArray: true,
            },
          ],
        },
      ],
    };
    const invalidArguments: Array<InvalidArgument> = [];
    const value: Array<PopulatedValues> = [
      {
        beta: [
          {},
          {
            gamma: "foo1",
            delta: [3, 2],
          },
        ],
      },
    ];

    expect(
      validateOptionValue(option, value, invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: (option.properties[0] as ComplexOption).properties[0],
        name: "alpha[0].beta[0].gamma",
        reason: 0,
      },
    ]);
  });

  test("Positional types", () => {
    let positional: Positional = {
      name: "foo",
      type: ValueTypeName.STRING,
    };
    let invalidArguments: Array<InvalidArgument> = [];
    expect(validatePositionalValue(positional, "foo", invalidArguments)).toBe(
      "foo",
    );
    expect(invalidArguments).toEqual([]);

    positional = {
      name: "foo",
      type: ValueTypeName.NUMBER,
    };
    expect(validatePositionalValue(positional, "1", invalidArguments)).toEqual(
      1,
    );
    expect(invalidArguments).toEqual([]);

    positional = {
      name: "foo",
      type: ValueTypeName.BOOLEAN,
    };
    expect(
      validatePositionalValue(positional, "true", invalidArguments),
    ).toBeTrue();
    expect(invalidArguments).toEqual([]);

    positional = {
      name: "foo",
      type: ValueTypeName.STRING,
    };
    expect(validatePositionalValue(positional, "1", invalidArguments)).toEqual(
      "1",
    );
    expect(invalidArguments).toEqual([]);

    positional = {
      name: "foo",
      type: ValueTypeName.NUMBER,
    };
    expect(
      validatePositionalValue(positional, "foo", invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: positional,
        name: "foo",
        value: "foo",
        reason: InvalidArgumentReason.INCORRECT_VALUE_TYPE,
      },
    ]);

    positional = {
      name: "foo",
      type: ValueTypeName.BOOLEAN,
    };
    invalidArguments = [];
    expect(
      validatePositionalValue(positional, "foo", invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: positional,
        name: "foo",
        value: "foo",
        reason: InvalidArgumentReason.INCORRECT_VALUE_TYPE,
      },
    ]);
  });

  test("Positional varargs multiple", () => {
    let positional: Positional = {
      name: "foo",
      type: ValueTypeName.STRING,
      isVarargMultiple: true,
    };
    const invalidArguments: Array<InvalidArgument> = [];
    expect(
      validatePositionalValue(positional, ["foo", "bar"], invalidArguments),
    ).toEqual(["foo", "bar"]);
    expect(invalidArguments).toEqual([]);

    positional = {
      name: "foo",
      type: ValueTypeName.NUMBER,
      isVarargMultiple: true,
    };
    expect(
      validatePositionalValue(positional, ["1", "2"], invalidArguments),
    ).toEqual([1, 2]);
    expect(invalidArguments).toEqual([]);

    positional = {
      name: "foo",
      type: ValueTypeName.BOOLEAN,
      isVarargMultiple: true,
    };
    expect(
      validatePositionalValue(positional, ["true", "false"], invalidArguments),
    ).toEqual([true, false]);
    expect(invalidArguments).toEqual([]);

    positional = {
      name: "foo",
      type: ValueTypeName.BOOLEAN,
      isVarargMultiple: true,
    };
    expect(
      validatePositionalValue(positional, undefined, invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: positional,
        name: "foo",
        reason: InvalidArgumentReason.MISSING_VALUE,
      },
    ]);
  });

  test("Positional varargs optional", () => {
    let positional: Positional = {
      name: "foo",
      type: ValueTypeName.STRING,
      isVarargOptional: true,
    };
    let invalidArguments: Array<InvalidArgument> = [];
    expect(
      validatePositionalValue(positional, undefined, invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([]);

    positional = {
      name: "foo",
      type: ValueTypeName.STRING,
      isVarargOptional: true,
    };
    expect(validatePositionalValue(positional, "foo", invalidArguments)).toBe(
      "foo",
    );
    expect(invalidArguments).toEqual([]);

    positional = {
      name: "foo",
      type: ValueTypeName.STRING,
      isVarargOptional: true,
    };
    expect(
      validatePositionalValue(positional, ["foo", "bar"], invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: positional,
        name: "foo",
        value: ["foo", "bar"],
        reason: InvalidArgumentReason.ILLEGAL_MULTIPLE_VALUES,
      },
    ]);

    positional = {
      name: "foo",
      type: ValueTypeName.STRING,
      isVarargMultiple: true,
      isVarargOptional: true,
    };
    invalidArguments = [];
    expect(
      validatePositionalValue(positional, ["foo", "bar"], invalidArguments),
    ).toEqual(["foo", "bar"]);
    expect(invalidArguments).toEqual([]);
  });

  test("Invalid positional argument value", () => {
    let positional: Option = {
      name: "foo",
      type: ValueTypeName.STRING,
      allowableValues: ["bar", "two"],
    };
    const invalidArguments: Array<InvalidArgument> = [];
    expect(validatePositionalValue(positional, "bar", invalidArguments)).toBe(
      "bar",
    );
    expect(invalidArguments).toEqual([]);

    positional = {
      name: "foo",
      type: ValueTypeName.STRING,
      allowableValues: ["bar", "two"],
    };
    expect(
      validatePositionalValue(positional, "goo", invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: positional,
        name: "foo",
        value: "goo",
        reason: InvalidArgumentReason.ILLEGAL_VALUE,
      },
    ]);
  });

  test("Global command argument types", () => {
    let globalCommandArgument: GlobalCommandArgument = {
      type: ValueTypeName.STRING,
    };
    let globalCommand = getGlobalCommandWithShortAlias(
      "globalCommand",
      "f",
      globalCommandArgument,
    );
    let invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateGlobalCommandArgumentValue(
        globalCommand,
        "foo",
        invalidArguments,
      ),
    ).toBe("foo");
    expect(invalidArguments).toEqual([]);

    globalCommandArgument = {
      type: ValueTypeName.NUMBER,
    };
    globalCommand = getGlobalCommandWithShortAlias(
      "globalCommand",
      "f",
      globalCommandArgument,
    );
    expect(
      validateGlobalCommandArgumentValue(globalCommand, "1", invalidArguments),
    ).toEqual(1);
    expect(invalidArguments).toEqual([]);

    globalCommandArgument = {
      type: ValueTypeName.BOOLEAN,
    };
    globalCommand = getGlobalCommandWithShortAlias(
      "globalCommand",
      "f",
      globalCommandArgument,
    );
    expect(
      validateGlobalCommandArgumentValue(
        globalCommand,
        "true",
        invalidArguments,
      ),
    ).toBeTrue();
    expect(invalidArguments).toEqual([]);

    globalCommandArgument = {
      type: ValueTypeName.STRING,
    };
    globalCommand = getGlobalCommandWithShortAlias(
      "globalCommand",
      "f",
      globalCommandArgument,
    );
    expect(
      validateGlobalCommandArgumentValue(globalCommand, "1", invalidArguments),
    ).toBe("1");
    expect(invalidArguments).toEqual([]);

    globalCommandArgument = {
      type: ValueTypeName.NUMBER,
    };
    globalCommand = getGlobalCommandWithShortAlias(
      "globalCommand",
      "f",
      globalCommandArgument,
    );
    expect(
      validateGlobalCommandArgumentValue(
        globalCommand,
        "foo",
        invalidArguments,
      ),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: globalCommandArgument,
        name: "globalCommand",
        value: "foo",
        reason: InvalidArgumentReason.INCORRECT_VALUE_TYPE,
      },
    ]);

    globalCommandArgument = {
      type: ValueTypeName.BOOLEAN,
    };
    globalCommand = getGlobalCommandWithShortAlias(
      "globalCommand",
      "f",
      globalCommandArgument,
    );
    invalidArguments = [];
    expect(
      validateGlobalCommandArgumentValue(
        globalCommand,
        "foo",
        invalidArguments,
      ),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: globalCommandArgument,
        name: "globalCommand",
        value: "foo",
        reason: InvalidArgumentReason.INCORRECT_VALUE_TYPE,
      },
    ]);
  });

  test("Optional global command argument", () => {
    let globalCommandArgument: GlobalCommandArgument = {
      type: ValueTypeName.STRING,
      isOptional: true,
    };
    let globalCommand = getGlobalCommandWithShortAlias(
      "globalCommand",
      "f",
      globalCommandArgument,
    );
    const invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateGlobalCommandArgumentValue(
        globalCommand,
        undefined,
        invalidArguments,
      ),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([]);

    globalCommandArgument = {
      type: ValueTypeName.STRING,
    };
    globalCommand = getGlobalCommandWithShortAlias(
      "globalCommand",
      "f",
      globalCommandArgument,
    );
    expect(
      validateGlobalCommandArgumentValue(
        globalCommand,
        undefined,
        invalidArguments,
      ),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: globalCommandArgument,
        name: "globalCommand",
        reason: InvalidArgumentReason.MISSING_VALUE,
      },
    ]);
  });

  test("Option with custom validator that passes", () => {
    const option: Option = {
      name: "foo",
      type: ValueTypeName.STRING,
      validate: () => undefined,
    };
    const invalidArguments: Array<InvalidArgument> = [];
    expect(validateOptionValue(option, "hello", invalidArguments)).toEqual(
      "hello",
    );
    expect(invalidArguments).toEqual([]);
  });

  test("Option with custom validator that fails", () => {
    const option: Option = {
      name: "foo",
      type: ValueTypeName.STRING,
      validate: (v) => ((v as string).length < 3 ? "min 3 chars" : undefined),
    };
    const invalidArguments: Array<InvalidArgument> = [];
    expect(validateOptionValue(option, "ab", invalidArguments)).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option,
        name: "foo",
        value: "ab",
        reason: InvalidArgumentReason.CUSTOM_VALIDATION,
        message: "min 3 chars",
      },
    ]);
  });

  test("Positional with custom validator that passes and fails", () => {
    const positional: Positional = {
      name: "count",
      type: ValueTypeName.NUMBER,
      validate: (v) => ((v as number) % 2 !== 0 ? "must be even" : undefined),
    };
    let invalidArguments: Array<InvalidArgument> = [];
    expect(validatePositionalValue(positional, "4", invalidArguments)).toEqual(
      4,
    );
    expect(invalidArguments).toEqual([]);

    invalidArguments = [];
    expect(
      validatePositionalValue(positional, "3", invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: positional,
        name: "count",
        value: 3,
        reason: InvalidArgumentReason.CUSTOM_VALIDATION,
        message: "must be even",
      },
    ]);
  });

  test("GlobalCommand argument with custom validator that passes and fails", () => {
    const globalCommandArgument: GlobalCommandArgument = {
      type: ValueTypeName.STRING,
      validate: (v) =>
        (v as string).startsWith("x") ? undefined : "must start with x",
    };
    const globalCommand = getGlobalCommandWithShortAlias(
      "globalCommand",
      "f",
      globalCommandArgument,
    );
    let invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateGlobalCommandArgumentValue(
        globalCommand,
        "xfoo",
        invalidArguments,
      ),
    ).toEqual("xfoo");
    expect(invalidArguments).toEqual([]);

    invalidArguments = [];
    expect(
      validateGlobalCommandArgumentValue(
        globalCommand,
        "bar",
        invalidArguments,
      ),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: globalCommandArgument,
        name: "globalCommand",
        value: "bar",
        reason: InvalidArgumentReason.CUSTOM_VALIDATION,
        message: "must start with x",
      },
    ]);
  });

  test("Option isArray with custom validator checking uniqueness", () => {
    const option: Option = {
      name: "tags",
      type: ValueTypeName.STRING,
      isArray: true,
      validate: (v) => {
        const arr = v as string[];
        return new Set(arr).size !== arr.length
          ? "values must be unique"
          : undefined;
      },
    };
    let invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(option, ["a", "b", "c"], invalidArguments),
    ).toEqual(["a", "b", "c"]);
    expect(invalidArguments).toEqual([]);

    invalidArguments = [];
    expect(
      validateOptionValue(option, ["a", "b", "a"], invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option,
        name: "tags",
        value: ["a", "b", "a"],
        reason: InvalidArgumentReason.CUSTOM_VALIDATION,
        message: "values must be unique",
      },
    ]);
  });

  test("Positional isVarargMultiple with custom validator checking uniqueness", () => {
    const positional: Positional = {
      name: "ids",
      type: ValueTypeName.NUMBER,
      isVarargMultiple: true,
      validate: (v) => {
        const arr = v as number[];
        return new Set(arr).size !== arr.length
          ? "values must be unique"
          : undefined;
      },
    };
    let invalidArguments: Array<InvalidArgument> = [];
    expect(
      validatePositionalValue(positional, ["1", "2", "3"], invalidArguments),
    ).toEqual([1, 2, 3]);
    expect(invalidArguments).toEqual([]);

    invalidArguments = [];
    expect(
      validatePositionalValue(positional, ["1", "2", "1"], invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: positional,
        name: "ids",
        value: [1, 2, 1],
        reason: InvalidArgumentReason.CUSTOM_VALIDATION,
        message: "values must be unique",
      },
    ]);
  });

  test("Custom validator not called when built-in validation fails", () => {
    const option: Option = {
      name: "foo",
      type: ValueTypeName.NUMBER,
      validate: () => {
        throw new Error("should not be called");
      },
    };
    const invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(option, "notanumber", invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option,
        name: "foo",
        value: "notanumber",
        reason: InvalidArgumentReason.INCORRECT_VALUE_TYPE,
      },
    ]);
  });

  test("Custom validator not called when value is undefined and optional", () => {
    const option: Option = {
      name: "foo",
      type: ValueTypeName.STRING,
      isOptional: true,
      validate: () => {
        throw new Error("should not be called");
      },
    };
    const invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(option, undefined, invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([]);
  });

  test("Invalid global command argument value", () => {
    let globalCommandArgument: GlobalCommandArgument = {
      type: ValueTypeName.STRING,
      allowableValues: ["bar", "two"],
    };
    let globalCommand = getGlobalCommandWithShortAlias(
      "globalCommand",
      "f",
      globalCommandArgument,
    );
    const invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateGlobalCommandArgumentValue(
        globalCommand,
        "bar",
        invalidArguments,
      ),
    ).toBe("bar");
    expect(invalidArguments).toEqual([]);

    globalCommandArgument = {
      type: ValueTypeName.STRING,
      allowableValues: ["bar", "two"],
    };
    globalCommand = getGlobalCommandWithShortAlias(
      "globalCommand",
      "f",
      globalCommandArgument,
    );
    expect(
      validateGlobalCommandArgumentValue(
        globalCommand,
        "goo",
        invalidArguments,
      ),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: globalCommandArgument,
        name: "globalCommand",
        value: "goo",
        reason: InvalidArgumentReason.ILLEGAL_VALUE,
      },
    ]);
  });

  test("Nested primitive property with custom validator that passes and fails", () => {
    const option: ComplexOption = {
      name: "opt",
      type: ComplexValueTypeName.COMPLEX,
      properties: [
        {
          name: "field",
          type: ValueTypeName.INTEGER,
          validate: (value) =>
            (value as number) % 2 === 0 ? undefined : "must be even",
        },
      ],
    };
    let invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(option, { field: "2" }, invalidArguments),
    ).toEqual({ field: 2 });
    expect(invalidArguments).toEqual([]);

    invalidArguments = [];
    expect(
      validateOptionValue(option, { field: "3" }, invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: option.properties[0],
        name: "opt.field",
        value: 3,
        reason: InvalidArgumentReason.CUSTOM_VALIDATION,
        message: "must be even",
      },
    ]);
  });

  test("Two level nested property with custom validator fails", () => {
    const field: Option = {
      name: "field",
      type: ValueTypeName.STRING,
      validate: (value) => (value === "bad" ? "no bad values" : undefined),
    };
    const option: ComplexOption = {
      name: "opt",
      type: ComplexValueTypeName.COMPLEX,
      properties: [
        {
          name: "sub",
          type: ComplexValueTypeName.COMPLEX,
          properties: [field],
        },
      ],
    };
    const invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(option, { sub: { field: "bad" } }, invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: field,
        name: "opt.sub.field",
        value: "bad",
        reason: InvalidArgumentReason.CUSTOM_VALIDATION,
        message: "no bad values",
      },
    ]);
  });

  test("Array of complex values with custom validator failing in an element", () => {
    const field: Option = {
      name: "field",
      type: ValueTypeName.NUMBER,
      validate: (value) => ((value as number) > 10 ? "too big" : undefined),
    };
    const option: ComplexOption = {
      name: "opt",
      type: ComplexValueTypeName.COMPLEX,
      isArray: true,
      properties: [field],
    };
    const invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(
        option,
        [{ field: "1" }, { field: "2" }, { field: "11" }],
        invalidArguments,
      ),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: field,
        name: "opt[2].field",
        value: 11,
        reason: InvalidArgumentReason.CUSTOM_VALIDATION,
        message: "too big",
      },
    ]);
  });

  test("Nested array property custom validator receives whole array", () => {
    const received: Array<unknown> = [];
    const field: Option = {
      name: "field",
      type: ValueTypeName.INTEGER,
      isArray: true,
      validate: (value) => {
        received.push(value);
        const arr = value as Array<number>;
        return new Set(arr).size !== arr.length
          ? "values must be unique"
          : undefined;
      },
    };
    const option: ComplexOption = {
      name: "opt",
      type: ComplexValueTypeName.COMPLEX,
      properties: [field],
    };
    let invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(option, { field: ["1", "2"] }, invalidArguments),
    ).toEqual({
      field: [1, 2],
    });
    expect(invalidArguments).toEqual([]);
    expect(received).toEqual([[1, 2]]);

    invalidArguments = [];
    expect(
      validateOptionValue(option, { field: ["1", "1"] }, invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: field,
        name: "opt.field",
        value: [1, 1],
        reason: InvalidArgumentReason.CUSTOM_VALIDATION,
        message: "values must be unique",
      },
    ]);
  });

  test("Nested custom validators run bottom-up in declaration order", () => {
    const calls: Array<string> = [];
    const sub: ComplexOption = {
      name: "sub",
      type: ComplexValueTypeName.COMPLEX,
      isArray: true,
      properties: [
        {
          name: "a",
          type: ValueTypeName.INTEGER,
          validate: (value) => {
            calls.push(`a:${value}`);
            return (value as number) < 0 ? "negative" : undefined;
          },
        },
        {
          name: "b",
          type: ValueTypeName.BOOLEAN,
          validate: (value) => {
            calls.push(`b:${value}`);
            return undefined;
          },
        },
      ],
      validate: (value) => {
        calls.push(`sub:${JSON.stringify(value)}`);
        return undefined;
      },
    };
    const option: ComplexOption = {
      name: "opt",
      type: ComplexValueTypeName.COMPLEX,
      properties: [sub],
      validate: (value) => {
        calls.push(`opt:${JSON.stringify(value)}`);
        return undefined;
      },
    };
    let invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(
        option,
        {
          sub: [
            { a: "1", b: "true" },
            { a: "2", b: "false" },
          ],
        },
        invalidArguments,
      ),
    ).toEqual({
      sub: [
        { a: 1, b: true },
        { a: 2, b: false },
      ],
    });
    expect(invalidArguments).toEqual([]);
    expect(calls).toEqual([
      "a:1",
      "b:true",
      "a:2",
      "b:false",
      'sub:[{"a":1,"b":true},{"a":2,"b":false}]',
      'opt:{"sub":[{"a":1,"b":true},{"a":2,"b":false}]}',
    ]);

    // a child failure stops validation before any parent validator is called
    calls.length = 0;
    invalidArguments = [];
    expect(
      validateOptionValue(
        option,
        { sub: [{ a: "-1", b: "true" }] },
        invalidArguments,
      ),
    ).toBeUndefined();
    expect(calls).toEqual(["a:-1"]);
    expect(invalidArguments).toEqual([
      {
        argument: sub.properties[0],
        name: "opt.sub[0].a",
        value: -1,
        reason: InvalidArgumentReason.CUSTOM_VALIDATION,
        message: "negative",
      },
    ]);
  });

  test("Complex property custom validator failure", () => {
    const sub: ComplexOption = {
      name: "sub",
      type: ComplexValueTypeName.COMPLEX,
      properties: [
        { name: "min", type: ValueTypeName.NUMBER },
        { name: "max", type: ValueTypeName.NUMBER },
      ],
      validate: (value) => {
        const range = value as { min: number; max: number };
        return range.min > range.max ? "min must not exceed max" : undefined;
      },
    };
    const option: ComplexOption = {
      name: "opt",
      type: ComplexValueTypeName.COMPLEX,
      properties: [sub],
    };
    const invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(
        option,
        { sub: { min: "5", max: "1" } },
        invalidArguments,
      ),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: sub,
        name: "opt.sub",
        value: { min: 5, max: 1 },
        reason: InvalidArgumentReason.CUSTOM_VALIDATION,
        message: "min must not exceed max",
      },
    ]);
    expect(getInvalidArgumentString(invalidArguments[0]!, false)).toEqual(
      `opt.sub='{"min":5,"max":1}' (custom validation: min must not exceed max)`,
    );
  });

  test("Nested custom validator not called when built-in validation fails", () => {
    const field: Option = {
      name: "field",
      type: ValueTypeName.NUMBER,
      validate: () => {
        throw new Error("should not be called");
      },
    };
    const option: ComplexOption = {
      name: "opt",
      type: ComplexValueTypeName.COMPLEX,
      properties: [field],
    };
    const invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(option, { field: "notanumber" }, invalidArguments),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: field,
        name: "opt.field",
        value: "notanumber",
        reason: InvalidArgumentReason.INCORRECT_VALUE_TYPE,
      },
    ]);
  });

  test("Nested optional property absent and nested default value applied", () => {
    const optionalField: Option = {
      name: "optionalField",
      type: ValueTypeName.STRING,
      isOptional: true,
      validate: () => {
        throw new Error("should not be called");
      },
    };
    const defaultField: Option = {
      name: "defaultField",
      type: ValueTypeName.INTEGER,
      defaultValue: 3,
      validate: (value) => ((value as number) > 5 ? "too big" : undefined),
    };
    const requiredField: Option = {
      name: "requiredField",
      type: ValueTypeName.STRING,
    };
    const option: ComplexOption = {
      name: "opt",
      type: ComplexValueTypeName.COMPLEX,
      properties: [optionalField, defaultField, requiredField],
    };
    let invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(option, { requiredField: "x" }, invalidArguments),
    ).toEqual({
      defaultField: 3,
      requiredField: "x",
    });
    expect(invalidArguments).toEqual([]);

    invalidArguments = [];
    expect(
      validateOptionValue(
        option,
        { defaultField: "6", requiredField: "x" },
        invalidArguments,
      ),
    ).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: defaultField,
        name: "opt.defaultField",
        value: 6,
        reason: InvalidArgumentReason.CUSTOM_VALIDATION,
        message: "too big",
      },
    ]);

    invalidArguments = [];
    expect(validateOptionValue(option, {}, invalidArguments)).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: requiredField,
        name: "opt.requiredField",
        reason: InvalidArgumentReason.MISSING_VALUE,
      },
    ]);
  });

  test("Nested default value is validated", () => {
    const defaultField: Option = {
      name: "defaultField",
      type: ValueTypeName.INTEGER,
      defaultValue: 10,
      validate: (value) => ((value as number) > 5 ? "too big" : undefined),
    };
    const option: ComplexOption = {
      name: "opt",
      type: ComplexValueTypeName.COMPLEX,
      properties: [defaultField],
    };
    const invalidArguments: Array<InvalidArgument> = [];
    expect(validateOptionValue(option, {}, invalidArguments)).toBeUndefined();
    expect(invalidArguments).toEqual([
      {
        argument: defaultField,
        name: "opt.defaultField",
        value: 10,
        reason: InvalidArgumentReason.CUSTOM_VALIDATION,
        message: "too big",
      },
    ]);
  });

  const shape: ComplexOption = {
    name: "shape",
    type: ComplexValueTypeName.COMPLEX,
    discriminator: "kind",
    properties: [
      { name: "circle", type: ValueTypeName.NUMBER, isOptional: true },
      {
        name: "rectangle",
        type: ComplexValueTypeName.COMPLEX,
        isOptional: true,
        properties: [
          { name: "width", type: ValueTypeName.NUMBER },
          { name: "height", type: ValueTypeName.NUMBER },
          {
            name: "label",
            type: ValueTypeName.STRING,
            isOptional: true,
            defaultValue: "box",
          },
        ],
      },
      {
        name: "kind",
        type: ValueTypeName.STRING,
        isOptional: true,
        allowableValues: ["circle", "rectangle"],
      },
    ],
  };

  test("Discriminated option with a simple group", () => {
    const invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(
        shape,
        { circle: "2.5", kind: "circle" },
        invalidArguments,
      ),
    ).toEqual({ kind: "circle", circle: 2.5 });
    expect(invalidArguments).toEqual([]);
  });

  test("Discriminated option with a complex group", () => {
    const invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(
        shape,
        { rectangle: { width: "3", height: "4" }, kind: "rectangle" },
        invalidArguments,
      ),
    ).toEqual({
      kind: "rectangle",
      rectangle: { width: 3, height: 4, label: "box" },
    });
    expect(invalidArguments).toEqual([]);
  });

  test("Discriminated option missing the discriminator", () => {
    const invalidArguments: Array<InvalidArgument> = [];
    validateOptionValue(shape, { circle: "1" }, invalidArguments);
    expect(invalidArguments.length).toEqual(1);
    expect(invalidArguments[0]!.name).toEqual("shape.kind");
    expect(invalidArguments[0]!.reason).toEqual(
      InvalidArgumentReason.MISSING_VALUE,
    );
  });

  test("Discriminated option missing the selected simple group", () => {
    const invalidArguments: Array<InvalidArgument> = [];
    validateOptionValue(shape, { kind: "circle" }, invalidArguments);
    expect(invalidArguments.length).toEqual(1);
    expect(invalidArguments[0]!.name).toEqual("shape.circle");
    expect(invalidArguments[0]!.reason).toEqual(
      InvalidArgumentReason.MISSING_VALUE,
    );
  });

  test("Discriminated option missing the selected complex group or one of its fields", () => {
    let invalidArguments: Array<InvalidArgument> = [];
    validateOptionValue(shape, { kind: "rectangle" }, invalidArguments);
    expect(invalidArguments[0]!.name).toEqual("shape.rectangle");
    expect(invalidArguments[0]!.reason).toEqual(
      InvalidArgumentReason.MISSING_VALUE,
    );

    invalidArguments = [];
    validateOptionValue(
      shape,
      { kind: "rectangle", rectangle: { width: "1" } },
      invalidArguments,
    );
    expect(invalidArguments[0]!.name).toEqual("shape.rectangle.height");
    expect(invalidArguments[0]!.reason).toEqual(
      InvalidArgumentReason.MISSING_VALUE,
    );
    expect(getInvalidArgumentString(invalidArguments[0]!, false)).toEqual(
      "shape.rectangle.height (missing value)",
    );
  });

  test("Discriminated option with a value for a group that is not selected", () => {
    let invalidArguments: Array<InvalidArgument> = [];
    validateOptionValue(
      shape,
      { kind: "circle", circle: "1", rectangle: { width: "1", height: "2" } },
      invalidArguments,
    );
    expect(invalidArguments.length).toEqual(1);
    expect(invalidArguments[0]!.name).toEqual("shape.rectangle");
    expect(invalidArguments[0]!.reason).toEqual(
      InvalidArgumentReason.ILLEGAL_VALUE,
    );

    invalidArguments = [];
    validateOptionValue(
      shape,
      {
        kind: "rectangle",
        circle: "1",
        rectangle: { width: "1", height: "2" },
      },
      invalidArguments,
    );
    expect(invalidArguments[0]!.name).toEqual("shape.circle");
    expect(invalidArguments[0]!.reason).toEqual(
      InvalidArgumentReason.ILLEGAL_VALUE,
    );
  });

  test("Discriminated option with a discriminator value that is not allowed", () => {
    const invalidArguments: Array<InvalidArgument> = [];
    validateOptionValue(shape, { kind: "triangle" }, invalidArguments);
    expect(invalidArguments[0]!.name).toEqual("shape.kind");
    expect(invalidArguments[0]!.reason).toEqual(
      InvalidArgumentReason.ILLEGAL_VALUE,
    );
  });

  test("Discriminated option with a case insensitive discriminator", () => {
    const insensitive: ComplexOption = {
      ...shape,
      properties: shape.properties.map((p) =>
        p.name === "kind" ? { ...p, isCaseInsensitive: true } : p,
      ),
    };
    const invalidArguments: Array<InvalidArgument> = [];
    expect(
      validateOptionValue(
        insensitive,
        { kind: "CIRCLE", circle: "1" },
        invalidArguments,
      ),
    ).toEqual({ kind: "CIRCLE", circle: 1 });
    expect(invalidArguments).toEqual([]);
  });

  test("Discriminated option with no allowable values", () => {
    const empty: ComplexOption = {
      ...shape,
      properties: shape.properties.map((p) =>
        p.name === "kind" ? { ...p, allowableValues: [] } : p,
      ),
    };
    for (const value of [{}, { kind: "circle", circle: "1" }]) {
      const invalidArguments: Array<InvalidArgument> = [];
      validateOptionValue(empty, value, invalidArguments);
      expect(invalidArguments.length).toEqual(1);
      expect(invalidArguments[0]!.name).toEqual("shape");
      expect(invalidArguments[0]!.reason).toEqual(
        InvalidArgumentReason.ILLEGAL_VALUE,
      );
      expect(getInvalidArgumentString(invalidArguments[0]!, false)).toEqual(
        "shape (illegal value: no available values)",
      );
    }
  });

  test("Discriminated option runs custom validation of the selected group", () => {
    const validated: ComplexOption = {
      ...shape,
      properties: shape.properties.map((p) =>
        p.name === "circle" ? { ...p, validate: () => "too big" } : p,
      ),
    };
    const invalidArguments: Array<InvalidArgument> = [];
    validateOptionValue(
      validated,
      { kind: "circle", circle: "9" },
      invalidArguments,
    );
    expect(invalidArguments[0]!.name).toEqual("shape.circle");
    expect(invalidArguments[0]!.reason).toEqual(
      InvalidArgumentReason.CUSTOM_VALIDATION,
    );
  });
});
