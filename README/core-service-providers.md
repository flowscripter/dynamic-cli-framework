# Core Service Providers

The core [`ServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ServiceProvider.html) implementations (and the service and [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html)
implementations they provide) built into the framework are:

## `ArgumentPrompterServiceProvider`

Provides:

- [`ArgumentPrompterService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ArgumentPrompterService.html) which automatically prompts the user for missing
  mandatory arguments when all parse errors are of type `MISSING_VALUE`. Derives
  the appropriate prompt type from the argument definition: boolean arguments
  become toggle prompts, arguments with allowable values become single select
  prompts, and other arguments become text entry prompts. Handles complex
  options by prompting for each nested property and array/vararg arguments by
  repeating prompts with an "add another?" confirmation. Within a complex
  option, an optional property without a default can be skipped (Enter on an
  empty text prompt, or the "(skip)" choice of a selection) and is then left
  unset, and an optional nested complex option is only prompted for after a
  "Specify ...?" confirmation.
- `promptForArguments(args, existing?)` prompts for a value for each of the
  given options, using the same prompt types, and returns the values converted
  to their native types. It returns `undefined` if prompting is not possible
  (e.g. disabled via `--no-prompt`).

NOTE: This service is opt-in. Enable via `argumentPrompterEnabled` flag on
[`BaseCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/BaseCLI.html), [`DefaultRuntimeCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/DefaultRuntimeCLI.html), or the launcher functions. Requires
`prompterEnabled` to also be true.

## `AsciiBannerGeneratorServiceProvider`

Provides:

- [`AsciiBannerGeneratorService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/AsciiBannerGeneratorService.html) allowing messages to be rendered using ASCII
  banner [FIGlet](http://www.figlet.org) fonts. The FIGlet "standard" font is
  provided by default and other fonts can be added on demand by commands.
  Supports color effects (fixed, gradient, rainbow) applied independently to the
  message foreground, sub-message foreground and background in both horizontal
  and vertical directions.
- A [`ChiselFontAsciiBannerGeneratorService`](https://flowscripter.github.io/dynamic-cli-framework/classes/ChiselFontAsciiBannerGeneratorService.html) variant is also provided with a
  built-in "chisel" FIGlet font and support for ANSI color remapping via
  [`ChiselBannerColors`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ChiselBannerColors.html).

## `CompletionServiceProvider`

Provides:

- [`CompletionService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/CompletionService.html) allowing shell auto-completion support for Bash, Zsh,
  Fish, and PowerShell. Completions are dynamic (callback-based) rather than
  static scripts, so they reflect the current set of registered commands
  including dynamically discovered plugins.
- `CompletionGroupCommand` (`completion`) with two sub-commands:
  - `completion:integration` installs shell completion integration by adding a
    bootstrap script to the shell configuration file (e.g. `~/.bashrc`,
    `~/.zshrc`, `~/.config/fish/config.fish`, or the PowerShell profile). Takes
    a required `shell` positional argument and an optional `--config-path`
    option.
  - `completion:complete` generates completions for shell integration. This is
    invoked by the shell's completion mechanism and returns completions in the
    format expected by that shell.
- On first run, if both [`PrompterService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/PrompterService.html) and [`KeyValueService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/KeyValueService.html) are available
  and a supported shell is detected, prompts the user to enable
  auto-completion. Bash, Zsh and Fish are detected from `$SHELL` or by running
  them; PowerShell is always available on Windows and is detected elsewhere by
  running `pwsh` or `powershell`.

NOTE: This service is opt-in. Enable via `completionEnabled` flag on [`BaseCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/BaseCLI.html),
[`DefaultRuntimeCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/DefaultRuntimeCLI.html), or the launcher functions.

## `ConfigurationServiceProvider`

Provides:

