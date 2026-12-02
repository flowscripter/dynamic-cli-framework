import {
  ValueTypeName,
  type ComplexOption,
  type GlobalCommand,
  type InvalidArgument,
  type Option,
  type PopulatedSingleValueType,
  type PopulatedValues,
  type PopulatedValueType,
  type SubCommand,
} from "@flowscripter/dynamic-cli-framework-api";
import { isComplexOption } from "../runtime/argument/ArgumentTypeGuards.ts";

export const REDACTED = "***";

const secretValuedArguments = new WeakSet<object>();

/**
 * Treat the values of the provided argument as SECRET when redacting, although its declared type is not SECRET.
 * Used by arguments which may carry the value of another argument which is a SECRET.
 */
export function treatValuesAsSecret(argument: object): void {
  secretValuedArguments.add(argument);
}

type NamedArgument = { readonly name: string; readonly type?: unknown };

type RedactableValue =
  | PopulatedValueType
  | PopulatedValues
  | Array<PopulatedValues | undefined>
  | undefined;

function redactValue(
  definition: NamedArgument | ComplexOption,
  value: RedactableValue | PopulatedValues,
): unknown {
  if (value === undefined || value === null) {
    return value;
  }
  if (isComplexOption(definition as ComplexOption)) {
    const properties = (definition as ComplexOption).properties;
    if (Array.isArray(value)) {
      return value.map((v) => redactValue(definition, v));
    }
    if (typeof value !== "object") {
      return REDACTED;
    }
    return redactDefinedValues(properties, [], value as PopulatedValues);
  }
  if (definition.type === ValueTypeName.SECRET || secretValuedArguments.has(definition)) {
    return Array.isArray(value) ? value.map(() => REDACTED) : REDACTED;
  }
  return value;
}

function redactDefinedValues(
  options: ReadonlyArray<Option | ComplexOption>,
  positionals: ReadonlyArray<NamedArgument>,
  values: PopulatedValues,
): PopulatedValues {
  const redacted: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(values)) {
    const definition =
      options.find((o) => o.name === name) ?? positionals.find((p) => p.name === name);
    redacted[name] = definition ? redactValue(definition, value) : value;
  }
  return redacted as PopulatedValues;
}

/**
 * Copy of the provided values suitable for logging, with the values of any SECRET options or positionals replaced.
 */
export function redactSubCommandValues<T extends PopulatedValues | undefined>(
  subCommand: SubCommand,
  values: T,
): T {
  if (values === undefined) {
    return values;
  }
  return redactDefinedValues(subCommand.options, subCommand.positionals, values) as T;
}

/**
 * Copy of the provided value suitable for logging, with the value replaced if the global command argument is a SECRET.
 */
export function redactGlobalCommandValue(
  globalCommand: GlobalCommand,
  value: PopulatedSingleValueType,
): PopulatedSingleValueType {
  if (value !== undefined && globalCommand.argument?.type === ValueTypeName.SECRET) {
    return REDACTED;
  }
  return value;
}

/**
 * Copy of the provided {@link InvalidArgument} suitable for display or logging, with its value redacted if the
 * argument is a SECRET (or a complex option containing SECRET properties).
 */
export function redactInvalidArgument(invalidArgument: InvalidArgument): InvalidArgument {
  const { argument, value } = invalidArgument;
  if (argument === undefined || value === undefined) {
    return invalidArgument;
  }
  return {
    ...invalidArgument,
    value: redactValue(
      argument as NamedArgument | ComplexOption,
      value as RedactableValue,
    ) as InvalidArgument["value"],
  };
}

/**
 * Copies of the provided {@link InvalidArgument} entries suitable for logging.
 */
export function redactInvalidArguments(
  invalidArguments: ReadonlyArray<InvalidArgument>,
): Array<InvalidArgument> {
  return invalidArguments.map(redactInvalidArgument);
}
