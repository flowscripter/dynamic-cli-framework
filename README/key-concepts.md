# Concepts

The key concepts are:

- Specific command functionality is implemented within one or more [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html)
  instances.
- Generic support functionality is implemented within or or more `Service`
  instances.
- The [`CLI`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/CLI.html) is responsible for:
  - maintaining a [`CommandRegistry`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/CommandRegistry.html) and ensuring the [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) instances it has
    registered are available when scanning and parsing arguments and executing
    specified commands.
  - maintaining a [`ServiceProviderRegistry`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ServiceProviderRegistry.html) and ensuring that services provided
    by each of the registered [`ServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ServiceProvider.html) instances are available for use
    by any invoked [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) via a a [`Context`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Context.html).
- Dynamic plugins (enabled by
  [dynamic-plugin-framework](https://github.com/flowscripter/dynamic-plugin-framework))
  allow:
  - dynamic load and import of [`CommandFactory`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/CommandFactory.html) implementations
    providing one or more [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) implementations.
  - dynamic load and import of [`ServiceProviderFactory`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ServiceProviderFactory.html)
    implementations providing one or more [`ServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ServiceProvider.html) implementations.

The following high-level conceptual diagram illustrates these relationships:

```mermaid
classDiagram
    class CLI {
        <<interface>>
    }

    class CLIConfig {
    }

    class Command {
        <<interface>>
    }

    class ServiceProvider {
        <<interface>>
        serviceId
        servicePriority
    }

    class Context {
        <<interface>>
    }

    class CommandRegistry {
        <<interface>>
    }

    class ServiceProviderRegistry {
        <<interface>>
    }

    class Service {
        <<interface>>
    }

    class Plugin {
        <<interface>>
    }

    class CLIPlugin {
        <<interface>>
    }

    class PluginManager {
    }

    class CommandFactory {
        <<interface>>
    }

    class ServiceProviderFactory {
        <<interface>>
    }

    CLI --> CLIConfig

    CLI --> Context

    CLI --> CommandRegistry

    CommandRegistry --> "*" Command : registers

    ServiceProviderRegistry --> "*" ServiceProvider : registers

    CLI --> "1..*" Command : executes

    Command --> Context : executed within

    Context --> CLIConfig

    Context --> "*" Service : access to

    ServiceProvider --> "*" Service : provides

    CLI --> PluginManager : uses

    CLI-->ServiceProviderRegistry

    PluginManager --> "*" CLIPlugin : registers

    Plugin <|.. CLIPlugin

    CliPlugin --> "0..1" CommandFactory : creates

    CliPlugin --> "0..1" ServiceProviderFactory : creates

    CommandFactory --> "*" Command : builds

    ServiceProviderFactory --> "*" ServiceProvider : builds
```

## Commands

A [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) declares:

- a `name` which is to be used in command line arguments to invoke it.
- a function `execute()` which is invoked if the command is specified. This
  function is invoked with the parsed arguments and a context.
- an optional declaration of arguments it supports.

The sub-types of command are: [`GlobalCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalCommand.html), [`GlobalModifierCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalModifierCommand.html),
[`SubCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/SubCommand.html) and [`GroupCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GroupCommand.html).

The following high-level conceptual diagram illustrates the Command API:

```mermaid
classDiagram
    class Command {
        <<interface>>
        name
        description
        enableConfiguration
    }

    class SubCommand {
        <<interface>>
        execute()
    }

    class GroupCommand {
        <<interface>>
        execute()
    }

    class GlobalCommand {
        <<interface>>
        shortAlias
        execute()
    }

    class GlobalModifierCommand {
        <<interface>>
        executePriority
    }

    class Argument {
        <<interface>>
        type
        allowableValues
        configurationKey
    }

    class SubCommandArgument {
        name
        description
        <<interface>>
    }

    class Option {
        <<interface>>
        shortAlias
        defaultValue
        isOptional
        isArray
    }

    class Positional {
        <<interface>>
        isVarArgMultiple
        isVarArgOptional
    }

    class ComplexOption {
        <<interface>>
    }

    class GlobalCommandArgument {
        <<interface>>
        defaultValue
        isOptional
    }

    class UsageExample {
        description
        exampleArguments
        output
    }

    Argument <|-- SubCommandArgument

    Argument <|-- GlobalCommandArgument

    SubCommandArgument <|-- Option

    SubCommandArgument <|-- Positional

    Option <|-- ComplexOption

    Option "1..*" <-- ComplexOption : properties

    Command <|-- GroupCommand

    Option "0..*" <-- SubCommand

    Positional "0..*" <-- SubCommand

    GlobalCommand --> "0..1" GlobalCommandArgument

    Command <|-- SubCommand

    GlobalCommand <|-- GlobalModifierCommand

    Command <|-- GlobalCommand

    GroupCommand --> "1..*" SubCommand : memberSubCommands

    SubCommand --> "0..*" UsageExample
```

