# Core Commands

The core [`Command`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/Command.html) implementations provided with the framework are:

## `PluginGroupCommand`

Implementation of plugin lifecycle management (`myCli plugin ...`), backed by
[`PluginService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/PluginService.html). Provided by [`PluginServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/classes/PluginServiceProvider.html) when plugin support
is enabled via `pluginServiceEnabled`. Has six sub-commands:

- `plugin list` lists plugins currently installed in the local plugin store.
- `plugin info <plugin>` shows an installed plugin's ID, name, version, the
  names of the commands and IDs of the services the CLI loaded from it, its
  plugin dependencies and plugin data. If one of its extensions failed to load,
  the error is shown too (the command still succeeds). The plugin is given by
  ID (`@scope/name`) or by unscoped name, and an unknown plugin is an error.
- `plugin search <query>` searches the remote marketplace for plugins matching
  the given query.
- `plugin add <pluginId>` installs a plugin from the remote marketplace (e.g.
  `myCli plugin add @scope/my-plugin`).
- `plugin remove <pluginId>` removes a previously installed plugin.
- `plugin upgrade` checks all installed plugins for newer versions and
  installs any available updates.

NOTE: After `plugin add`, `plugin remove` or `plugin upgrade`, the CLI must be
restarted for new or updated plugin commands and service providers to become
active.

## `MultiCommandCliHelpGlobalCommand`

Implementation of multi-command CLI help. Some examples:

- `myCli --help`
- `myCli -h`
- `myCli --help <command>`
- `myCli -h <command>`

## `MultiCommandCliHelpSubCommand`

Implementation of multi-command CLI help. Some examples:

- `myCli help`
- `myCli help <command>`

### Supplying Your Own Multi-Command Help

A multi-command CLI can replace both help commands with the `helpCommandsFactory` option of
[`BaseCLIFeatureOptions`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/BaseCLIFeatureOptions.html). The factory is given the command registry and whether environment
variables are enabled, and returns a sub-command and a global command, both named `help`. The
global command handles `help`, `--help` and `-h`, and the sub-command prints the help for a command
after a parse error. Without the option the two classes above are used. A single-command CLI
doesn't use it.

To keep the default output and change only the listed sections, extend both classes and override
`getGenericHelpSections`, which builds a [`HelpSection`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/HelpSection.html) array (each holding [`HelpEntry`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/HelpEntry.html) rows) from
the commands it is given. Calling `super.getGenericHelpSections` with a subset of the commands
gives the default sections for just that subset:

```typescript
class MyHelpSubCommand extends MultiCommandCliHelpSubCommand {
  protected override getGenericHelpSections(
    context,
    globalModifierCommands,
    globalCommands,
    groupCommands,
    subCommands,
  ) {
    return super
      .getGenericHelpSections(
        context,
        globalModifierCommands,
        globalCommands,
        groupCommands,
        subCommands,
      )
      .map((section) => ({ ...section, title: `My ${section.title}` }));
  }
}

// MyHelpGlobalCommand extends MultiCommandCliHelpGlobalCommand with the same override.

const options: BaseCLIFeatureOptions = {
  helpCommandsFactory: (commandRegistry, includeEnvVars) => ({
    subCommand: new MyHelpSubCommand(includeEnvVars, commandRegistry),
    globalCommand: new MyHelpGlobalCommand(includeEnvVars, commandRegistry),
  }),
};
```

## `SingleCommandCliHelpGlobalCommand`

Implementation of single (default) command CLI help. Some examples:

- `myCli --help`
- `myCli -h`

## `SingleCommandCliHelpSubCommand`

Implementation of single (default) command CLI help. An example:

- `myCli help`

## `UsageCommand`

Implementation which prints basic CLI usage instructions.

## `VersionCommand`

Implementation which prints the version of the CLI.
