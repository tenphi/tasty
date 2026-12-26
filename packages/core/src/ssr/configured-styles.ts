/**
 * What the tokens and the global styles of a configuration write to a page. The
 * browser writes it with the first style.
 */

import type { KeyframesSteps, PropertyDefinition } from '../injector/types';
import { resolveSelectorKeyframes } from '../keyframes';
import type { SelectorKeyframes } from '../keyframes';
import { renderStyles } from '../pipeline';
import type { StyleResult } from '../pipeline';
import { getEffectiveDefinition } from '../properties';
import { PropertyTypeResolver } from '../properties/property-type-resolver';
import type { ConfigTokens, Styles } from '../styles/types';

import { formatAtRules } from './format-at-rules';
import type { WriteAtRule } from './format-at-rules';
import { formatKeyframesSteps } from './format-keyframes';
import { formatPropertyRule } from './format-property';

export interface StyleConfiguration {
  tokens: Styles | ConfigTokens;
  globalStyles: Record<string, Styles>;
  keyframes: Record<string, KeyframesSteps> | null;
  /** The at-rules that a style can replace, as styles define them. */
  atRules: Styles;
}

export interface ConfiguredStyles extends SelectorKeyframes {
  /** Tells the CSS of a collector apart. */
  key: string;
}

/** The rules of the tokens, then the ones of each global style. */
export function renderConfiguredStyles({
  tokens,
  globalStyles,
  keyframes,
}: StyleConfiguration): ConfiguredStyles[] {
  const render = (key: string, selector: string, styles: Styles) => ({
    key,
    ...resolveSelectorKeyframes(
      styles,
      renderStyles(styles, selector) as StyleResult[],
      keyframes,
    ),
  });

  return [
    render('__global:tokens', ':root', tokens),
    ...Object.entries(globalStyles).map(([selector, styles]) =>
      render(`__global:styles:${selector}`, selector, styles),
    ),
  ];
}

export interface Configured {
  /** The at-rules, without inferred types. The first one with a name wins. */
  atRules: Parameters<WriteAtRule>[];
  styles: ConfiguredStyles[];
  /** All `@property` rules by CSS name, with the types that values show. */
  properties: ReadonlyMap<string, string>;
  /** Waits for the values that the types of other properties depend on. */
  resolver: PropertyTypeResolver;
}

/**
 * The first definition of a property wins: the configured one, then the one of
 * a global style, then the type that a value shows.
 *
 * @param properties - The defaults of Tasty and `configure({ properties })`, by
 *   CSS name
 */
export function formatConfiguredStyles(
  config: StyleConfiguration,
  properties: ReadonlyMap<string, PropertyDefinition>,
  autoPropertyTypes: boolean,
): Configured {
  const atRules: Parameters<WriteAtRule>[] = [];
  for (const [name, definition] of properties) {
    atRules.push(['property', name, formatPropertyRule(name, definition)]);
  }
  for (const styles of [
    ...Object.values(config.globalStyles),
    config.atRules,
  ]) {
    formatAtRules(styles, getEffectiveDefinition, (...rule) =>
      atRules.push(rule),
    );
  }

  const propertyRules = new Map<string, string>();
  for (const [kind, name, css] of atRules) {
    if (kind === 'property' && !propertyRules.has(name)) {
      propertyRules.set(name, css);
    }
  }

  const styles = renderConfiguredStyles(config);
  const resolver = new PropertyTypeResolver();
  const infer = (declarations: string) =>
    resolver.scanDeclarations(
      declarations,
      (name) => propertyRules.has(name),
      (name, definition) =>
        propertyRules.set(name, formatPropertyRule(name, definition)),
    );

  if (autoPropertyTypes) {
    for (const { rules, keyframes } of styles) {
      for (const steps of keyframes.values()) {
        infer(formatKeyframesSteps(steps).declarations);
      }
      for (const { declarations } of rules) infer(declarations);
    }
  }

  return { atRules, styles, properties: propertyRules, resolver };
}
