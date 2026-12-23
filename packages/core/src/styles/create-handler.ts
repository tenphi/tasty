import type {
  AnyStyleHandler,
  RawStyleHandler,
  StyleHandlerNames,
  StyleHandlerProps,
} from '../utils/styles';

/**
 * Turn a function into a handler by putting its style names on it.
 *
 * It changes the function itself, so pass one that nothing else uses.
 *
 * `handler` can declare narrower values than a style can have: it checks them
 * itself. The names have to be among the props it declares. The result takes
 * any style value, which is what the pipeline passes.
 */
export function createHandler<
  TProps extends object,
  const THandles extends readonly (keyof TProps & string)[],
  TResult,
  const TReads extends readonly (keyof TProps & string)[] = readonly [],
>(
  handles: THandles,
  handler: (props: TProps) => TResult,
  reads?: TReads,
): ((props: StyleHandlerProps<THandles[number] | TReads[number]>) => TResult) &
  StyleHandlerNames<THandles, TReads> {
  return Object.assign(handler, { handles, reads: reads ?? [] }) as never;
}

/**
 * Every name a handler receives.
 *
 * The order of the names decides the order of the rules a handler with several
 * state maps emits, so changing it reorders the CSS.
 */
export function handlerInputs(handler: AnyStyleHandler): readonly string[] {
  const { handles, reads } = handler;

  return reads.length ? [...reads, ...handles] : handles;
}

/** Whether a function is a finished handler, with its names on it. */
export function isHandler(
  value: RawStyleHandler | AnyStyleHandler,
): value is AnyStyleHandler {
  return Array.isArray((value as Partial<StyleHandlerNames>).handles);
}
