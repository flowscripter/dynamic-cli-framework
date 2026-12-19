# 0002 - Plugin Load Failures Don't Stop the CLI, and plugin:info Reports What Was Loaded

## Status

Accepted

## Context

`plugin:info` (#313) should print the names of the commands and the IDs of the services a plugin
provides. The plugin manager only knows a plugin's extension points until its extensions are
instantiated, but `PluginServiceProvider.initService()` already instantiates every installed
plugin's command factory and service provider factory extensions at startup. Until now an
extension that threw while loading failed the whole CLI, so `plugin:info` could never run for a
broken plugin.

## Decision

- `initService()` records, per plugin ID, the command names and service IDs it registered, in
  `DefaultPluginService`. The plugin ID is parsed from the plugin manager's extension handle,
  `<repositoryIndex>:<pluginId>:<extensionId>`, because `ExtensionInfo` carries no plugin ID.
- `plugin:info` reads those records instead of instantiating the plugin a second time, which
  would repeat any side effects of the plugin's factories.
- An extension that throws while loading registers nothing. Its error is recorded against the
  plugin and printed as a warning, and startup continues.
- `plugin:info` on a plugin with a failed extension prints the error with the rest of the details
  and exits 0: the command did what was asked.

## Consequences

- A broken plugin no longer stops every command of the CLI; the warning is printed on each run
  until it is fixed or removed.
- The lookup lives on `DefaultPluginService`, not the API package's `PluginService`, and
  `PluginInfoSubCommand` duck-types on `getLoadedExtensions()`. Moving it to the API interface
  would need a `dynamic-cli-framework-api` release first.
- If dynamic-plugin-framework changes its extension handle format, the parsing must change with
  it. Adding the plugin ID to `ExtensionInfo` there would remove the parsing.
