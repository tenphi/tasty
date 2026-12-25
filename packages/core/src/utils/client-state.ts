import { getGlobalInjector } from '../config';

/**
 * Build a client state cache for the standalone style functions
 * (`useGlobalStyles`, `useRawCSS`, `useKeyframes`).
 *
 * Each registry of the injector has its own state. A registry belongs to one
 * injector and one root, and holds what the injector wrote there:
 *
 * - The same selector or slot name can be used in several shadow roots, and
 *   each holds its own injection.
 * - `configure()` replaces the injector, and `destroy()` drops the registry.
 *   The handles and names we cache go away with them, so the next call writes
 *   its rules again.
 */
export function createClientState<T extends object>(
  create: () => T,
): (root: Document | ShadowRoot) => T {
  const states = new WeakMap<object, T>();

  return (root: Document | ShadowRoot): T => {
    const registry = getGlobalInjector()._sheetManager.getRegistry(root);

    let state = states.get(registry);
    if (!state) {
      state = create();
      states.set(registry, state);
    }

    return state;
  };
}
