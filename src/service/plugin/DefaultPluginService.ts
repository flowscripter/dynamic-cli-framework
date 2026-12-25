import type { PluginService } from "@flowscripter/dynamic-cli-framework-api";
import type { KeyValueService } from "@flowscripter/dynamic-cli-framework-api";
import type {
  MarketplacePluginManager,
  SearchQuery,
  VersionedPluginDescriptor,
  NpmjsPluginRepositoryConfig,
  NpmPluginRepositoryConfig,
  FetchCapable,
  FetchInterface,
} from "@flowscripter/dynamic-plugin-framework";
import {
  NpmPluginManager,
  NpmjsPluginRepository,
  NpmPluginRepository,
} from "@flowscripter/dynamic-plugin-framework";

/**
 * What the CLI loaded at startup from one installed plugin's extensions: the names of the commands
 * and the IDs of the services it registered, and the error of each extension that failed to load.
 */
export interface LoadedPluginExtensions {
  readonly commands: string[];
  readonly services: string[];
  readonly errors: string[];
}

function isFetchCapable(value: unknown): value is FetchCapable {
  return typeof value === "object" && value !== null && "setFetch" in value;
}

export default class DefaultPluginService implements PluginService {
  readonly #defaultRemoteConfig: NpmjsPluginRepositoryConfig;
  readonly #defaultLocalConfig: NpmPluginRepositoryConfig;
  #pluginManager: MarketplacePluginManager;
  readonly #loadedExtensions = new Map<string, LoadedPluginExtensions>();
  readonly #refresh: () => Promise<void>;

  /**
   * @param refresh registers the extensions of newly installed plugins, supplied by the
   * `PluginServiceProvider` that creates this service.
   */
  constructor(
    remoteConfig: NpmjsPluginRepositoryConfig,
    localConfig: NpmPluginRepositoryConfig,
    refresh: () => Promise<void> = () => Promise.resolve(),
  ) {
    this.#refresh = refresh;
    this.#defaultRemoteConfig = remoteConfig;
    this.#defaultLocalConfig = localConfig;
    this.#pluginManager = new NpmPluginManager(
      [new NpmjsPluginRepository(remoteConfig)],
      new NpmPluginRepository(localConfig),
    );
  }

  get pluginManager(): MarketplacePluginManager {
    return this.#pluginManager;
  }

  async applyKeyValueOverrides(
    keyValueService: KeyValueService,
  ): Promise<void> {
    let remotesConfig: NpmjsPluginRepositoryConfig[] = [
      this.#defaultRemoteConfig,
    ];
    if (await keyValueService.has("remotes-config")) {
      remotesConfig = (await keyValueService.get(
        "remotes-config",
      )) as unknown as NpmjsPluginRepositoryConfig[];
    }
    let localConfig: NpmPluginRepositoryConfig = this.#defaultLocalConfig;
    if (await keyValueService.has("local-config")) {
      localConfig = (await keyValueService.get(
        "local-config",
      )) as unknown as NpmPluginRepositoryConfig;
    }
    this.#pluginManager = new NpmPluginManager(
      remotesConfig.map((config) => new NpmjsPluginRepository(config)),
      new NpmPluginRepository(localConfig),
    );
  }

  /**
   * Supply the {@link FetchInterface} for the underlying `pluginManager` to delegate fetch calls
   * to, so it respects the host CLI's shutdown handling and default timeout.
   */
  setFetch(fetchInterface: FetchInterface): void {
    if (isFetchCapable(this.#pluginManager)) {
      this.#pluginManager.setFetch(fetchInterface);
    }
  }

  #getLoaded(pluginId: string): LoadedPluginExtensions {
    let loaded = this.#loadedExtensions.get(pluginId);
    if (!loaded) {
      loaded = { commands: [], services: [], errors: [] };
      this.#loadedExtensions.set(pluginId, loaded);
    }
    return loaded;
  }

  recordLoadedExtensions(
    pluginId: string,
    commands: string[],
    services: string[],
  ): void {
    const loaded = this.#getLoaded(pluginId);
    loaded.commands.push(...commands);
    loaded.services.push(...services);
  }

  recordLoadFailure(pluginId: string, error: string): void {
    this.#getLoaded(pluginId).errors.push(error);
  }

  /**
   * Return what was loaded at startup from the extensions of the specified installed plugin, or
   * `undefined` when none of its extensions were loaded.
   */
  getLoadedExtensions(
    pluginId: string,
  ): Readonly<LoadedPluginExtensions> | undefined {
    return this.#loadedExtensions.get(pluginId);
  }

  async checkAvailable(pluginId: string, version?: string): Promise<boolean> {
    return this.#pluginManager.checkAvailable(pluginId, version);
  }

  search(
    query: Readonly<SearchQuery>,
  ): AsyncIterable<Readonly<VersionedPluginDescriptor>> {
    return this.#pluginManager.search(query);
  }

  async install(
    descriptor: Readonly<VersionedPluginDescriptor>,
  ): Promise<void> {
    await this.#pluginManager.install(descriptor);
  }

  async uninstall(pluginId: string): Promise<void> {
    await this.#pluginManager.uninstall(pluginId);
  }

  listInstalled(): AsyncIterable<Readonly<VersionedPluginDescriptor>> {
    return this.#pluginManager.listInstalled();
  }

  checkForUpdates(): AsyncIterable<{
    descriptor: Readonly<VersionedPluginDescriptor>;
    availableVersion: string;
  }> {
    return this.#pluginManager.checkForUpdates();
  }

  refresh(): Promise<void> {
    return this.#refresh();
  }
}
