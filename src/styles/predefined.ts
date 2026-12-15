import {
  assignStyleChunk,
  CHUNK_NAMES,
  STYLE_TO_CHUNK,
} from '../chunks/style-chunk-map';
import type { ChunkName } from '../chunks/style-chunk-map';
import { isDevEnv } from '../utils/is-dev-env';
import type {
  AnyStyleHandler,
  RawStyleHandler,
  StyleHandler,
  StyleHandlerDefinition,
} from '../utils/styles';

import { animationNameStyle, animationStyle } from './animation';
import { borderStyle } from './border';
import { blockSizeStyle } from './blockSize';
import { colorStyle } from './color';
import { createStyle } from './createStyle';
import { displayStyle } from './display';
import { fadeStyle } from './fade';
import { fillStyle, svgFillStyle } from './fill';
import { flowStyle } from './flow';
import { gapStyle } from './gap';
import { heightStyle } from './height';
import { insetStyle } from './inset';
import { inlineSizeStyle } from './inlineSize';
import { logicalStyleHandlers } from './logical';
import { marginStyle } from './margin';
import { outlineStyle } from './outline';
import { paddingStyle } from './padding';
import { placementStyle } from './placement';
import { presetStyle } from './preset';
import { radiusStyle } from './radius';
import { scrollMarginStyle } from './scrollMargin';
import { scrollPaddingStyle } from './scrollPadding';
import { overflowStyle } from './overflow';
import { scrollbarStyle } from './scrollbar';
import { shadowStyle } from './shadow';
import { transitionStyle } from './transition';
import { userSelectStyle } from './userSelect';
import { widthStyle } from './width';

const devMode = isDevEnv();

/**
 * Dev-mode check evaluated per call rather than at module load.
 *
 * `isDevEnv()` reports `false` for `NODE_ENV=test`, so a module-load capture makes
 * a warning impossible to assert in a test. Only used on paths that already know
 * something is wrong, so the extra call is never on the hot path.
 */
function inDevMode(): boolean {
  return isDevEnv();
}

const _numberConverter = (val: string | number | boolean | undefined) => {
  if (typeof val === 'number') {
    return `${val}px`;
  }

  return val;
};
/**
 * Read a grid track count, or `undefined` when the value isn't one.
 *
 * Plain digit strings count: every value inside a state map arrives as a
 * string, so `gridColumns: { '': '2', '@media(w < 600px)': '1' }` would
 * otherwise emit `grid-template-columns: 2` — invalid CSS that browsers drop
 * silently.
 *
 * Zero and negatives yield `undefined`. Zero already produced an empty value,
 * and a negative number used to throw inside `String.repeat`.
 */
function trackCount(
  val: string | number | boolean | undefined,
): number | undefined {
  const count =
    typeof val === 'number'
      ? val
      : typeof val === 'string' && /^\d+$/.test(val.trim())
        ? Number(val.trim())
        : NaN;

  return Number.isFinite(count) && count >= 1 ? Math.floor(count) : undefined;
}

const columnsConverter = (val: string | number | boolean | undefined) => {
  const count = trackCount(val);

  return count === undefined
    ? undefined
    : 'minmax(1px, 1fr) '.repeat(count).trim();
};
const rowsConverter = (val: string | number | boolean | undefined) => {
  const count = trackCount(val);

  return count === undefined ? undefined : 'auto '.repeat(count).trim();
};

type StyleHandlerMap = Record<string, AnyStyleHandler[]>;

/**
 * Style name → the handlers that receive it, in registration order.
 *
 * At most one of them **handles** the name; the others only **read** it
 * (`__readStyles`), like `gap` and `flow` reading `display`. Every handler in the
 * list runs when the name is present, since a reader's output depends on it too.
 *
 * An empty list marks a name a replacement left without a handler: it emits no
 * CSS of its own. Only a name no handler has handled falls back to a plain CSS alias
 * (`getStyleHandlers`), which is right for plain CSS properties (`cursor`,
 * `opacity`) and wrong for a name a handler gave its own meaning (`hide`).
 */
// No prototype: a style named `constructor` or `toString` must not find
// `Object.prototype` members in place of handlers.
const STYLE_HANDLER_MAP: StyleHandlerMap = Object.create(null);

/**
 * Whether the built-in handlers are in the map. The registry fills itself on
 * first use rather than from a module side effect: the package declares the
 * styles modules free of side effects, so a bundle that imports only
 * `getStyleHandlers` would drop a top-level `predefine()` call.
 */