### Global Command

A [`GlobalCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalCommand.html) provides the ability to invoke functionality via a global
argument and one optional value:

    executable --<global_command>[=<value>]

A concrete example:

    myNetworkApp --help=connect

A [`GlobalCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalCommand.html) also supports a short character alias:

    executable -<global_command_short_alias>[=<value>]

A concrete example:

    myNetworkApp -h=connect

### Global Modifier Commands

Any number of [`GlobalModifierCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalModifierCommand.html) instances can be specified as long as they
are accompanied by a [`GlobalCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalCommand.html) or a [`SubCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/SubCommand.html):

    executable --<global_modifier_command_1>[=<global_modifier_command_1_argument>] \
               --<global_modifier_command_2>[=<global_modifier_command_2_argument>] \
               <global_command>[=<value>]

Each [`GlobalModifierCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalModifierCommand.html) will be executed before the single specified
[`GlobalCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalCommand.html) or [`SubCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/SubCommand.html) is executed. This behaviour allows
`GlobalModifierCommands` to modify the context in which later commands execute.

A [`GlobalModifierCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalModifierCommand.html) defines an "execution priority" which is used to
determine the order of execution when multiple `GlobalModifierCommands` are
specified.

A concrete example:

    myNetworkApp --log-level=DEBUG --config=./config.json --help

where:

- `log-level` is a [`GlobalModifierCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalModifierCommand.html) with a value of `DEBUG`
- `config` is a [`GlobalModifierCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalModifierCommand.html) with a value of `./config.json`
- `help` is a [`GlobalCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalCommand.html).

### Sub-Command

A [`SubCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/SubCommand.html) provides the ability to invoke functionality via specifying the
command name followed by any number of option and positional arguments.

A sub-command is invoked as follows:

    executable <sub_command> [sub_command_arguments]

A concrete example:

    myNetworkApp serve --host=localhost

### Group Command

A [`GroupCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GroupCommand.html) allows multiple member [`SubCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/SubCommand.html) instances to be grouped
under a single named group. The name of the [`GroupCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GroupCommand.html) is specified before
the desired member [`SubCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/SubCommand.html) in one of two ways:

    executable <group_command> <member_sub_command> [member_sub_command_arguments]
    executable <group_command>:<member_sub_command> [member_sub_command_arguments]

Some concrete examples:

    myNetworkApp utils ping --host=localhost
    myNetworkApp utils:ping --host=localhost

**NOTE**: A [`GroupCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GroupCommand.html) also provides for it's own logic to be invoked BEFORE
the specified sub-command. However, a [`GroupCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GroupCommand.html) does not support any
arguments itself.

## Global Command and Global Modifier Command Arguments

[`GlobalCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalCommand.html) and [`GlobalModifierCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalModifierCommand.html) instances support the definition of
a single [`GlobalCommandArgument`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalCommandArgument.html) consisting of:

- a type: `NUMBER`, `INTEGER`, `BOOLEAN`, `STRING` or `SECRET`.
- an optional set of allowable values.
- an optional default value.
- whether the value is mandatory.

There are four ways in which these argument values can be specified:

    executable --<global_command>=<value>
    executable --<global_command> <value>
    executable -<global_command_short_alias>=<value>
    executable -<global_command_short_alias> <value>

Some concrete examples:

    myNetworkApp --help=connect
    myNetworkApp --help connect
    myNetworkApp -h=connect
    myNetworkApp -h connect

#### Boolean Values

For boolean options, specifying the value as `true` is not required. All of the
following set the value to `true`:

    executable --<global_command>=true
    executable --<global_command> true
    executable --<global_command>
    executable -<global_command_short_alias>=true
    executable -<global_command_short_alias> true
    executable -<global_command_short_alias>

## Sub-Command Arguments

Arguments for a [`SubCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/SubCommand.html) can take two forms: [`Option`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Option.html) or [`Positional`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Positional.html).

