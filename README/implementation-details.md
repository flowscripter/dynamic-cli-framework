# Implementation Details

The following diagram provides an overview of the main internal modules and
classes:

```mermaid
classDiagram

    class parser {
    }

    class scanner {
    }

    class Context {
        <<interface>>
    }

    class CLI {
        <<interface>>
    }

    class runner {
    }

    class BaseCLI {
    }

    class Command {
        <<interface>>
    }

    class DefaultCommandRegistry {
    }

    class launcher {
    }

    class DefaultServiceProviderRegistry {
    }

    class ServiceProvider {
        <<interface>>
    }

    class DefaultContext {
    }

    class CommandRegistry {
        <<interface>>
    }

    class ServiceProviderRegistry {
        <<interface>>
    }

    class CLIConfig {
    }

    class ServiceXYZ {
    }

    class DefaultRuntimeCLI {
    }

    class PluginServiceProvider {
    }

    class MarketplacePluginManager {
        <<interface>>
    }

    class Plugin {
        <<interface>>
    }

    class CLIPlugin {
        <<interface>>
    }

    class CommandFactory {
        <<interface>>
    }

    class ServiceProviderFactory {
        <<interface>>
    }

    class HttpPluginManager {
    }

    class NpmPluginManager {
    }

    runner --> scanner

    runner --> parser

    CLI <|.. BaseCLI

    BaseCLI <|-- DefaultRuntimeCLI

    runner --> Context

    runner --> CommandRegistry

    runner --> ServiceProviderRegistry

    ServiceProviderRegistry <|.. DefaultServiceProviderRegistry

    ServiceProviderRegistry --> "0..*" ServiceProvider : registers

    BaseCLI --> DefaultCommandRegistry

    CommandRegistry <|.. DefaultCommandRegistry

    CommandRegistry --> "0..*" Command : registers

    runner --> "0..1" Command : defaultCommand

    Context <|.. DefaultContext

    BaseCLI --> DefaultContext

    BaseCLI --> DefaultServiceProviderRegistry

    Context --> CLIConfig

    BaseCLI --> CLIConfig

    Context --> ServiceProviderRegistry

    ServiceProvider --> ServiceXYZ : provides

    Context --> ServiceXYZ : access to

    DefaultRuntimeCLI <-- launcher : instantiates

    BaseCLI --> PluginServiceProvider : constructs when\npluginServiceEnabled

    PluginServiceProvider --> MarketplacePluginManager

    CLIPlugin --> "0..1" CommandFactory : creates

    CLIPlugin --> "0..1" ServiceProviderFactory : creates

    Plugin <|.. CLIPlugin

    MarketplacePluginManager <|.. HttpPluginManager

    MarketplacePluginManager <|.. NpmPluginManager

    MarketplacePluginManager --> "*" Plugin : installs and loads

    PluginServiceProvider --> ServiceProviderRegistry : registers ServiceProviders

    PluginServiceProvider --> CommandRegistry : registers Commands

    CommandFactory --> "*" Command : builds

    ServiceProviderFactory --> "*" ServiceProvider : builds
```

### `launcher`

The standard way to make use of the framework is to import `launcher` and use
one of the two helper functions it provides:

