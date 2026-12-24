/**
 * No app imports this file. A UI library publishes the types of what it makes
 * with Tasty, and it lists only `@tastyle/react`. So `tsc` has to find a public
 * name for every option and every result, or it stops here.
 */
import * as tasty from '@tastyle/react';

/** Writes the types of the arguments and of the result, not `typeof fn`. */
const wrap =
  <Args extends unknown[], Result>(fn: (...args: Args) => Result) =>
  (...args: Args) =>
    fn(...args);

export const useStyles = wrap(tasty.useStyles);
export const useGlobalStyles = wrap(tasty.useGlobalStyles);
export const useRawCSS = wrap(tasty.useRawCSS);
export const useKeyframes = wrap(tasty.useKeyframes);
export const useProperty = wrap(tasty.useProperty);
export const useFontFace = wrap(tasty.useFontFace);
export const useCounterStyle = wrap(tasty.useCounterStyle);
export const useFunction = wrap(tasty.useFunction);

export const computeStyles = wrap(tasty.computeStyles);
export const configure = wrap(tasty.configure);
export const gapHandler = tasty.defineHandler(['gap'], ({ gap }) => ({
  gap: String(gap),
}));
export const fillHandler = tasty.styleHandlers.fill;
export const filterBaseProps = (
  ...args: Parameters<typeof tasty.filterBaseProps>
) => tasty.filterBaseProps(...args);
export const generateTypographyTokens = wrap(tasty.generateTypographyTokens);
export const inspectConfig = wrap(tasty.inspectConfig);
export const parseColor = wrap(tasty.parseColor);
export const parseStyle = wrap(tasty.parseStyle);
export const renderStyles = wrap(tasty.renderStyles);
export const resolveRecipes = wrap(tasty.resolveRecipes);

export const createInjector = wrap(tasty.createInjector);
export const fontFace = wrap(tasty.fontFace);
export const gc = wrap(tasty.gc);
export const inject = wrap(tasty.inject);
export const injectGlobal = wrap(tasty.injectGlobal);
export const injectRawCSS = () => tasty.createInjector().injectRawCSS('');
export const keyframes = wrap(tasty.keyframes);
export const property = wrap(tasty.property);
export const debug = { ...tasty.tastyDebug };
export const cleanupHistory = () =>
  tasty.tastyDebug.cache().metrics?.cleanupHistory;