let builtInsDefined = false;

function addStyleHandler(name: string, handler: AnyStyleHandler): void {
  (STYLE_HANDLER_MAP[name] ??= []).push(handler);
}

/**
 * The handlers to run for a style name present in a styles object. A name no
 * handler has handled gets a plain CSS alias (`fooBar` → `foo-bar`), cached in
 * the map; a name a replacement left without one gets none.
 */
export function getStyleHandlers(name: string): readonly AnyStyleHandler[] {
  return STYLE_HANDLER_MAP[name] ?? handlersOnMiss(name);
}

function handlersOnMiss(name: string): readonly AnyStyleHandler[] {
  if (!builtInsDefined) {
    predefine();
    const builtIn = STYLE_HANDLER_MAP[name];
    if (builtIn) return builtIn;
  }

  return (STYLE_HANDLER_MAP[name] = [createStyle(name)]);
}

/** Whether `handler` only reads `name`, leaving it to another handler. */
function readsOnly(handler: AnyStyleHandler, name: string): boolean {
  return handler.__readStyles?.includes(name) ?? false;
}

/** The names a handler handles: its lookup styles minus the ones it reads. */
function handledStyles(handler: AnyStyleHandler): string[] {
  const reads = handler.__readStyles;

  return reads?.length
    ? handler.__lookupStyles.filter((name) => !reads.includes(name))
    : handler.__lookupStyles;
}

/** The handler that handles `name`, if any. */
function handlerOf(name: string): AnyStyleHandler | undefined {
  return STYLE_HANDLER_MAP[name]?.find((h) => !readsOnly(h, name));
}

/**
 * Reset STYLE_HANDLER_MAP to the initial built-in state.
 * Called by resetConfig() to restore handlers after tests.
 */
export function resetHandlers(): void {
  for (const key of Object.keys(STYLE_HANDLER_MAP)) {
    delete STYLE_HANDLER_MAP[key];
  }
  builtInsDefined = false;

  // Replay the canonical registration list instead of retaining a duplicate
  // snapshot of every handler array for the lifetime of the module.
  predefine();
}

function defineCustomStyle(handler: AnyStyleHandler): void {
  for (const name of handler.__lookupStyles) {
    addStyleHandler(name, handler);
  }
}

type ConverterHandler = (
  s: string | boolean | number | undefined,
) => string | undefined;

function defineStyleAlias(
  styleName: string,
  cssStyleName?: string,
  converter?: ConverterHandler,
) {
  addStyleHandler(styleName, createStyle(styleName, cssStyleName, converter));
}

/** Register the built-in handlers, once. Returns the handler map. */
export function predefine(): StyleHandlerMap {
  if (builtInsDefined) return STYLE_HANDLER_MAP;
  builtInsDefined = true;

  // Style aliases
  defineStyleAlias('gridAreas', 'grid-template-areas');
  defineStyleAlias('gridColumns', 'grid-template-columns', columnsConverter);
  defineStyleAlias('gridRows', 'grid-template-rows', rowsConverter);
  defineStyleAlias(
    'gridTemplate',
    'grid-template',
    (val: string | boolean | number | undefined) => {
      if (typeof val !== 'string') return;

      // Each side converts independently, and a side that isn't a track count
      // (`auto`, `1fr`, an areas string) is kept verbatim.
      return val
        .split('/')
        .map((s, i) => (i ? columnsConverter : rowsConverter)(s) ?? s)
        .join('/');
    },
  );
  // Note: outlineOffset is now handled by outlineStyle

  [
    displayStyle,
    overflowStyle,
    transitionStyle,
    animationStyle,
    animationNameStyle,
    fillStyle,
    svgFillStyle,
    widthStyle,
    marginStyle,
    gapStyle,
    flowStyle,
    colorStyle,
    heightStyle,
    radiusStyle,
    borderStyle,
    shadowStyle,
    paddingStyle,
    placementStyle,
    presetStyle,
    scrollMarginStyle,
    outlineStyle,
    scrollbarStyle,
    fadeStyle,
    insetStyle,
    blockSizeStyle,
    inlineSizeStyle,
    scrollPaddingStyle,
    userSelectStyle,
    ...Object.values(logicalStyleHandlers),
  ].forEach((handler) => defineCustomStyle(handler));

  return STYLE_HANDLER_MAP;
}

