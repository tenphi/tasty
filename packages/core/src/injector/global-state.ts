import type { StyleInjector } from './injector';
import { HYDRATED_RULE_INDEX } from './types';
import type { RootRegistry } from './types';

const GLOBAL_INJECTOR_KEY = '__tastyle_injector__';

interface TastyGlobalStorage {
  [GLOBAL_INJECTOR_KEY]?: StyleInjector;
  __TASTY__?: string[];
}

function getStorage(): TastyGlobalStorage {
  return (
    typeof window !== 'undefined' ? window : globalThis
  ) as TastyGlobalStorage;
}

/** Marks what the server wrote: a class, or an at-rule by its `hashAtRule()`. */
export function registerServerStyle(
  registry: RootRegistry,
  name: string,
): void {
  if (name[0] === '@') {
    registry.serverAtRules.add(name);
  } else if (!registry.rules.has(name)) {
    registry.rules.set(name, {
      className: name,
      ruleIndex: HYDRATED_RULE_INDEX,
      sheetIndex: HYDRATED_RULE_INDEX,
    });
    registry.pinCounts.set(name, 0);
  }
}

/**
 * Adds to `window.__TASTY__`, the list that each registry reads, also the next
 * one after `destroy()`. When the runtime exists, it registers them now.
 */
export function hydrateStoredGlobalInjector(classes: string[]): void {
  const storage = getStorage();
  if (storage.__TASTY__ !== classes) {
    (storage.__TASTY__ ??= []).push(...classes);
  }

  const injector = storage[GLOBAL_INJECTOR_KEY];
  if (!injector) return;

  const registry = injector._sheetManager.getRegistry(document);
  for (const name of classes) registerServerStyle(registry, name);
}