- [`ConfigurationService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ConfigurationService.html) (registered under [`CONFIGURATION_SERVICE_ID`](https://flowscripter.github.io/dynamic-cli-framework/variables/CONFIGURATION_SERVICE_ID.html)), a
  deliberately narrow, [`Context`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Context.html)-lookupable view exposing only
  `configLocation`/`setConfigLocation()` - there is no way to read the whole
  config file via a [`Context`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Context.html) lookup, since that would expose it too broadly.
- [`ConfigCommand`](https://flowscripter.github.io/dynamic-cli-framework/classes/ConfigCommand.html) allowing the default location of the configuration file to be
  overridden via the argument `--config` or the env var `CONFIG_LOCATION`.
- `ConfigGroupCommand` the `config` group command. Its member `ConfigDumpSubCommand`
  dumps the full CLI configuration to stdout via `config:dump` (replacing the
  former `--dump-config` global command). It is wired directly to a
  `getConfigString: () => string` constructor callback rather than a service
  lookup, for the same reason [`ConfigurationService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ConfigurationService.html) stays narrow. When the
  provider is given the [`CommandRegistry`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/CommandRegistry.html) (as [`BaseCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/BaseCLI.html) does) the group also has
  `config:get`, `config:set` and `config:unset` members for managing `defaults`,
  see the Configuration section of `key-concepts.md`.

The configuration file syntax is set by the `configFormat` constructor argument
(a [`ConfigFormat`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ConfigFormat.html), JSON by default; `yamlFormat` and `tomlFormat` are provided
by the `./yaml` and `./toml` entry points and preserve comments on write-back).
It also determines the extension of the default configuration file location.

Also owns the configuration file's read (on startup) and write (on shutdown),
which back [`KeyValueServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/KeyValueServiceProvider.html)'s per-scope key-value data.
[`KeyValueServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/KeyValueServiceProvider.html) is given a direct constructor reference to this
provider for that purpose - never a [`Context`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Context.html) lookup, since general lookup
access to raw config read/write is considered too sensitive to expose that
broadly.

Writes are atomic: the new content goes to a temp file in the same directory,
is synced to disk and then renamed over the configuration file, so an
interrupted write (such as Ctrl-C during shutdown) leaves the previous file
intact. A symlinked configuration file keeps its link, and an existing file
keeps its permissions (a new one is created readable by its owner only).
On Windows, where a rename can fail briefly while another process replaces or
scans the file, the rename is retried for about a second before the write
fails.

## `KeyValueServiceProvider`

Provides:

- [`KeyValueService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/KeyValueService.html) allowing the storage and retrieval of key value pairs
  scoped to the current [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) or service/task being executed. The values
  are persisted to the same CLI configuration file managed by
  [`ConfigurationServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/ConfigurationServiceProvider.html).
- [`SecretService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/SecretService.html) scoping (when `secretServiceEnabled` is set) for OS-native
  secret storage via Bun.secrets, used to resolve [`Secret`](https://flowscripter.github.io/dynamic-cli-framework-api/classes/Secret.html)-wrapped values
  stored via [`KeyValueService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/KeyValueService.html).

## `DataDumpGeneratorServiceProvider`

Provides:

- [`DataDumpGeneratorService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/DataDumpGeneratorService.html) allowing rendering of binary data as a hex dump or
  ASCII dump. Supports configurable bytes per group, groups per row, spacing
  between groups, and byte-range-based color schemes for visual differentiation
  of byte value ranges.

## `FetchServiceProvider`

Provides:

- [`FetchService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/FetchService.html) allowing a [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) to perform a `fetch()` request. Supports the same options as
  native `fetch()` (method, headers, body, etc. via `RequestInit`) plus an optional `timeoutMs` and
  cooperation with [`ShutdownService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ShutdownService.html)'s long-running mode (`longRunning: true`) so a single Ctrl-C
  gracefully aborts the request rather than immediately exiting the CLI. A timeout rejects with a
  `DOMException` named `"TimeoutError"`, a shutdown-triggered abort rejects with one named
  `"AbortError"`, and a genuine network failure rejects with a `TypeError` - the same distinction
  native `fetch()` already gives.

NOTE: This service is opt-in. Enable via `fetchServiceEnabled` flag on [`BaseCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/BaseCLI.html),
[`DefaultRuntimeCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/DefaultRuntimeCLI.html), or the launcher functions.

## `ImagePrinterServiceProvider`

Provides:

- [`ImagePrinterService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ImagePrinterService.html) allowing rendering of images and animated GIFs in the
  terminal. Images are rendered from a `Uint8Array` buffer with configurable
  width as a percentage of the terminal width. GIF detection is automatic based
  on file magic bytes.

## `PluginServiceProvider`

Provides:

- [`PluginService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/PluginService.html) allowing a [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) to search for, install, remove and list plugins, and
  check for available plugin updates.
- [`PluginGroupCommand`](https://flowscripter.github.io/dynamic-cli-framework/classes/PluginGroupCommand.html) (`plugin`) with sub-commands:
  - `plugin:list` lists locally installed plugins.
  - `plugin:info <plugin>` shows details of one installed plugin (by ID or name), including the
    names of the commands and IDs of the services loaded from it.
  - `plugin:search <query>` searches remote plugins.
  - `plugin:add <pluginId>` installs a plugin.
  - `plugin:remove <pluginId>` removes an installed plugin.
  - `plugin:upgrade` upgrades all installed plugins to their latest versions.
- On initialisation, discovers and registers commands and service providers contributed by
  locally installed CLI plugins. A plugin extension that fails to load is skipped with a warning,
  and the rest of the CLI still starts.
- `PluginService.refresh()` rescans the local plugin store and registers the commands and service
  providers of plugins installed since startup, so a long-running session such as the REPL can use
  a plugin straight after installing it. It only adds: an upgraded or removed plugin takes effect
  after a restart. A second refresh with nothing new registers nothing. If a new plugin fails to
  load, the others are still registered and one error naming the failed plugins is thrown.

The `pluginCommandsFactory` option replaces the default `plugin` group with the commands it
returns. [`PluginGroupCommand`](https://flowscripter.github.io/dynamic-cli-framework/classes/PluginGroupCommand.html) and the sub-commands
[`PluginAddSubCommand`](https://flowscripter.github.io/dynamic-cli-framework/classes/PluginAddSubCommand.html), [`PluginListSubCommand`](https://flowscripter.github.io/dynamic-cli-framework/classes/PluginListSubCommand.html),
[`PluginInfoSubCommand`](https://flowscripter.github.io/dynamic-cli-framework/classes/PluginInfoSubCommand.html), [`PluginSearchSubCommand`](https://flowscripter.github.io/dynamic-cli-framework/classes/PluginSearchSubCommand.html),
[`PluginUpgradeSubCommand`](https://flowscripter.github.io/dynamic-cli-framework/classes/PluginUpgradeSubCommand.html) and [`PluginRemoveSubCommand`](https://flowscripter.github.io/dynamic-cli-framework/classes/PluginRemoveSubCommand.html) are exported to
reuse or extend.

NOTE: This service is opt-in. Enable via `pluginServiceEnabled` flag (with
`pluginServiceRemoteConfig` and `pluginServiceLocalConfig` supplying the default remote and
local plugin repository configuration) on [`BaseCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/BaseCLI.html), [`DefaultRuntimeCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/DefaultRuntimeCLI.html), or the launcher
functions. See [Plugins](plugins.md) for full details on writing and enabling plugin support.

## `PrettyPrinterServiceProvider`

Provides:

- [`PrettyPrinterService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/PrettyPrinterService.html) allowing pretty printing of structured data and source
  code. JSON pretty printing is provided by default and other data or language
  formats can be added on demand by commands, by passing a prettier plugin (such
  as `prettier/plugins/yaml`) to `registerSyntax()`. Only the prettier plugins
  needed for JSON are bundled by default.

## `PrinterServiceProvider`

Provides:

- [`DefaultPrinterService`](https://flowscripter.github.io/dynamic-cli-framework/classes/DefaultPrinterService.html) allowing foreground and background color output to
  stdout, stderr, management of log levels and widgets such as a spinner and
  progress bars. Background colors include theme-based variants (primary,
  secondary, emphasised, selected) and named colors (yellow, orange, red,
  magenta, violet, blue, cyan, green) as well as arbitrary hex colors. Printing
  hyperlinks is supported. When hyperlinks are disabled, `hyperlink(text, url)`
  returns `text: url`, or just the URL when `text` and `url` are the same.
- `ThemeCommand` which allows the output theme to be set to `auto`, `dark` or
  `light` via the argument `--theme` or the env var `THEME` (default `auto`).
  With `auto` the terminal background is detected using an OSC 11 terminal
  query (only on an interactive TTY, with a short timeout), falling back to the
  `COLORFGBG` env var if the terminal does not answer. The query is preferred as
  `COLORFGBG` is set when the terminal session starts and can be stale. Light is
  used if the background cannot be determined or color is disabled. With
  `DYNAMIC_CLI_FRAMEWORK_DEBUG` set, the query reply, `COLORFGBG` value and
  resolved theme are logged.
- `NoColorCommand` which allows color output to be disabled via the argument
  `--no-color` or the env var `NO_COLOR`.
- `NoHyperlinksCommand` which allows hyperlink output to be disabled via the
  argument `--no-hyperlinks` or the env var `NO_HYPERLINKS`.
- `LogLevelCommand` which allows the log level to be set via the argument
  `--log-level` or the env var `LOG_LEVEL`.

## `PrompterServiceProvider`

Provides:

- [`PrompterService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/PrompterService.html) allowing interactive user input via the terminal. Supports
  five prompt types: single select (scrollable list), multi select (checkboxes),
  acknowledge (Yes/No), toggle (True/False), and text entry (with masking for
  secrets). Configurable via [`PrompterServiceConfig`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/PrompterServiceConfig.html) for prompt characters,
  checkbox characters, list colors, and scroll window size.
- `NoPromptCommand` which allows interactive prompting to be disabled via the
  argument `--no-prompt` or the env var `NO_PROMPT`.

NOTE: This service is opt-in. Enable via `prompterEnabled` flag on [`BaseCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/BaseCLI.html),
[`DefaultRuntimeCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/DefaultRuntimeCLI.html), or the launcher functions.

## `ShutdownServiceProvider`

Provides:

- [`ShutdownService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ShutdownService.html) allowing registration of callbacks for CLI shutdown.

Handles SIGINT (Ctrl-C) and SIGTERM signals:

- **Normal mode** (default): A single SIGINT triggers graceful shutdown (running
  all registered shutdown listeners) then exits with code 130.
- **Long-running mode**: Commands can opt in via `enterLongRunningMode()`. In
  this mode, the first SIGINT sets a cooperative `isShutdownRequested` flag that
  the command can poll. A third SIGINT forces graceful shutdown and exit.
- **SIGTERM**: Always triggers immediate graceful shutdown and exits with
  code 143.

Cooperative cancellation pattern which can be used in a long running command:

```typescript
shutdownService.enterLongRunningMode();
while (!shutdownService.isShutdownRequested) {
  // do work
}
shutdownService.leaveLongRunningMode();
```

## `SpawnServiceProvider`

Provides:

- [`SpawnService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/SpawnService.html) allowing a [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) to spawn a child process. Output can
  optionally be captured line-by-line via a callback (`mode: "wrapped"`)
  instead of being inherited directly by the CLI's stdout/stderr, or discarded
  entirely (`mode: "ignore"`). Shutdown signals are gracefully forwarded to the
  spawned process (SIGTERM, followed by SIGKILL after a grace period if it
  hasn't exited). Cooperates with [`ShutdownService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ShutdownService.html)'s long-running mode so a
  single Ctrl-C terminates the spawned process rather than immediately exiting
  the CLI.

NOTE: This service is opt-in. Enable via `spawnServiceEnabled` flag on
[`BaseCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/BaseCLI.html), [`DefaultRuntimeCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/DefaultRuntimeCLI.html), or the launcher functions.

## `SyntaxHighlighterServiceProvider`

Provides:

- [`SyntaxHighlighterService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/SyntaxHighlighterService.html) allowing ANSI based color highlighting of
  structured data and source code. JSON highlighting is provided by default and
  other data or language formats can be added on demand by commands.

Note that the [`SyntaxHighlighterService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/SyntaxHighlighterService.html) has no effect if the
[`DefaultPrinterService`](https://flowscripter.github.io/dynamic-cli-framework/classes/DefaultPrinterService.html) is configured to disable color output.

## `TableGeneratorServiceProvider`

Provides:

- [`TableGeneratorService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/TableGeneratorService.html) allowing rendering of tabular data using Unicode
  box-drawing characters. Tables are defined using a [`Table`](https://flowscripter.github.io/dynamic-cli-framework/classes/Table.html) class with
  configurable rows, columns, and cells. Supports column flex-weight layout (CSS
  flex-grow/shrink semantics), per-column/row/cell alignment (left, center,
  right), configurable border colors, cell padding, and automatic word-wrapping
  of cell contents. String width measurement uses `Bun.stringWidth` for correct
  handling of CJK characters and emoji.

NOTE: This service is automatically registered by [`BaseCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/BaseCLI.html) with priority 70 and
is used internally for help text rendering with proper column wrapping.

## `TreePrinterServiceProvider`

Provides:

- [`TreePrinterService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/TreePrinterService.html) allowing rendering of tree structures using Unicode
  box-drawing characters. Trees are defined using [`TreeNode`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/TreeNode.html) objects with a
  `label` and optional `children` (which can be nested [`TreeNode`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/TreeNode.html) objects or
  plain strings). Node labels are colored using the [`PrinterService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/PrinterService.html).

## `UpgradeServiceProvider`

Provides:

- [`UpgradeService`](https://flowscripter.github.io/dynamic-cli-framework-api/interfaces/UpgradeService.html) allowing a CLI to check for and install newer versions of
  itself. Detects the current OS (Linux, macOS, Windows) and CPU architecture
  (x64, arm64), and the mechanism by which the CLI was installed (a Linux
  install script backed by GitHub releases, a Homebrew tap, Winget, or manual
  GitHub release download). Determines the latest available version for the
  resolved install method and performs the upgrade via [`SpawnService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/SpawnService.html). Configured by
  the CLI author via an `UpgradeLocationsConfig` describing the supported
  platforms and the release location for each install method.
- `UpgradeSubCommand` (`upgrade`) which checks for and installs the latest
  version. Accepts an optional `--install-method` argument to override
  auto-detection.
- On first run, if both [`PrompterService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/PrompterService.html) and [`KeyValueService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/KeyValueService.html) are available,
  prompts the user to enable automatic upgrades on startup. If enabled, every
  subsequent run checks for and installs a newer version automatically before
  the CLI's main command executes.
- On Windows (Winget and GitHub release installs) the running executable is
  locked against deletion, so it is renamed to `<exe>.old.exe` before the new
  version is installed. That file is removed at the start of the next upgrade.
- A process installs an upgrade at most once: after a successful upgrade, a
  later `upgrade()` call in the same process (e.g. the `upgrade` command running
  after an automatic upgrade) returns the earlier result.
- The optional `upgradeMessageLines(oldVersion, newVersion)` feature option
  supplies extra lines to print after a successful upgrade, for example links to
  the release notes. Each line is printed as given, with no icon or styling,
  right after the `<name> upgraded (<old> -> <new>)` line: by the `upgrade`
  command, and by an automatic upgrade before it restarts, prints the restart
  hint (Winget) or warns that the restart failed. It isn't called when the CLI is
  up to date, the check or upgrade fails, or the platform is unsupported.

NOTE: This service is opt-in. Enable via `upgradeServiceEnabled` flag (with
`upgradeLocationsConfig` supplying the release locations) on [`BaseCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/BaseCLI.html),
[`DefaultRuntimeCLI`](https://flowscripter.github.io/dynamic-cli-framework/classes/DefaultRuntimeCLI.html), or the launcher functions. Requires [`FetchServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/FetchServiceProvider.html)
(`fetchServiceEnabled`) for the version-check/download fetches, and
[`SpawnServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/SpawnServiceProvider.html) (`spawnServiceEnabled`) for the install/upgrade step
itself and for the Homebrew/Winget detection and version-check spawns; without
either, upgrade availability can still be partially detected and reported
(e.g. by `VersionCommand`) but not installed.