// ============================================================================
// Handler Registration API (for configure())
// ============================================================================

/**
 * Normalize a handler definition to a StyleHandler with __lookupStyles.
 * - Function only: handles its key name
 * - [string, fn]: handles one style
 * - [string[], fn]: handles several styles
 * - [names, fn, { reads }]: also receives `reads` without handling them
 */
export function normalizeHandlerDefinition(
  keyName: string,
  definition: StyleHandlerDefinition,
): StyleHandler {
  let handler: RawStyleHandler;
  let handles: readonly string[];
  let reads: readonly string[] = [];

  if (typeof definition === 'function') {
    handler = definition;
    handles = [keyName];
  } else if (Array.isArray(definition)) {
    const [first, fn, options] = definition;

    if (typeof fn !== 'function') {
      throw new Error(
        `[Tasty] Invalid handler definition for "${keyName}". ` +
          'Tuple must have a function as the second element: [string, function] or [string[], function].',
      );
    }

    handler = fn;

    if (typeof first === 'string') {
      handles = [first];
    } else if (Array.isArray(first)) {
      handles = first;
    } else {
      throw new Error(
        `[Tasty] Invalid handler definition for "${keyName}". ` +
          'First element must be a string or string array.',
      );
    }

    if (options !== undefined) {
      const optionReads: unknown = (options as { reads?: unknown })?.reads;

      if (
        optionReads !== undefined &&
        (!Array.isArray(optionReads) ||
          optionReads.some((name) => typeof name !== 'string'))
      ) {
        throw new Error(
          `[Tasty] Handler "${keyName}": \`reads\` must be an array of style names.`,
        );
      }

      // A name the handler also handles is handled, not read.
      reads = ((optionReads as string[] | undefined) ?? []).filter(
        (name) => !handles.includes(name),
      );
    }
  } else {
    throw new Error(
      `[Tasty] Invalid handler definition for "${keyName}". ` +
        'Expected function, [string, function], or [string[], function].',
    );
  }

  // Validate lookup styles in dev mode
  validateLookupStyles(keyName, handles as string[]);

  // Wrap the handler to avoid mutation issues when the same function
  // is reused for multiple handler definitions. Each registration
  // gets its own function identity with its own __lookupStyles.
  const wrappedHandler = ((props) => handler(props)) as StyleHandler;
  wrappedHandler.__lookupStyles = [...handles, ...reads];
  if (reads.length) wrappedHandler.__readStyles = [...reads];

  return wrappedHandler;
}

/**
 * Validate a handler's lookup styles in development mode.
 */
function validateLookupStyles(name: string, lookupStyles: string[]): void {
  if (!devMode) return;

  if (
    !lookupStyles ||
    !Array.isArray(lookupStyles) ||
    lookupStyles.length === 0
  ) {
    console.warn(
      `[Tasty] Handler "${name}" has invalid lookupStyles. ` +
        'Expected non-empty array of style names.',
    );
  }
}

export interface RegisterHandlerOptions {
  /** The `handlers` key this handler was registered under, for diagnostics. */
  key?: string;
  /** Where it came from — a plugin name, or `'configure()'`. */
  source?: string;
}

/** Describe a handler in a warning message. */
function describeHandler(
  lookupStyles: string[],
  options?: RegisterHandlerOptions,
): string {
  const name = options?.key ?? lookupStyles.join(', ');

  return options?.source ? `"${name}" (from ${options.source})` : `"${name}"`;
}

/**
 * Keep a handler's dependencies inside one chunk.
 *
 * Chunks are rendered and cached independently and a chunk's cache key covers
 * only its own style values, so a handler whose `__lookupStyles` straddle two
 * chunks gets invoked once per chunk with a *subset* of its inputs — and can emit
 * stale CSS. Custom style names are unknown to the built-in chunk lists and would
 * otherwise fall into `misc`, splitting any handler that mixes them with built-in
 * styles. Pull them into the built-in chunk instead.
 *
 * Runs in production too: this is a correctness fix, not a diagnostic. It only
 * ever moves names the built-in lists don't know, so no existing class name can
 * change.
 */
