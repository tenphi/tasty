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
 * - Two copies of Tasty on a page share the injector. With a state of its own,
 *   a copy wouldn't know that the other one has replaced its rules.
 *
 * @param name - The same in each copy
 */
export function createClientState<T extends object>(
  name: string,
  create: () => T,
): (root: Document | ShadowRoot) => T {
  return (root) =>
    (getGlobalInjector()._sheetManager.getRegistry(root).clientState[name] ??=
      create()) as T;
}