Common to both are the following features:

- a name which must consist of alphanumeric non-whitespace ASCII characters or
  `_` and `-` characters. It cannot start with `-`.
- a type: `NUMBER`, `INTEGER`, `BOOLEAN`, `STRING` or `SECRET`.
- an optional set of valid value choices.

### Options

An `option` argument also provides for:

- a short character alias for the option.
- whether the option is mandatory.
- an optional default value.
- whether the option can be specified more than once (i.e. it is an array value)
- an additional type: `COMPLEX` which allows for nested arguments

There are four ways in which options can be specified:

    executable <sub_command> --<option_name>=<value>
    executable <sub_command> --<option_name> <value>
    executable <sub_command> -<option_short_alias>=<value>
    executable <sub_command> -<option_short_alias> <value>

#### Boolean Values

For boolean options, specifying the value as `true` is not required. All of the
following set the value to `true`:

    executable <sub_command> --<boolean_option_name>=true
    executable <sub_command> --<boolean_option_name> true
    executable <sub_command> --<boolean_option_name>
    executable <sub_command> -<boolean_option_short_alias>=true
    executable <sub_command> -<boolean_option_short_alias> true
    executable <sub_command> -<boolean_option_short_alias>

#### Array Options

For array options, multiple values can be specified using explicit indices:

    executable <sub_command> --<array_option_name>[index]=value --<array_option_name>[index]=value

or with implicit indices:

    executable <sub_command> --<array_option_name>=value --<array_option_name>=value

Some concrete examples:

    myNetworkApp --bind --interface[0]=eth0 --interface[1]=eth1
    myNetworkApp --bind --interface=eth0 --interface=eth1

**NOTE**: When using explicit indices, the indices may be specified in any
order, however specifying a sparse array is not supported:

    myNetworkApp --bind --interface[2]=eth0 --interface[1]=eth1 --interface[0]=eth2
    myNetworkApp --bind --interface[1]=eth0 --interface[2]=eth1 // invalid as index 0 is not specified

**NOTE**: Arrays of arrays are not supported:

    myNetworkApp --bind --interfaces[0][0]=eth0 // invalid as multi-dimensional arrays are not supported

#### Complex Options

For complex options, the path to the desired property is specified using a `.`
separator:

    executable <sub_command> --<parent_option_name>.<property_name>=<value> --<parent_option_name>.<property_name>.<sub-property-name>=<value>
    executable <sub_command> --<parent_option_name>.<property_short_alias>=<value> --<parent_option_short_alias>.<property_name>.<sub-property-name>=<value>

Mixed use of option names and short aliases is supported when specifying nested
complex option properties. If the property specification starts with the root
options's name then `--` must be used; whereas if it starts with the root
option's short alias then `-` must be used. The following are all equivalent:

    --alpha.beta.gamma=1
    --alpha.b.gamma=1
    --alpha.b.g=1
    -a.beta.gamma=1
    -a.beta.g=1
    -a.b.g=1

Implicit and explicit array indexing is supported when specifying nested complex
option properties. However the implicit indexing is only applied to the last
nested property reference. The following are equivalent:

    --foo.bar=1 --foo.bar=2
    --foo.bar[0]=1 --foo.bar[1]=2

If arrays of complex options need to be referenced then explicit indexing is
required. As an example:

    --foo[0].bar=1 --foo[1].bar=2

Some concrete examples:

    myNetworkApp --connect --address.host=127.0.0.1 --address.port=8080
    myNetworkApp --poll --address[0].host=127.0.0.1 --address[0].port=8080 --address[1].host=10.0.10.1 --address[1].port=443

#### Discriminated Complex Options

A complex option can set `discriminator` to the name of one of its properties.
That property must be a simple option with `allowableValues`, and each allowable
value must be the name of another property of the option: a group. A group can
be a simple single-value property or a nested complex option. The value of the
discriminator selects exactly one group:

- the selected group is required, along with its own required properties,
  whatever its `isOptional` says. A missing group or field is a missing value
  error naming it.
