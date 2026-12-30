/**
 * The at-rules of a server render. Apart from the collector, which a browser
 * bundle must not contain.
 */

import {
  getEffectiveProperties,
  getEffectivePropertiesByName,
  getSharedConfig,
  getStyleConfiguration,
  hasAutoPropertyTypes,
  resolveProperty,
} from '../config-resources';
import type { KeyframesSteps } from '../injector/types';
import { DEFAULT_PROPERTIES } from '../properties/defaults';
import type { Styles } from '../styles/types';

import type { ServerStyleCollector } from './collector';
import { formatConfiguredStyles } from './configured-styles';
import type { Configured } from './configured-styles';
import { formatAtRules } from './format-at-rules';
import type { WriteAtRule } from './format-at-rules';
import { formatKeyframesSteps } from './format-keyframes';

let configured: (Configured & { config: unknown }) | null = null;

/**
 * What a collector writes with its internals. Server Components read the
 * `@property` rules, because a page has both. It is the same for every request,
 * so it is made once for each `configure()`.
 */
export function getConfiguredStyles(): Configured {
  const config = getSharedConfig();
  if (!configured || configured.config !== config) {
    configured = {
      config,
      ...formatConfiguredStyles(
        getStyleConfiguration(),
        getEffectivePropertiesByName(),
        hasAutoPropertyTypes(),
      ),
    };
  }
  return configured;
}

/** Whether `configure()` adds CSS to the properties that Tasty itself has. */
export function hasConfiguredStyles(): boolean {
  const { atRules, definitions, styles } = getConfiguredStyles();
  return (
    getEffectiveProperties() !== DEFAULT_PROPERTIES ||
    atRules.length > definitions.size ||
    styles.some(({ rules }) => rules.length > 0)
  );
}

/** @param options - `weak` is for the rules of `configure()` */
export function collectAtRule(
  collector: ServerStyleCollector,
  [kind, key, css]: Parameters<WriteAtRule>,
  options?: { weak?: boolean },
): void {
  if (kind === 'property') collector.collectProperty(key, css);
  else if (kind === 'font-face') collector.collectFontFace(key, css);
  else if (kind === 'function') collector.collectFunction(key, css, options);
  else collector.collectCounterStyle(key, css, options);
}

/**
 * Collect the at-rules that styles define, `@keyframes` aside. In the browser
 * they come before the configured styles and before the types that values show,
 * and the first definition of a property wins. So call it first.
 */
export function collectAtRules(
  collector: ServerStyleCollector,
  styles: Styles,
): void {
  formatAtRules(styles, resolveProperty, (...rule) =>
    collectAtRule(collector, rule),
  );
}

/** Collect keyframes by the names of their rules, with the types they show. */
export function collectUsedKeyframes(
  collector: ServerStyleCollector,
  keyframes: Iterable<[name: string, steps: KeyframesSteps]>,
): void {
  for (const [name, steps] of keyframes) {
    const { css, declarations } = formatKeyframesSteps(steps);
    collector.collectKeyframes(name, `@keyframes ${name} { ${css} }`);
    collector.collectPropertyTypes([{ declarations }]);
  }
}
