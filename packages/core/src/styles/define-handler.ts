import type {
  RawStyleHandler,
  StyleHandlerNames,
  StyleHandlerProps,
} from '../utils/styles';

import { createHandler } from './create-handler';

const isNameList = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((name) => typeof name === 'string');

/**
 * Declare a style handler with its style names inferred into the handler's
 * parameter type.
 *
 * ```ts
 * // A typo in the destructure is a type error.
 * handlers: {
 *   spacing: defineHandler(['gap', 'padding'], ({ gap, padding }) => …),
 * }
 * ```
 *
 * The result is the handler itself, with its names on it as `handles` and
 * `reads`. Built-in handlers have them too, so a handler that replaces one can
 * take over all of them:
 *
 * ```ts
 * fill: defineHandler(
 *   styleHandlers.fill.handles,
 *   (props) =>
 *     isGlass(props.fill) ? glass(props) : styleHandlers.fill(props),
 *   { reads: styleHandlers.fill.reads },
 * ),
 * ```
 *
 * The first list holds the names the handler **handles**: each style name has
 * one handler, so registering this one replaces the handler of each of them.
 * `reads` lists names it only **reads** to decide its output, which another
 * handler handles: it receives their values too, and runs when one of them is
 * present, but replacing their handler leaves it in place.
 *
 * ```ts
 * // Handles `gap` and its longhands, as the built-in does; reads `display`
 * // and `flow`, which other handlers emit.
 * gap: defineHandler(['gap', 'rowGap', 'columnGap'], ({ gap, display, flow }) => …, {
 *   reads: ['display', 'flow'],
 * }),
 * ```
 *
 * Values arrive **state-resolved but unparsed** — the raw authored DSL string
 * (`'2x'`, `'#purple.5'`), so call `parseStyle()` / `parseColor()` as needed. The
 * result is a kebab-case CSS declaration map (or an array of them); the reserved
 * `$` key applies the declarations to a nested selector.
 *
 * All names, read ones included, must belong to the same chunk. Names the
 * built-in chunk lists don't know are pulled into their handler's chunk
 * automatically at registration.
 */
export function defineHandler<
  const THandles extends readonly string[],
  const TReads extends readonly string[] = readonly [],
>(
  handles: THandles,
  handler: RawStyleHandler<
    StyleHandlerProps<THandles[number] | TReads[number]>
  >,
  options?: { reads?: TReads },
): RawStyleHandler<StyleHandlerProps<THandles[number] | TReads[number]>> &
  StyleHandlerNames<THandles, TReads> {
  const invalid = `[Tasty] Invalid handler definition for "${String(handles)}".`;
  const reads: unknown = options?.reads ?? [];

  if (!isNameList(handles)) {
    throw new Error(`${invalid} The style names must be an array of strings.`);
  }
  if (typeof handler !== 'function') {
    throw new Error(
      `${invalid} Expected a function after the style names: defineHandler(names, function).`,
    );
  }
  if (!isNameList(reads)) {
    throw new Error(`${invalid} \`reads\` must be an array of style names.`);
  }

  return createHandler(
    handles,
    // A new function each time: several definitions, each with its own names,
    // can share the one passed in.
    (props: StyleHandlerProps) => (handler as RawStyleHandler)(props),
    // A name the handler also handles is handled, not read.
    reads.filter((name) => !handles.includes(name)),
  ) as never;
}