- a value for any other group is an illegal value error naming that group.
- an empty `allowableValues` list is allowed (for example when the values come
  from plugins and none are installed). Any value for the option is then an
  illegal value error saying it has no available values.

A declaration that breaks these rules is rejected when the command is
registered.

The option's properties can be given in any order on the command line, so the
discriminator doesn't have to come first. These are equivalent:

    draw --shape.kind=rectangle --shape.rectangle.width=3 --shape.rectangle.height=4
    draw --shape.rectangle.width=3 --shape.rectangle.height=4 --shape.kind=rectangle

When the option is prompted for, the discriminator is asked first (as a choice,
even when there is only one value), then only the selected group: a simple group
as one value, a complex group as its fields, with no `Specify <option>.<group>?`
question. Any other properties of the option follow. With an empty
`allowableValues` list nothing is asked and the command fails with the illegal
value error.

Help lists the groups under a `one of` note on the option, each labelled with
the discriminator value that selects it, e.g. `when kind=rectangle`.

#### Prompting For Complex Options

When a complex option is prompted for, each property is asked in turn. An
optional nested complex option is preceded by a `Specify <path>?` question
(except for the groups of a discriminated option, see above). An optional
property without a default can be skipped by pressing Enter. A property with a
`defaultValue` is always asked, showing the default, and pressing Enter accepts
it.

### Positionals

A `positional` argument is specified by a value which appears at the correct
position in the list of [`SubCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/SubCommand.html) arguments:

    executable <sub_command_name> <positional_1_value> <positional_2_value>

A concrete example:

    myHelloWorldApp say hello

where:

- `say` is a sub-command.
- `hello` is the value for the first positional argument.

#### Varargs Positionals

A `positional` argument also provides for "varargs" support (both optional and
multiple) which allows for zero, one or more entries:

**NOTE**: Only one "varargs" `positional` can be defined and it must be the last
positional expected for the command.

If "varargs" optional is set for `positional_1`, these are both valid:

    executable <sub_command>
    executable <sub_command> <positional_1_value_1>

If "varargs" multiple is set for `positional_1`, these are both valid:

    executable <sub_command> <positional_1_value_1>
    executable <sub_command> <positional_1_value_1> <positional_1_value_2>

If "varargs" optional AND multiple is set for `positional_1`, these are all
valid:

    executable <sub_command>
    executable <sub_command> <positional_1_value_1>
    executable <sub_command> <positional_1_value_1> <positional_1_value_2> <positional_1_value_3>

## Argument Value Types

The supported value types which can be specified for an [`Option`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Option.html), a [`Positional`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Positional.html)
or [`GlobalCommandArgument`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalCommandArgument.html) are:

- `STRING` - a string value where whitespace can be included by using double
  quotes e.g. `myHelloWorldApp say "hello world"`
- `NUMBER` - any number value such as `0.01` or `-10`
- `INTEGER` - any positive or negative integer value. Note that these values
  will still be stored as a JavaScript number and specification as `INTEGER` is
  only used for validation when parsing arguments.
- `BOOLEAN` - string values of `true`, `TRUE`, `false` and `FALSE` are converted
  to a JavaScript boolean value. Specifying just the argument name is also
  sufficient to indicate a value of `true`.
- `SECRET` - a string value which may be specified as an argument (not
  recommended), provided as a response to an argument value prompt, provided as
  a default value in a configuration file (using native OS secret storage
  functionality provided in the ConfigurationService) or sourced from an
  environment variable. A warning is printed (the value is still accepted) when
  a `SECRET` value is specified as a plain argument as it may be exposed via
  shell history and process listings. Parse errors show `***` in place of an
  invalid `SECRET` value. See also the note about debug logging in the
  development documentation.

## Default Argument Values

Support for reading default argument values from a configuration file and/or
environment variables is provided by [`ConfigurationServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/ConfigurationServiceProvider.html).

Usage of configured default values for each [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) is only enabled if
`Command.enableConfiguration` is `true`.

### Configuration File

Default values can be stored in a JSON file which contains a top level
`defaults` property. The second level of properties under `defaults` is used to
refer to each [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) by `Command.name` and the contained values are treated
as command argument values. As an example:

```
{
    "defaults": {
        "subCommand1": {
            "arg1": [
                1,
                2
            ],
            "arg2": {
                "arg3": "foo"
            }
        },
        "subCommand2": {
            "arg4": true
        },
        "globalCommand": "globalArgumentValue"
    }
}
```