function alignHandlerChunks(
  lookupStyles: string[],
  options?: RegisterHandlerOptions,
): void {
  const known = new Set<ChunkName>();
  const unknown: string[] = [];

  for (const styleName of lookupStyles) {
    const chunk = STYLE_TO_CHUNK.get(styleName);

    if (chunk) {
      known.add(chunk);
    } else {
      unknown.push(styleName);
    }
  }

  if (known.size > 1) {
    // The handler bridges two built-in chunks. Resolving this correctly would
    // mean re-deriving chunk membership across the whole handler graph, which can
    // move built-in styles between chunks and change class names — so warn only.
    if (inDevMode()) {
      console.warn(
        `[Tasty] Handler ${describeHandler(lookupStyles, options)} depends on ` +
          `styles from different chunks (${[...known].sort().join(', ')}). ` +
          `Chunks are cached independently, so this handler will be invoked once ` +
          `per chunk with only part of its dependencies and can emit stale CSS. ` +
          `Split it into per-chunk handlers, or have one property expand into the ` +
          `others before chunking.`,
      );
    }

    return;
  }

  if (unknown.length === 0) return;

  // Exactly one known chunk → custom names join it. No known chunk → pin them
  // together in `misc`, where they would land anyway, so they stay together even
  // if one of them later becomes known.
  const target = known.size === 1 ? [...known][0] : CHUNK_NAMES.MISC;

  for (const styleName of unknown) {
    assignStyleChunk(styleName, target);
  }
}

export interface HandlerRegistration {
  handler: StyleHandler;
  options?: RegisterHandlerOptions;
}

/**
 * Register custom handlers, as one `configure()` call does.
 *
 * Each style name has one handler. A new handler takes over each name it
 * handles from that name's current handler, which is removed from all of its
 * names: its names are one group because they write the same CSS properties
 * with priorities (`hide` beats `display`), so it can't keep some of them. The
 * new handler's `reads` take nothing over, and handlers that only read a name
 * stay when the name's handler is replaced (`gap` keeps reading `display`).
 *
 * A name the displaced handler handled and no handler handles once the whole
 * batch is in gets no output of its own: a plain CSS alias would emit
 * `hide: true`, which is not CSS. Handlers that read it still do (`overflow`
 * still reads a `textOverflow` nobody handles). The warning comes once per
 * registration, after the whole batch, so a later handler in the same batch
 * can still take those names over.
 *
 * Note: this bypasses the `configure()` lock, so calling it after styles have
 * been generated changes the handlers for already-emitted class names. Prefer
 * `configure({ handlers })`, which is rejected after first render.
 */
export function registerHandlers(
  registrations: readonly HandlerRegistration[],
): void {
  // A custom handler replaces a built-in one, so the built-ins come first.
  predefine();

  // A name a displaced handler handled → the registration that displaced it.
  const displaced = new Map<string, HandlerRegistration>();

  for (const registration of registrations) {
    const { handler, options } = registration;
    const lookupStyles = handler.__lookupStyles;

    if (!lookupStyles || lookupStyles.length === 0) {
      if (devMode) {
        console.warn(
          '[Tasty] Cannot register handler without __lookupStyles property.',
        );
      }
      continue;
    }

    alignHandlerChunks(lookupStyles, options);

    for (const styleName of handledStyles(handler)) {
      const previous = handlerOf(styleName);

      if (!previous || previous === handler) continue;

      removeHandler(previous);

      for (const name of handledStyles(previous)) {
        if (!displaced.has(name)) displaced.set(name, registration);
      }
    }

    for (const styleName of lookupStyles) {
      // A plain CSS property no handler has registered yet keeps its alias
      // when a handler starts reading it.
      if (readsOnly(handler, styleName)) {
        STYLE_HANDLER_MAP[styleName] ??= [createStyle(styleName)];
      }
      addStyleHandler(styleName, handler);
    }
  }

  const unhandled = new Map<HandlerRegistration, string[]>();

  for (const [styleName, registration] of displaced) {
    if (handlerOf(styleName)) continue;

    // Keeps the name off the plain-alias fallback; readers, if any, stay.
    STYLE_HANDLER_MAP[styleName] ??= [];

    const names = unhandled.get(registration);
    if (names) names.push(styleName);
    else unhandled.set(registration, [styleName]);
  }

  if (unhandled.size > 0 && inDevMode()) {
    for (const [{ handler, options }, names] of unhandled) {
      warnAboutUnhandledStyles(handler.__lookupStyles, names, options);
    }
  }
}

/**
 * Register one custom handler. See {@link registerHandlers}, which a
 * `configure()` call uses for all of its handlers at once.
 */
