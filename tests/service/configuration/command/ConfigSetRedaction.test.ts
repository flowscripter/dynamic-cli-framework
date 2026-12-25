import { describe, expect, test } from "bun:test";
import {
  ComplexValueTypeName,
  InvalidArgumentReason,
  ValueTypeName,
  type Command,
  type Option,
  type PopulatedValues,
} from "@flowscripter/dynamic-cli-framework-api";
import ConfigSetSubCommand from "../../../../src/service/configuration/command/ConfigSetSubCommand.ts";
import type DefaultConfigurationService from "../../../../src/service/configuration/DefaultConfigurationService.ts";
import type { ConfigTarget } from "../../../../src/service/configuration/configTargets.ts";
import {
  REDACTED,
  redactInvalidArgument,
  redactSubCommandValues,
} from "../../../../src/util/secretRedaction.ts";

const connectOptions = [
  { name: "host", type: ValueTypeName.STRING },
  { name: "token", type: ValueTypeName.SECRET },
  {
    name: "auth",
    type: ComplexValueTypeName.COMPLEX,
    properties: [
      { name: "user", type: ValueTypeName.STRING },
      { name: "password", type: ValueTypeName.SECRET },
    ],
  },
];

const targets = new Map<string, ConfigTarget>([
  [
    "connect",
    {
      key: "connect",
      command: {} as Command,
      options: connectOptions,
    } as ConfigTarget,
  ],
  [
    "api-key",
    {
      key: "api-key",
      command: {} as Command,
      argument: { name: "key", type: ValueTypeName.SECRET },
      options: [],
    } as ConfigTarget,
  ],
  [
    "region",
    {
      key: "region",
      command: {} as Command,
      argument: { name: "name", type: ValueTypeName.STRING },
      options: [],
    } as ConfigTarget,
  ],
]);

function configSet(): ConfigSetSubCommand {
  const service = {
    getConfigTargets: () => targets,
    defaultsData: new Map(),
  } as unknown as DefaultConfigurationService;
  return new ConfigSetSubCommand(service, () => Promise.resolve(""));
}

function loggedValue(values: Record<string, string>): unknown {
  return redactSubCommandValues(configSet(), {
    ...values,
    value: "hunter2",
  } as PopulatedValues)["value"];
}

describe("config:set --value redaction", () => {
  test("redacts when --option names a SECRET option or a complex option with a SECRET property", () => {
    expect(loggedValue({ command: "connect", option: "token" })).toEqual(
      REDACTED,
    );
    expect(loggedValue({ command: "connect", option: "auth" })).toEqual(
      REDACTED,
    );
    expect(
      loggedValue({ command: "connect", option: "auth.password" }),
    ).toEqual(REDACTED);
  });

  test("shows the value when --option names an option which is not a SECRET", () => {
    expect(loggedValue({ command: "connect", option: "host" })).toEqual(
      "hunter2",
    );
    expect(loggedValue({ command: "connect", option: "auth.user" })).toEqual(
      "hunter2",
    );
  });

  test("shows the value when --command or --option is missing or invalid", () => {
    expect(loggedValue({ command: "connect", option: "nope" })).toEqual(
      "hunter2",
    );
    expect(loggedValue({ command: "connect" })).toEqual("hunter2");
    expect(loggedValue({ command: "nope", option: "token" })).toEqual(
      "hunter2",
    );
    expect(loggedValue({})).toEqual("hunter2");
  });

  test("for a global command, redacts only when its argument is a SECRET", () => {
    expect(loggedValue({ command: "api-key" })).toEqual(REDACTED);
    expect(loggedValue({ command: "region" })).toEqual("hunter2");
  });

  test("an invalid --value is redacted according to the target found when it was validated, and shown before that", () => {
    const command = configSet();
    const valueOption = command.options.find(
      (o) => o.name === "value",
    ) as Option;
    const invalid = {
      argument: valueOption,
      name: "value",
      value: "hunter2",
      reason: InvalidArgumentReason.CUSTOM_VALIDATION,
    };
    expect(redactInvalidArgument(invalid).value).toEqual("hunter2");

    const validate = (values: Record<string, string>) =>
      valueOption.validate!("hunter2", {
        argument: valueOption,
        path: "value",
        values: { ...values, value: "hunter2" },
        command,
      });
    validate({ command: "connect", option: "token" });
    expect(redactInvalidArgument(invalid).value).toEqual(REDACTED);
    validate({ command: "connect", option: "host" });
    expect(redactInvalidArgument(invalid).value).toEqual("hunter2");
  });
});
