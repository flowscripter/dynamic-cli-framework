# dynamic-cli-framework

[![version](https://raw.githubusercontent.com/flowscripter/dynamic-cli-framework/badges/version.svg)](https://github.com/flowscripter/dynamic-cli-framework/releases)
[![build](https://github.com/flowscripter/dynamic-cli-framework/actions/workflows/release-bun-library.yml/badge.svg?branch=main)](https://github.com/flowscripter/dynamic-cli-framework/actions/workflows/release-bun-library.yml?query=branch%3Amain+is%3Asuccess)
[![coverage](https://raw.githubusercontent.com/flowscripter/dynamic-cli-framework/badges/coverage.svg)](https://github.com/flowscripter/dynamic-cli-framework/blob/badges/coverage.md)
[![docs](https://raw.githubusercontent.com/flowscripter/dynamic-cli-framework/badges/docs.svg)](https://flowscripter.github.io/dynamic-cli-framework/index.html)
[![license](https://raw.githubusercontent.com/flowscripter/dynamic-cli-framework/badges/license.svg)](https://github.com/flowscripter/dynamic-cli-framework/blob/main/LICENSE)

> A framework for developing CLI applications which supports dynamic discovery
> and installation of new commands

## Key Features

- Flexible CLI definitions:
  - a single default global command with global arguments e.g.
    `executable [global_arguments]`
  - multiple sub-commands with sub-command based arguments e.g.
    `executable <sub_command> [sub_command_arguments]`
  - multiple grouped member sub-commands with member sub-command based arguments
    e.g.
    `executable <group_command> <member_sub_command> [member_sub_command_arguments]`
  - A mix of the above!
- Support for both named option and position based arguments e.g.
  `executable --<option_name>=<option_value> <positional_value>`
- Support for specifying multiple values for:
  - named options arguments via either:
    - implicitly indexed repeated arguments e.g.
      `executable --<option_name>=<option_value_1> --<option_name>=<option_value_2>`
    - or explicitly indexed arguments e.g.
      `executable --<option_name>[0]=<option_value_1> --<option_name>[1]=<option_value_2>`
  - position based arguments ("varargs") e.g.
    `executable <positional_1_value_1> <positional_1_value_2>`
- Support for complex nested options e.g.
  `executable --<option_name>.<property_1_name>=<property_1_value> --<option_name>.<property_1>.<property_1_a>=<property_1_a_value>`
- Support (optional) for persisted configuration and environment variables to
  specify command argument defaults.
- Core (but optional) commands for help, logging level and version management.
- Core (but optional) services for color output (foreground and background),
  syntax highlighting, pretty printing, table and tree structure rendering,
  configuration management, and user input prompting.
- Support for blocking and non-blocking startup tasks.
- Graceful signal handling (SIGINT/SIGTERM) with shutdown hooks, cooperative
  cancellation for long-running commands, and triple-interrupt force exit.
- Graceful degradation when piped or run non-interactively: color,
  hyperlinks, prompting, spinners/progress bars and image rendering are
  automatically disabled based on which of `stdin`/`stdout`/`stderr` are TTYs.
- Core (but optional) support for dynamic discovery and installation of commands
  and services using
  [dynamic-plugin-framework](https://github.com/flowscripter/dynamic-plugin-framework)
- Core (but optional) `repl` and `script` commands which evaluate JavaScript and
  TypeScript with the CLI's context as a global and installed plugins
  importable by package name.
- Minimal dependencies.
- Bun based.
- Based on native JavaScript modules.
- Written in Typescript.
- Compiled to a binary executable using a Bun runtime.

## Usage Examples

The following example projects are available:

- [example-cli](https://github.com/flowscripter/example-cli) is an example CLI
  application based on this framework.
- [mpeg-sdl-tool](https://github.com/flowscripter/mpeg-sdl-tool) is a real world
  use case CLI application based on this framework.
- [example-cli-plugin](https://github.com/flowscripter/example-cli-plugin) is an
  example command and service plugin based on this framework.

## Further Details

- [Key Concepts](./README/key-concepts.md)
- [Implementation Details](./README/implementation-details.md)
- [Core Service Providers](./README/core-service-providers.md)
- [Core Commands](./README/core-commands.md)
- [Plugins](./README/plugins.md)
- [Startup Tasks](./README/startup-tasks.md)
- [Development](./README/development.md)
- [API Documentation](https://flowscripter.github.io/dynamic-cli-framework/index.html)

## Design Records

- [Architecture decision records](design/adr/) for decisions specific to this repo
- [Change specs and plans](design/changes/) from the agentic development workflow

## License

MIT © Flowscripter