export function registerHandler(
  handler: StyleHandler,
  options?: RegisterHandlerOptions,
): void {
  registerHandlers([{ handler, options }]);
}

/**
 * Remove a handler from every name it receives. Each name keeps its entry,
 * even an empty one: a name it read keeps its own handler, or the alias
 * `registerHandlers` gave it, and a name it handled waits for
 * `registerHandlers` to find it a new handler or leave it empty.
 */
function removeHandler(handler: AnyStyleHandler): void {
  for (const styleName of handler.__lookupStyles) {
    const handlers = STYLE_HANDLER_MAP[styleName];
    if (!handlers) continue;

    // Never delete the entry: a missing one falls back to a plain alias,
    // which a name a replacement left without a handler must not get.
    STYLE_HANDLER_MAP[styleName] = handlers.filter((h) => h !== handler);
  }
}

/** Name the styles a replacement left without a handler. */
function warnAboutUnhandledStyles(
  lookupStyles: string[],
  styleNames: string[],
  options?: RegisterHandlerOptions,
): void {
  const list = [...styleNames].sort().join(', ');

  console.warn(
    `[Tasty] Custom handler ${describeHandler(lookupStyles, options)} replaced ` +
      `a handler that also handled: ${list}. No handler handles them now, so ` +
      `they emit no CSS of their own: add them to this handler and delegate ` +
      `through \`styleHandlers.*\`, or use a style name that isn't shared.`,
  );
}

// ============================================================================
// Wrapped Style Handlers Export
// ============================================================================

/**
 * Create a wrapped handler that can be safely called by users.
 * The wrapper preserves __lookupStyles for proper registration.
 */
function wrapHandler<
  T extends { __lookupStyles: string[]; __readStyles?: string[] },
>(handler: T): T {
  const fn = handler as unknown as (props: unknown) => unknown;
  const wrapped = ((props: unknown) => fn(props)) as unknown as T;
  wrapped.__lookupStyles = handler.__lookupStyles;
  if (handler.__readStyles) wrapped.__readStyles = handler.__readStyles;
  return wrapped;
}

function wrapHandlerRecord<
  T extends Record<string, { __lookupStyles: string[] }>,
>(handlers: T): T {
  return Object.fromEntries(
    Object.entries(handlers).map(([name, handler]) => [
      name,
      wrapHandler(handler),
    ]),
  ) as T;
}

const wrappedLogicalStyleHandlers = wrapHandlerRecord(logicalStyleHandlers);

/**
 * Exported object containing wrapped predefined style handlers.
 * Users can import and call these to extend or delegate to built-in behavior.
 *
 * Internal handlers use *Style suffix for searchability.
 * External API uses short names for convenience.
 *
 * @example
 * ```ts
 * import { styleHandlers, configure } from '@tenphi/tasty';
 *
 * configure({
 *   handlers: {
 *     fill: ({ fill }) => {
 *       if (fill?.startsWith('gradient:')) {
 *         return { background: fill.slice(9) };
 *       }
 *       return styleHandlers.fill({ fill });
 *     },
 *   },
 * });
 * ```
 */
export const styleHandlers = {
  blockSize: wrapHandler(blockSizeStyle),
  border: wrapHandler(borderStyle),
  color: wrapHandler(colorStyle),
  display: wrapHandler(displayStyle),
  overflow: wrapHandler(overflowStyle),
  fade: wrapHandler(fadeStyle),
  fill: wrapHandler(fillStyle),
  svgFill: wrapHandler(svgFillStyle),
  flow: wrapHandler(flowStyle),
  gap: wrapHandler(gapStyle),
  height: wrapHandler(heightStyle),
  inset: wrapHandler(insetStyle),
  inlineSize: wrapHandler(inlineSizeStyle),
  ...wrappedLogicalStyleHandlers,
  margin: wrapHandler(marginStyle),
  outline: wrapHandler(outlineStyle),
  padding: wrapHandler(paddingStyle),
  placement: wrapHandler(placementStyle),
  preset: wrapHandler(presetStyle),
  radius: wrapHandler(radiusStyle),
  scrollMargin: wrapHandler(scrollMarginStyle),
  scrollPadding: wrapHandler(scrollPaddingStyle),
  scrollbar: wrapHandler(scrollbarStyle),
  shadow: wrapHandler(shadowStyle),
  transition: wrapHandler(transitionStyle),
  userSelect: wrapHandler(userSelectStyle),
  width: wrapHandler(widthStyle),
} as const;
