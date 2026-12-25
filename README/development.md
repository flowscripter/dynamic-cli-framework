# Development

Install dependencies:

`bun install`

Build (produces `dist/` for Node.js and TypeScript consumers; Bun uses raw source directly):

`bun run build`

Test:

`bun test`

Format:

`bun fmt`

Format check:

`bun fmt --check`

Lint (warnings fail the check):

`bun lint --max-warnings=0 index.ts src/ tests/`

Formatting and linting use Bun's built-in `bun fmt` and `bun lint` with their default style and rules. Lint warnings fail the check, as they do in CI.

Generate HTML API Documentation:

`bunx typedoc index.ts`

### Debug Logging

Internal framework logging can be enabled by setting the
`DYNAMIC_CLI_FRAMEWORK_DEBUG` environment variable.

The logging implementation will look for an object conforming to the `Logger`
interface and use it if found. If not found, a simple logging implementation
using the `console` object will be used.

Debug logging prints the raw command line arguments (at start up and while
scanning for commands), so it may expose secrets. Once the target command is
known, the values of `SECRET` arguments are replaced with `***` in the logged
parsing output (including invalid arguments), but this should not be relied upon: do not enable debug logging
when passing sensitive values as arguments and do not share debug logs without
reviewing them first.

### Command and Service Validation

By default, commands and services that are built into the CLI or provided by
already installed plugins are not validated as they are loaded. The only
validation that takes place is for commands or services provided by plugins
BEFORE they are installed.

When using `launcher.ts` runtime validation of all commands can be
forced by defining the `DYNAMIC_CLI_FRAMEWORK_VALIDATE_ALL` environment
variable.

Command validation includes:

- ensuring multiple commands in the CLI do not have duplicate names or short
  aliases.
- command options for each command do not include duplicate names or short
  aliases.
- default values for options have the type specified by the option.
- default values for options match an allowable value if specified by the
  option.
- default array values for options are specified only for array options.
- command options for each command do not include duplicate names or short
  aliases.
- only the last positional for a command is defined as a vararg.
- default values for complex options match the nested property hierarchy.
- paths to nested properties of complex options are unique.
