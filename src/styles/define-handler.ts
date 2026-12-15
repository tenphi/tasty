import type {
  RawStyleHandler,
  ResolvedStyleValue,
  StyleHandlerResult,
} from '../utils/styles';

/**
 * Declare a style handler with its style names inferred into the handler's
 * parameter type.
 *
 * Without it, the tuple form needs a hand-written parameter annotation that can
 * silently drift from the name list:
 *
 * ```ts
 * // Annotation and name list are maintained separately.
 * handlers: {
 *   spacing: [['gap', 'padding'], ({ gap, padding }: { gap?: string; padding?: string }) => …],
 * }
 *
 * // Both come from the same array; a typo in the destructure is a type error.
 * handlers: {
 *   spacing: defineHandler(['gap', 'padding'], ({ gap, padding }) => …),
 * }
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
  handler: (
    props: Partial<
      Record<THandles[number] | TReads[number], ResolvedStyleValue>
    >,
  ) => StyleHandlerResult,
  options?: { reads?: TReads },
): [readonly string[], RawStyleHandler, { reads?: readonly string[] }?] {
  return options
    ? [handles, handler as RawStyleHandler, options]
    : [handles, handler as RawStyleHandler];
}
