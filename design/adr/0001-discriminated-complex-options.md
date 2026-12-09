# 0001: Discriminated Complex Options

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

`flowscripter-io-cli` models a location as a complex option with a `protocol`
property and one optional group per protocol. Prompting asked `Specify
location.<proto>?` for every protocol, let the user decline the group they
needed, and the command then failed with a raw Zod error. Prompted values also
skipped the complex option's own `validate`, because the runner executed them
without validating them again.

Three designs were considered on
[flowscripter/pluggable-io-framework#18](https://github.com/flowscripter/pluggable-io-framework/issues/18):
a discriminated complex option, general dependent options (where `isOptional`
or allowable values depend on other values), and general cardinality groups
("x..y of N").

## Decision

- A `ComplexOption` may name a `discriminator` property whose allowable values
  each select exactly one other property (a group). The selected group is
  required, every other group must be absent, and an empty list of allowable
  values is valid but makes any value for the option illegal.
- The rule is enforced in value validation, not population, so the option's
  arguments may be given in any order on the command line.
- Prompting asks the discriminator first and then only the selected group.
- Values gathered by prompting are validated by the parser's validation, the
  same as command line values, before the command runs.
- A property with a default value is prompted with the default preselected
  instead of being skipped.

## Consequences

- One focused rule covers the location use case without a general expression
  language for dependencies or cardinality, which remain ruled out for now.
- Custom validators now also see prompted values; a validator that assumed
  command line input may reject prompted input.
- Interactive flows gain a prompt for every property with a default inside a
  complex option.
