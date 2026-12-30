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
import {
  createPropertyGraph,
  inferPropertyTypes,
} from '../properties/infer-types';
import type { InferenceRule, PropertyGraph } from '../properties/infer-types';
import type { ConfigTokens, Styles } from '../styles/types';

import { formatAtRules } from './format-at-rules';
import type { WriteAtRule } from './format-at-rules';
import { formatKeyframesSteps, getAnimatedRules } from './format-keyframes';
import { formatPropertyRule, hasPropertyType } from './format-property';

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
  /** The defaults of Tasty and `configure({ properties })`, by CSS name. */
  definitions: ReadonlyMap<string, PropertyDefinition>;
  /** The `@property` rules of these and of the global styles, by CSS name. */
  properties: ReadonlyMap<string, string>;
  /** Those for the types that values show, before `formatPropertyTypes()`. */
  types: ReadonlyMap<string, string>;
  /** Pages must not change it. */
  graph: PropertyGraph;
}

/**
 * The first definition of a property wins: the configured one, then the one of
 * a global style, then the type that a value shows.
 */
export function formatConfiguredStyles(
  config: StyleConfiguration,
  definitions: Configured['definitions'],
  autoPropertyTypes: boolean,
): Configured {
  const atRules: Parameters<WriteAtRule>[] = [];
  for (const [name, definition] of definitions) {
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
  const types = new Map<string, string>();
  for (const [kind, name, css] of atRules) {
    if (kind === 'property' && !propertyRules.has(name)) {
      propertyRules.set(name, css);
    }
  }

  const styles = renderConfiguredStyles(config);
  const graph = createPropertyGraph();
  const infer = (rules: readonly InferenceRule[]) => {
    for (const [name, type] of inferPropertyTypes(rules, graph, definitions)) {
      if (propertyRules.has(name)) continue;
      if (hasPropertyType(types.get(name), type.syntax!)) continue;
      types.set(name, formatPropertyRule(name, type));
    }
  };

  if (autoPropertyTypes) {
    for (const { rules, keyframes } of styles) {
      for (const steps of keyframes.values()) {
        infer([formatKeyframesSteps(steps)]);
      }
      infer(rules);
      getAnimatedRules(keyframes.values(), [rules]).forEach(infer);
    }
  }

  return {
    atRules,
    styles,
    definitions,
    properties: propertyRules,
    types,
    graph,
  };
}