The default location of the configuration file is
`<home>/.<application_name>.<extension>` where the extension is `json`, `yaml` or
`toml` depending on the configured format (see below). `<home>` is `$HOME` if it
is set, otherwise the OS user home directory (e.g. `%USERPROFILE%` on Windows,
where `$HOME` is normally not set). If no home directory can be found then no
default configuration will be used. The location of the configuration file can be
modified via the [`ConfigCommand`](https://flowscripter.github.io/dynamic-cli-framework/classes/ConfigCommand.html) global modifier command.

#### Configuration File Format

The file is JSON by default. YAML and TOML are available from separate entry
points, selected with the `configFormat` option of [`BaseCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/BaseCLI.html), [`DefaultRuntimeCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/DefaultRuntimeCLI.html)
or the launcher functions:

```ts
import { tomlFormat } from "@flowscripter/dynamic-cli-framework/toml";

new DefaultRuntimeCLI(cliConfig, {
  configFileSupportEnabled: true,
  configFormat: tomlFormat,
});
```

- `@flowscripter/dynamic-cli-framework/yaml` exports `yamlFormat` and requires
  the `yaml` package.
- `@flowscripter/dynamic-cli-framework/toml` exports `tomlFormat` and requires
  the `@decimalturn/toml-patch` package.

Both packages are optional peer dependencies: install only the one you use. A
host which does not import an entry point does not load or bundle its library.

The format is always the configured one: it is never inferred from a file name
or extension (including for `--config`), and existing files are not migrated
between formats. For YAML and TOML, comments, blank lines and layout in the
existing file are preserved when the framework writes the file back (for
example when key-value data changes). TOML dates and times are not supported as
configuration values.

A custom format can be provided by implementing the exported [`ConfigFormat`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ConfigFormat.html)
interface: `fileExtension`, `parse(text)` returning `{ data, handle }`,
`apply(handle, changes)` returning the updated text (`changes` being the
complete updated data) and `serialize(data)`.

#### Managing Defaults From The Command Line

The `config` group provides commands for managing the `defaults` in the
configuration file. They operate on every registered command with
`enableConfiguration` set (the `config` modifier itself is excluded), including
commands added by plugins. A group member is addressed as `<group>:<member>`.

- `config:get [--command <name>]` lists the configurable commands, their options
  (type, allowable values, range, whether required), the value stored in the file
  and whether an environment variable overrides it. Stored entries for unknown
  commands or options and values of the wrong type are flagged, never removed.
- `config:set --command <name> --option <path> --value <value>` sets one option.
  The value is converted and validated using the option declared by the target
  command (type, allowable values, range and custom validators) but required
  checks are not applied, so a single option of many may be set. Nested and array
  elements use the same path syntax as command line arguments
  (`address.port`, `interface[0]`). A whole array or complex option is set with a
  JSON value. Omit `--option` for a global command.
- `config:unset --command <name> [--option <path>]` removes one option (or all
  defaults of the command) and the OS secret any removed value refers to.
  Array elements cannot be unset individually.
- `config:dump` prints the configuration with secrets masked.

`config:set` prompts when prompting is available: for the command if
`--command` is missing, for every mandatory option (non-optional, no default) if
only `--command` is given, and for the value if `--option` is given without
`--value`. Otherwise it fails listing what is missing. The file is created at the
default location if it does not exist; an explicit `--config` path must exist.

SECRET options are stored in the OS secret store and only a
`__SECRET__:<name>` reference is written to the file. `config:set` refuses to
store a SECRET if `secretServiceEnabled` is false. Provide secrets via the prompt
or pipe them with `--value-stdin` (one value, a single trailing newline removed,
only when stdin is not a TTY). Passing a SECRET with `--value` works but warns
on an interactive terminal as the value can leak through shell history, process
listings and debug logs. A SECRET inside a whole-value JSON for an array or
complex option is rejected: set each secret property individually. `config:get`
and `config:dump` mask SECRET values, and `config:set` parse errors don't print
the `--value` value when `--command` and `--option` name a SECRET option (or a global
command whose argument is a SECRET).

As a concrete example, the following command line:

`myNetworkApp --connect --address.host=127.0.0.1 --address.port=8080`

is equivalent to specifying default values for the `address.host` and
`address.port` arguments in the configuration file `$HOME/.myNetworkApp.json`:

```
{
    "defaults": {
        "connect": {
            "address.host": "127.0.0.1",
            "address.port": 8080
        }
    }
}
```

and using the command line:

`myNetworkApp --connect`

These defaults can then be overridden on the command line:

`myNetworkApp --connect --address.host=192.168.1.1`

### Environment Variables

Default values are also sourced from environment variable values. Any values set
by environment variables will override those sourced from a configuration file.
Any values set on the command line override environment variable and
configuration file values.

The optional `Argument.configurationKey` value is a configuration key to use for
the argument. It must consist of alphanumeric non-whitespace uppercase ASCII or
`_` characters and must not start with a digit.

If not specified a default configuration key is determined as follows:

The `Argument.name` is capitalized and any `-` characters are replaced with `_`
characters. If the result starts with a digit, it is prefixed with `_`. Some
examples:

- name: `FooBar` => default configuration key: `FOOBAR`
- name: `Hello-World-` => default configuration key: `HELLO_WORLD_`
- name: `3` => default configuration key: `_3`

**NOTE**: Regardless of whether a `configurationKey` is specified, or the
default is relied upon, it will only be used if the parent [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) has
`Command.enableConfiguration` specified as `true`.

The full key for an argument (or a nested option in a complex option) is
determined as follows:

- Nested argument configuration keys are concatenated with a `_` separator.
- Any arguments which support array values must by suffixed with `_` and an
  explicit array index.
- If the root argument in the path does not use a custom
  `Argument.configurationKey` then the key path is additionally suffixed with
  the `CLIConfig.name` and the `Command.name` with `_` separators.

This is best explained with examples...

Examples for no custom configuration key:

- executable: `MyCLI`, command: `command1`, simple argument: `arg1` =>
  environment variable: `MYCLI_COMMAND1_ARG1`
- executable: `MyCLI`, command: `command1`, array argument referring to the 1st
  element: `arg2[0]` => environment variable: `MYCLI_COMMAND1_ARG2_0`
- executable: `MyCLI`, command: `command1`, argument name: `3` (this is a digit
  so it is by default suffixed with `_`) => environment variable:
  `MYCLI_COMMAND1__3`
- executable: `MyCLI`, command: `command1`, nested option: `arg1.arg2` =>
  environment variable: `MYCLI_COMMAND1_ARG1_ARG2`
- executable: `MyCLI`, command: `command1`, nested option with both levels being
  arrays and referring to the 2nd element of each: `arg1[1].arg2[1]` =>
  environment variable: `MYCLI_COMMAND1_ARG1_1_ARG2_1`

Examples for custom configuration key at the root level (and therefore not
prefixed with CLI and command names):

- executable: `MyCLI`, command: `command1`, simple argument: `arg1` with
  configuration key: `FOO` => environment variable: `FOO`
- executable: `MyCLI`, command: `command1`, array argument referring to the 1st
  element: `arg2[0]` and with configuration key: `BAR` => environment variable:
  `BAR_0`

Examples for custom configuration key NOT at the root level (and therefore
prefixed with CLI and command names) examples:

- executable: `MyCLI`, command: `command1`, nested option: `arg1.arg2` with
  `arg2` configuration key: `FOO` => environment variable:
  `MYCLI_COMMAND1_ARG1_FOO`
- executable: `MyCLI`, command: `command1`, nested option with both levels being
  arrays and referring to the 2nd element of each: `arg1[1].arg2[1]` and with
  arg2 configuration key: `BAR` => environment variable:
  `MYCLI_COMMAND1_ARG1_1_BAR_1`

As a concrete example, the following command line:

`myNetworkApp --connect --address.host=127.0.0.1 --address.port=8080`

is equivalent to defining the following environment variables:

- `MYNETWORKAPP_CONNECT_ADDRESS_HOST=127.0.0.1`
- `MYNETWORKAPP_CONNECT_ADDRESS_PORT=8080`

and using the command line:

`myNetworkApp --connect`

**NOTE**: For boolean values, defining the environment variable with ANY value
is equivalent to setting it to `true`. All of the following set the value to
`true`:

    NO_COLOR=1
    NO_COLOR=true
    NO_COLOR=false // sets the value to true as the environment variable has a value set!

To specify the value as `false`, set the environment variable to be an empty
string e.g.

    NO_COLOR= // sets the value to false

### Configured Value Merging

Any configured values are merged with parsed values before being validated based
on their associated argument definitions.

The following logic is applied during merging of configured and parsed values:

**Configured primitive values are used unless overridden by parsed values**

Example:

    configured: { "foo": "bar" }
    parsed:     undefined
    result:     { "foo": "bar1" }

Example:

    configured: { "foo": "bar" }
    parsed:     { "foo": "bar1" }
    result:     { "foo": "bar1" }

**Configured complex values are merged (union of unique property names) or
overridden (replacement of duplicate property names) by parsed values**

Example:

    configured: { "foo": { "a": 1, "b": 2 } }
    parsed:     { "foo": { "a": 3, "c": 4 } }
    result:     { "foo": { "a": 1, "b": 2, "c": 4 } }

**Configured array values are merged (for unique indices) or overridden
(replacement of duplicate indices) by parsed values**

Example:

    configured: { "foo": [ 0, 1, 2, 3 ] }
    parsed:     { "foo": [ 0, 4, 2 ] }
    result:     { "foo": [ 0, 4, 2, 3 ] }

Example:

    configured: { "foo": [ 0, 1, 2, 3 ] }
    parsed:     { "foo": [ 0, undefined, 2 ] }
    result:     { "foo": [ 0, 4, 2, 3 ] }

Example:

    configured: { "foo": [ { "a": 1 }, { "a": 2 }, { "a": 3 }, { "a": 4 } ] }
    parsed:     { "foo": [ { "a": 5 }, undefined, { "a": 6, "b": 7 } ] }
    result:     { "foo": [ { "a": 5 }, { "a": 2 }, { "a": 6, "b": 7 }, { "a": 4 } ] }

## Argument Value Validation

After parsing of specified arguments, merging with configured defaults and
assigning values to relevant command arguments, values are validated based on
the argument definitions.

The following scenarios produce validation errors:

- **Missing Value**: If an argument is not optional and no value has been
  provided.
- **Incorrect Value Type**: The value specified was not the correct type for the
  argument. e.g. `foo` cannot be provided for a boolean argument, nor for a
  complex object argument.
- **Illegal Multiple Values**: The argument does not support multiple values but
  multiple values have been provided.
- **Illegal Value**: If the argument defines possible allowable values and the
  value provided is not one of these.
- **Illegal Sparse Array**: If multiple values were specified using array
  indices and this resulted in empty entries in the array of values.
- **Unknown Property**: If the value provided is for a property which is not
  defined on a complex object argument.
- **Nesting Depth Exceeded**: If there is an attempt specify a complex option
  property at a nesting depth more than the maximum (10).
- **Array Size Exceeded**: If there is an attempt set more than the maximum
  (255) number of values for an array option.
- **Option Is Complex**: If the argument attempts to set a value on a complex
  option rather than on a primitive option or a primitive property of a complex
  option.
- **Custom Validation**: If the argument defines a custom `validate` function
  and the value (after passing all built-in validations) fails the custom
  validation check. The error message provided by the custom validator is
  included in the error output.

Validation of a command's arguments happens in two phases. First, every
argument is checked against the built-in rules above. Only if all arguments pass
are the custom `validate` functions invoked, in declaration order (options, then
positionals) and, for complex options, bottom-up and depth-first. Each custom
validator receives the value and a [`ValidationContext`](https://flowscripter.github.io/dynamic-cli-framework-api/interfaces/ValidationContext.html) with the `argument`
being validated, its `path` (e.g. `address[1].port`), the `command` and
`values`: all converted values of the command (or, for a global command, its
single value), including those from configuration, environment variables and
defaults. This allows validation of values which depend on one another,
independent of declaration order. A validator which only needs its own value may
declare just the first parameter.

Values entered via the [`ArgumentPrompterService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ArgumentPrompterService.html) are checked by the same custom
validators as they are prompted for, with `values` containing the values
provided so far. Once prompting is complete, all of the command's values are
validated again exactly as command line values are, including every custom
validator of a complex option and its properties. A prompted value that fails
is reported as the same invalid argument error, and the command does not run.