- [`launchSingleCommandCLI`](https://flowscripter.github.io/dynamic-cli-framework/functions/launchSingleCommandCLI.html)
- [`launchMultiCommandCLI`](https://flowscripter.github.io/dynamic-cli-framework/functions/launchMultiCommandCLI.html)

These allow a CLI implementor to specify [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) instances to use together
with basic CLI details such as name and description.

### `CLI`

The [`CLI`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/CLI.html) interface has the simple responsibility of taking a [`CLIConfig`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/CLIConfig.html) and a
list of user specified command line arguments which it should then parse and
execute any valid specified [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) it discovers.

#### `BaseCLI`

The [`BaseCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/BaseCLI.html) class provides a base implementation of the [`CLI`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/CLI.html) interface which
supports both single command and multiple sub-command CLI scenarios. It provides
the ability to add any number of [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) and [`ServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ServiceProvider.html) instances.

If only one command is provided, [`BaseCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/BaseCLI.html) will operate as a single command CLI
and the provided command will be set as a default command. If more than one
command is added, [`BaseCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/BaseCLI.html) will operate as a multi-command CLI. In this case
the default command will be set to a help command. In the case of no command
being specified or a parse error occurring, appropriate help will be displayed.

By default the [`BaseCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/BaseCLI.html) adds the following [`ServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ServiceProvider.html) implementations
(these are documented in further detail below):

- [`ShutdownServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/ShutdownServiceProvider.html) allowing CLI shutdown hooks to be registered.
- [`StartupServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/StartupServiceProvider.html) allowing [`StartupTask`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/StartupTask.html)s to be registered (e.g. via
  `BaseCLI.addStartupTask` or the `startupTasks` parameter of the launcher
  functions), run in priority order alongside every registered
  [`ServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ServiceProvider.html)'s `initService()` call.
- [`ConfigurationServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/ConfigurationServiceProvider.html) allowing argument value defaults to be loaded
  from a configuration file or environment variables.
- [`KeyValueServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/KeyValueServiceProvider.html) providing a key-value store service, scoped to the
  current [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) or service/task being executed, backed by the same
  configuration file managed by [`ConfigurationServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/ConfigurationServiceProvider.html).
- [`PrinterServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/PrinterServiceProvider.html) allowing CLI output to stdout and stderr writable
  streams.

By default the [`BaseCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/BaseCLI.html) adds the following [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) implementations (these are
documented in further detail below):

- Appropriate help commands depending on whether the CLI is configured with a
  single command or multiple sub-command.
- commands provided by the [`ConfigurationServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/ConfigurationServiceProvider.html).
- commands provided by the [`PrinterServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/PrinterServiceProvider.html).
- `VersionCommand`

#### `DefaultRuntimeCLI`

[`DefaultRuntimeCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/DefaultRuntimeCLI.html) is a simple extension to [`BaseCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/BaseCLI.html) which uses NodeJS
specific APIs to access the command line arguments, stdout and stderr streams
and to exit the process.

#### `PluginServiceProvider`

Plugin support is provided as an opt-in [`ServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ServiceProvider.html), following the same
pattern as [`SpawnServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/SpawnServiceProvider.html) and `UpgradeServiceProvider`. When
`pluginServiceEnabled` is set in [`BaseCLIFeatureOptions`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/BaseCLIFeatureOptions.html), [`BaseCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/BaseCLI.html) constructs a
[`PluginServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/PluginServiceProvider.html), handing it direct references to its own internal
`DefaultCommandRegistry` and `DefaultServiceProviderRegistry` instances. This
requires no changes to [`DefaultRuntimeCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/DefaultRuntimeCLI.html) and no separate CLI subclass.

`PluginServiceProvider.getServiceInfo()` constructs a `DefaultPluginService`
(wrapping a [`MarketplacePluginManager`](https://flowscripter.github.io/dynamic-plugin-framework/interfaces/MarketplacePluginManager.html) built from the configured remote and
local plugin repository configuration) and provides the `plugin` group command
with `plugin:list`, `plugin:info`, `plugin:add`, `plugin:remove`, `plugin:search` and
`plugin:upgrade` sub-commands.

`PluginServiceProvider.initService()` applies any [`KeyValueService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/KeyValueService.html) overrides of
the default repository configuration, wires up [`SpawnCapable`](https://flowscripter.github.io/dynamic-plugin-framework/interfaces/SpawnCapable.html)/[`FetchCapable`](https://flowscripter.github.io/dynamic-plugin-framework/interfaces/FetchCapable.html)
support on the [`MarketplacePluginManager`](https://flowscripter.github.io/dynamic-plugin-framework/interfaces/MarketplacePluginManager.html) if available, then discovers all
locally installed plugins and registers their commands and service providers
directly into the `DefaultCommandRegistry`/`DefaultServiceProviderRegistry`
instances passed to it at construction time. Because a [`ServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ServiceProvider.html) added
to `DefaultServiceProviderRegistry` during another provider's `initService()`
call is picked up by the same in-progress `runner` loop (the loop iterates the
live, sorted array returned by `getServiceProviders()`), plugin-provided service
providers still have their own `initService()` invoked by `runner` - but since
they weren't present at the time `BaseCLI.run()` called `getServiceInfo()` on
every registered provider (this happens before `runner` starts), their own
`getServiceInfo()` is instead called manually by [`PluginServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/PluginServiceProvider.html), which
also registers the resulting service instance and commands by hand.

`initService()` records, per plugin ID (taken from the plugin manager's
`<repositoryIndex>:<pluginId>:<extensionId>` extension handle), the command
names and service IDs it registered. If instantiating an extension, or getting
its commands or service info, throws, nothing from that extension is
registered: the error is recorded against the plugin and printed as a warning,
and startup continues. `plugin:info` reads these records through
`DefaultPluginService.getLoadedExtensions()`, so it shows what was loaded
without instantiating the plugin a second time.

The following sequence diagram illustrates the plugin discovery flow in
`initService()`:

```mermaid
sequenceDiagram
    participant runner
    participant PluginServiceProvider
    participant MarketplacePluginManager
    participant CommandFactory
    participant ServiceProviderFactory
    participant DefaultCommandRegistry
    participant DefaultServiceProviderRegistry

    runner->>PluginServiceProvider: initService(context)
    PluginServiceProvider->>MarketplacePluginManager: registerExtensions(COMMAND_FACTORY_EP)
    PluginServiceProvider->>MarketplacePluginManager: registerExtensions(SP_FACTORY_EP)
    PluginServiceProvider->>MarketplacePluginManager: getRegisteredExtensions(COMMAND_FACTORY_EP)
    loop for each command factory extension
        PluginServiceProvider->>MarketplacePluginManager: instantiate(handle)
        MarketplacePluginManager-->>PluginServiceProvider: CommandFactory
        PluginServiceProvider->>CommandFactory: getCommands()
        CommandFactory-->>PluginServiceProvider: Command[]
        PluginServiceProvider->>DefaultCommandRegistry: addCommand(cmd) for each
    end
    PluginServiceProvider->>MarketplacePluginManager: getRegisteredExtensions(SP_FACTORY_EP)
    loop for each SP factory extension
        PluginServiceProvider->>MarketplacePluginManager: instantiate(handle)
        MarketplacePluginManager-->>PluginServiceProvider: ServiceProviderFactory
        PluginServiceProvider->>ServiceProviderFactory: getServiceProviders()
        ServiceProviderFactory-->>PluginServiceProvider: ServiceProvider[]
        loop for each discovered ServiceProvider
            PluginServiceProvider->>PluginServiceProvider: sp.getServiceInfo(cliConfig)
            PluginServiceProvider->>DefaultCommandRegistry: addCommand(cmd) for each
            PluginServiceProvider->>DefaultServiceProviderRegistry: addServiceProvider(sp)
        end
    end
    Note over DefaultServiceProviderRegistry: runner's own in-progress loop\nwill call sp.initService() for\neach newly added ServiceProvider
```

### `runner`

Core CLI behaviour is provided by a `runner` implementation which is responsible
for parsing arguments, determining which [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) instances to execute and then
executing them.

The `runner` implementation supports specification of a default command which
should be executed if no command names are parsed on the command line. In this
scenario, any arguments provided will also be parsed as possible arguments for
the default command.

The logic for the `runner` is somewhat complex as it allows for the prioritised
execution of [`GlobalModifierCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalModifierCommand.html) instances and the prioritised running of
[`StartupTask`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/StartupTask.html)s. Every registered [`ServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ServiceProvider.html)'s `initService()` call is
itself wrapped as a [`StartupTask`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/StartupTask.html) and merged, in priority order, with any
directly-registered [`StartupTask`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/StartupTask.html)s (e.g. the banner task built by
[`createBannerStartupTask`](https://flowscripter.github.io/dynamic-cli-framework/functions/createBannerStartupTask.html)) into a single sequence. One reason for the
prioritisation is to allow the [`ConfigurationServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/ConfigurationServiceProvider.html) to be
initialised first and for the resulting configuration to be available to
other [`ServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ServiceProvider.html)s/[`StartupTask`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/StartupTask.html)s which are yet to run.

Each task's `mode` (defaulting to `"blocking"`, which is how every
[`ServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ServiceProvider.html)'s `initService()` behaves) determines whether the `runner`
awaits it before moving to the next lower-priority task, or fires it without
awaiting (`"background"`, with errors logged rather than propagated).

At shutdown, before the key-value configuration is flushed, the CLI waits up to
1 second for any background tasks still in flight so that their results can be
persisted. Tasks still running when that grace period expires are abandoned. Set
`DYNAMIC_CLI_FRAMEWORK_DEBUG=1` to log each background task's start, completion,
failure and abandonment along with its ID.

The following activity diagram illustrates the `runner` logic:

```mermaid
flowchart TD
    A([start])

    subgraph 1 ["for each StartupTask in priority order (ServiceProvider.initService or a directly-registered task, e.g. banner):"]

        B([scan args for task's\nGlobalModifierCommand clauses])

        subgraph 2 [for each discovered clause:]
            C([set default\narg values])
            D([parse args])
            E([add to list of\nGlobalModifierCommands\nclauses to execute])
        end

        F([scan default arg values for task's\nGlobalModifierCommand clauses])

        subgraph 3 [for each discovered clause:]
            G([parse args])
            H([add to list of\nGlobalModifierCommands\nclauses to execute])
        end

        I([order GlobalModifierCommands\nclauses by executePriority])

        subgraph 4 [for each discovered clause:]
            J([execute GlobalModifierCommand])
        end

        K([run task: await if mode is\nblocking, else fire without\nawaiting if background])
    end

    L([scan args for non-StartupTask\nGlobalModifierCommand clauses])

    subgraph 5 [for each discovered clause:]
        M([set default\narg values])
        N([parse args])
        O([add to list of\nGlobalModifierCommands\nclauses to execute])
    end

    P([scan default arg values for non-ServiceProvider\nGlobalModifierCommand clauses])

    subgraph 6 [for each discovered clause:]
        Q([parse args])
        R([add to list of\nGlobalModifierCommands\nclauses to execute])
    end

    S([order GlobalModifierCommands\nclauses by executePriority])

    subgraph 7 [for each discovered clause:]
        T([execute GlobalModifierCommand])
    end

    U([scan args for non-modifier Command clause])

    V{clause found?}
        V1([set default\narg values])
        V2([parse args])
        V3([execute\nnon-modifier Command])
    W{default\nnon-modifier Command\nprovided?}
        W1([scan args for\nnon-modifier Command clause])
        W2{clause\nfound?}
            W21([set default\narg values])
            W22([parse args])
            W23{valid?}
                W24([execute\nnon-modifier Command])
        W3([set default\narg values])
        W31{valid?}
            W32([execute\nnon-modifier Command])

    Z([end])

    C --> D
    D --> E

    G --> H

    M --> N
    N --> O

    Q --> R

    A --> 1
    B --> 2
    2 --> F
    F --> 3
    3 --> I
    I --> 4
    4 --> K
    1 --> L
    L --> 5
    5 --> P
    P --> 6
    6 --> S
    S --> 7
    7 --> U
    U --> V
    V --> |yes|V1
    V --> |no|W
    W --> |yes|W1
    W --> |no|Z

    V1 --> V2
    V2 --> V3
    V3 --> Z

    W1 --> W2
    W2 --> |yes|W21
    W2 --> |no|W3

    W21 --> W22
    W22 --> W23

    W23 --> |yes|W24
    W23 --> |no|Z

    W24 --> Z

    W3 --> W31
    W31 --> |yes|W32
    W31 --> |no|Z

    W32 --> Z
```

### `scanner`

The `runner` defers to a `scanner` implementation which scans arguments for
potential `CommandClause` instances e.g. a `Command.name` followed by potential
arguments for that command..

### `parser`

The `runner` defers to a `parser` implementation which performs the actual
argument parsing based on the `CommandClause` instances returned from the
`scanner`.

The following parsing rules apply:

**Arguments Must Follow Command**

All arguments for a command are expected to FOLLOW the command i.e. this is
**NOT** valid:

    executable <sub_command_argument> <sub_command> // not valid

**Arbitrary Option Order**

The order of options for a particular command is not important i.e. these are
equivalent:

    executable <sub_command> --<option_1_name> <option_1_value> --<option_2_name> <option_2_value>
    executable <sub_command> --<option_2_name> <option_2_value> --<option_1_name> <option_1_value>

**Arbitrary Command Order**

The order of commands is not important i.e. these are equivalent:

    executable <sub_command> [sub_command_arguments] --<modifier_command_1> [modifier_command_1_arguments] \
               --<modifier_command_2> [modifier_command_2_arguments]
    executable --<modifier_command_1> [modifier_command_1_arguments] <sub_command> [sub_command_arguments] \
               --<modifier_command_2> [modifier_command_2_arguments]

**No Command Interleaving**

Arguments for commands cannot be interleaved with other commands i.e. this is
**NOT** valid:

    executable --<modifier_command> <sub_command> [sub_command_arguments] [modifier_command_arguments] // not valid

**Single Command**

Apart from global modifier commands, there is expected to be only one command
specified i.e. these will **NOT** work as intended:

    // not valid - sub-command 2 and arguments will be treated as trailing arguments of sub-command 1.
    executable <sub_command_1> [sub_command_1_arguments] <sub_command_2> [sub_command_2_arguments]

    // not valid - sub-command and arguments will be treated as trailing arguments of global command.
    executable --<global_command> <sub_command> [sub_command_arguments]

**Group Command**

A group command name must always be following immediately by a container
sub-command name i.e. these are **NOT** valid:

    executable <member_sub_command> <group_command> // not valid
    executable <group_command> <global_command> <member_sub_command> // not valid

**Unused Leading and Trailing Arguments**

Any leading arguments which appear BEFORE an identified command name are
retained. Any trailing arguments which appear after an identified name which are
not consumed when parsing the command arguments are also retained.

Once a command has been identified and parsed any retained arguments are
considered unused and a warning is output.

A global modifier command which requires a (non-boolean) value but is given
none on the command line is a parse error (missing value), even if its argument
has a default value or a configured value. Specifying the modifier implies an
attempt to override the default, so for example `executable --version --theme`
reports a `(missing value)` parse error for `theme` and does not output the
version. Default and configured values apply only when the modifier is not
specified.

If a command is NOT identified, any retained arguments are considered potential
arguments for a default command if it has been configured. This behaviour means
the following are equivalent:

    executable <default_command_argument> --<modifier_command_name> <modifier_command_argument>
    executable --<modifier_command_name> <modifier_command_argument> <default_command_argument>

**Prompted Values**

When parsing reports only missing values and an [`ArgumentPrompterService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ArgumentPrompterService.html) is
available, the `runner` prompts for them and then passes the completed values
through the `parser`'s `validateParseResultValues()`. This runs the same
built-in and custom validation as for command line values, so a prompted value
that fails produces the normal parse error output and a `PARSE_ERROR` run state,
and the command is not executed.

### Command Execution

A [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) is executed via the implemented function:

    execute(argumentValues: Values, context: Context): Promise<void>;

The [`Context`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Context.html) instance allow access to the [`CLIConfig`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/CLIConfig.html) and the ability to access
services by registered service IDs.

The [`Values`](https://flowscripter.github.io/dynamic-cli-framework/types/Values.html) instance provides access to the populated and validated
arguments for the command. These values are provided either:

- as a single key-value pair in the form `commandName: globalArgumentValue` for
  a [`GlobalCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalCommand.html) or a [`GlobalModifierCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalModifierCommand.html).
- as a complex nested key-value structure mirroring the defined [`Option`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Option.html) and
  [`Positional`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Positional.html) instances of a [`SubCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/SubCommand.html)

As an example, if a [`GlobalModifierCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/GlobalModifierCommand.html) is defined as follows:

```
const globalModifierCommand: GlobalModifierCommand = {
  name: "log-level",
  argument: {
    name: "level",
    type: ValueTypeName.STRING,
  },
  executePriority: 1,
  execute: (argumentValues: Values, context: Context) => Promise.resolve()
};
```

and a [`SubCommand`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/SubCommand.html) is defined as follows:

```
const subCommand: SubCommand = {
  name: "connect",
  options: [
    {
      name: "address",
      type: ComplexValueTypeName.COMPLEX,
      properties: [
        {
          name: "host",
          type: ValueTypeName.STRING
        },
        {
          name: "port",
          type: ValueTypeName.NUMBER
        }
      ]
    }
  ],
  positionals: [
    {
      name: "retryOnError",
      type: ValueTypeName.BOOLEAN
    }
  ],
  execute: (argumentValues: Values, context: Context) => Promise.resolve()
};
```

when the following command line arguments are specified:

`myNetworkApp --connect --address.host=127.0.0.1 --address.port=8080 true --log-level=DEBUG`

then the [`Values`](https://flowscripter.github.io/dynamic-cli-framework/types/Values.html) passed to the `globalModifierCommand.execute(...)`
function would be:

```
{
  "log-level": "DEBUG"
}
```

and the [`Values`](https://flowscripter.github.io/dynamic-cli-framework/types/Values.html) passed to the `subCommand.execute(...)` function would
be:

```
{
  address: {
    host: "127.0.0.1",
    port: 8080
  },
  retryOnError: true
}
```
