/**
 * The at-rules that styles define, for the injector, the server collector, the
 * inline cache and the compiler.
 */

import { isFunctionsPolyfillEnabled } from '../config-state';
import { formatCounterStyleRule } from '../counter-style';
import { fontFaceContentHash, formatFontFaceRule } from '../font-face';
import {
  formatFunctionRule,
  parseFunctionName,
  registerFunctionPolyfill,
} from '../functions';
import type {
  CounterStyleDescriptors,
  FontFaceDescriptors,
  FunctionDefinition,
  PropertyDefinition,
} from '../injector/types';
import type { EffectiveDefinition } from '../properties';
import type { Styles } from '../styles/types';

import type { ServerStyleArtifactKind } from './artifacts';
import { formatPropertyRule } from './format-property';

export type AtRuleKind = Extract<
  ServerStyleArtifactKind,
  'property' | 'font-face' | 'counter-style' | 'function'
>;

export type WriteAtRule = (kind: AtRuleKind, key: string, css: string) => void;

type AtRule =
  | [kind: 'property', token: string, value: PropertyDefinition]
  | [kind: 'font-face', family: string, value: FontFaceDescriptors]
  | [kind: 'counter-style', name: string, value: CounterStyleDescriptors]
  | [kind: 'function', name: string, value: FunctionDefinition];

const AT_RULE_KEYS = [
  '@property',
  '@font-face',
  '@counter-style',
  '@function',
] as const;

/**
 * Calls `write` with each at-rule that `styles` define, `@keyframes` aside:
 * those are written only when a rule animates them. Call it before the styles
 * are rendered: with the polyfill, it registers the functions that their values
 * call.
 */
export function forEachAtRule(
  styles: Styles,
  write: (...rule: AtRule) => void,
): void {
  const isPolyfilled = isFunctionsPolyfillEnabled();
  if (isPolyfilled) {
    const functions = Object.entries(styles['@function'] || {});
    for (const [name, value] of functions) {
      if (value) registerFunctionPolyfill(name, value);
    }
  }

  for (const key of AT_RULE_KEYS) {
    const rules = styles[key];
    if (typeof rules !== 'object' || (isPolyfilled && key === '@function')) {
      continue;
    }

    for (const [name, value] of Object.entries(rules ?? {})) {
      // A font family can have many rules. One that is `undefined` or `null` is
      // not there.
      for (const rule of [value].flat()) {
        if (rule) write(...([key.slice(1), name, rule] as AtRule));
      }
    }
  }
}

/**
 * Calls `write` with the CSS of each at-rule that `styles` define. The key is
 * the CSS name of the rule, or a hash for `@font-face`, which has no name of its
 * own. The rest is as in {@link forEachAtRule}.
 *
 * @param resolveProperty - Which definition a property token gets
 */
export function formatAtRules(
  styles: Styles,
  resolveProperty: (
    token: string,
    definition: PropertyDefinition,
  ) => EffectiveDefinition | null,
  write: WriteAtRule,
): void {
  forEachAtRule(styles, (kind, name, value) => {
    if (kind === 'property') {
      const property = resolveProperty(name, value);
      if (property) {
        const { cssName, definition } = property;
        write(kind, cssName, formatPropertyRule(cssName, definition));
      }
    } else if (kind === 'font-face') {
      write(
        kind,
        fontFaceContentHash(name, value),
        formatFontFaceRule(name, value),
      );
    } else if (kind === 'counter-style') {
      write(kind, name, formatCounterStyleRule(name, value));
    } else {
      write(kind, parseFunctionName(name), formatFunctionRule(name, value));
    }
  });
}

/**
 * A configured rule, which gives way to one of a component with its name. A rule
 * outside a layer wins over one inside, wherever it comes: React moves those of
 * Server Components to the head, before the configured ones.
 */
export const formatWeakRule = (css: string): string =>
  `@layer tastyle { ${css} }`;
