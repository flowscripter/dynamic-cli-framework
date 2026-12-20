# Startup Tasks

A [`StartupTask`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/StartupTask.html) is priority-ordered work registered to run once during CLI
startup - via `BaseCLI.addStartupTask`, or the `startupTasks` array parameter
of [`launchSingleCommandCLI`](https://flowscripter.github.io/dynamic-cli-framework/functions/launchSingleCommandCLI.html)/[`launchMultiCommandCLI`](https://flowscripter.github.io/dynamic-cli-framework/functions/launchMultiCommandCLI.html). Every registered
[`ServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ServiceProvider.html)'s `initService()` call is itself wrapped as a [`StartupTask`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/StartupTask.html)
and merged, in priority order, with any directly-registered [`StartupTask`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/StartupTask.html)s
into a single sequence. See [Implementation Details](./implementation-details.md)
for the full runner sequence and diagram.

Each task's `mode` (defaulting to `"blocking"`, which is how every
[`ServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ServiceProvider.html)'s `initService()` behaves) determines whether the `runner`
awaits it before moving to the next lower-priority task, or fires it without
awaiting (`"background"`, with errors logged rather than propagated).

At shutdown, before the key-value configuration is flushed, the CLI waits up to
1 second for any background tasks still in flight so that their results can be
persisted. Tasks still running when that grace period expires are abandoned. Set
`DYNAMIC_CLI_FRAMEWORK_DEBUG=1` to log each background task's start, completion,
failure and abandonment along with its ID.

## Banner startup task

ASCII banner output is not a [`ServiceProvider`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ServiceProvider.html) - it is a [`StartupTask`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/StartupTask.html) built by
`createBannerStartupTask(priority, fontName?)`. A consumer opts in by passing
the result of this function in the `startupTasks` array parameter of
[`launchSingleCommandCLI`](https://flowscripter.github.io/dynamic-cli-framework/functions/launchSingleCommandCLI.html)/[`launchMultiCommandCLI`](https://flowscripter.github.io/dynamic-cli-framework/functions/launchMultiCommandCLI.html) (or via `BaseCLI.addStartupTask`)

- there is no default/automatic banner registration.

On running, it uses the [`PrinterService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/PrinterService.html) to output the CLI name in ASCII
banner text together with the CLI description, version, optional sub-message
(from `CLIConfig.subMessage`) and, if a [`ConfigurationService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/ConfigurationService.html) is registered
and a config file location is set, the config location. If a [`KeyValueService`](https://flowscripter.github.io/dynamic-cli-framework/interfaces/KeyValueService.html)
is registered and holds a cached upgrade-check result showing a newer version
available, an additional
`(<latest version> available, run '<cli name> upgrade')` line is shown below
the version - the banner task only ever reads this cached result, it never
triggers a live upgrade check itself. The hint is left out when the arguments
already select the `upgrade` command (e.g. `<cli name> upgrade` or
`<cli name> --no-color upgrade`).

Provides (as `modifierCommands`):

- `NoBannerCommand` allowing banner printing to be disabled via the argument
  `--no-banner` or the env var `NO_BANNER`.
