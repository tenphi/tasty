/** The options of Tasty 3 that are gone: only the types find them. */
import { configure, createInjector } from '../src/index';

// @ts-expect-error
configure({ devMode: true });
// @ts-expect-error
createInjector({ devMode: true });
