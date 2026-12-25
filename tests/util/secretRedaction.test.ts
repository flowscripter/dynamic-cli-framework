import { describe, expect, test } from "bun:test";
import {
  ComplexValueTypeName,
  ValueTypeName,
} from "@flowscripter/dynamic-cli-framework-api";
import {
  InvalidArgumentReason,
  type SubCommand,
} from "@flowscripter/dynamic-cli-framework-api";
import {
  REDACTED,
  redactInvalidArgument,
  redactInvalidArguments,
  redactSubCommandValues,
  treatValuesAsSecret,
} from "../../src/util/secretRedaction.ts";
import { getInvalidArgumentString } from "../../src/runtime/values/argumentValueValidation.ts";
import populateSubCommandValues from "../../src/runtime/values/subCommandValuePopulation.ts";

const command: SubCommand = {
  name: "command",
  options: [
    { name: "user", type: ValueTypeName.STRING },
    { name: "password", type: ValueTypeName.SECRET },
    {
      name: "nested",
      type: ComplexValueTypeName.COMPLEX,
      properties: [{ name: "token", type: ValueTypeName.SECRET }],
    },
  ],
  positionals: [{ name: "key", type: ValueTypeName.SECRET }],
  execute: async (): Promise<void> => {},
};

describe("secretRedaction tests", () => {
  test("redacts SECRET options, nested properties and positionals only", () => {
    const values = {
      user: "u",
      password: "p",
      nested: { token: "t" },
      key: "k",
    };
    expect(redactSubCommandValues(command, values)).toEqual({
      user: "u",
      password: REDACTED,
      nested: { token: REDACTED },
      key: REDACTED,
    });
    expect(values.password).toEqual("p");
  });

  test("population reports names of SECRET arguments given as plain args", () => {
    const result = populateSubCommandValues(
      command,
      ["--user=u", "--password", "p", "--nested.token=t", "k"],
      undefined,
    );
    expect(result.secretArgumentNames).toEqual(["password", "token", "key"]);
    expect(result.populatedArgumentValues["password"]).toEqual("p");
  });

  test("population reports no SECRET arguments when none given", () => {
    const result = populateSubCommandValues(command, ["--user=u"], {
      password: "p",
    });
    expect(result.secretArgumentNames).toBeUndefined();
  });

  test("redacts invalid argument values of SECRET arguments only", () => {
    const [user, password, nested] = command.options;
    expect(
      redactInvalidArgument({
        argument: password,
        name: "password",
        value: "p",
        reason: InvalidArgumentReason.ILLEGAL_VALUE,
      }).value,
    ).toEqual(REDACTED);
    expect(
      redactInvalidArgument({
        argument: nested,
        name: "nested",
        value: [{ token: "t" }],
        reason: InvalidArgumentReason.ILLEGAL_MULTIPLE_VALUES,
      }).value,
    ).toEqual([{ token: REDACTED }]);
    expect(
      redactInvalidArgument({
        argument: nested,
        name: "nested",
        value: "t",
        reason: InvalidArgumentReason.INCORRECT_VALUE_TYPE,
      }).value,
    ).toEqual(REDACTED);
    expect(
      redactInvalidArguments([
        {
          argument: user,
          name: "user",
          value: "u",
          reason: InvalidArgumentReason.ILLEGAL_VALUE,
        },
        { name: "x", reason: InvalidArgumentReason.MISSING_VALUE },
      ]),
    ).toEqual([
      {
        argument: user,
        name: "user",
        value: "u",
        reason: InvalidArgumentReason.ILLEGAL_VALUE,
      },
      { name: "x", reason: InvalidArgumentReason.MISSING_VALUE },
    ]);
  });

  test("parse error strings omit SECRET values", () => {
    const [user, password] = command.options;
    expect(
      getInvalidArgumentString(
        {
          argument: password,
          name: "password",
          value: "hunter2",
          reason: InvalidArgumentReason.CUSTOM_VALIDATION,
          message: "too short",
        },
        false,
      ),
    ).toEqual(`password='${REDACTED}' (custom validation: too short)`);
    expect(
      getInvalidArgumentString(
        {
          argument: user,
          name: "user",
          value: "u",
          reason: InvalidArgumentReason.ILLEGAL_VALUE,
        },
        false,
      ),
    ).toEqual("user='u' (illegal value)");
  });

  test("redacts values of arguments treated as SECRET", () => {
    const carrier = { name: "value", type: ValueTypeName.STRING };
    treatValuesAsSecret(carrier);
    expect(
      redactInvalidArgument({
        argument: carrier,
        name: "value",
        value: "hunter2",
        reason: InvalidArgumentReason.CUSTOM_VALIDATION,
      }).value,
    ).toEqual(REDACTED);
  });
});
