/**
 * Format `@keyframes` rules, for the injector, the server collector and the
 * compiler.
 */

import type { KeyframesSteps } from '../injector/types';
import { emitWarning } from '../pipeline/warnings';
import type { InferenceRule } from '../properties/infer-types';
import { getStyleHandlers } from '../styles';
import { handlerInputs } from '../styles/create-handler';
import type { CSSMap, StyleHandler, StyleValueStateMap } from '../utils/styles';

/**
 * Convert keyframes steps to a CSS string, plus every step's declarations for
 * `@property` inference. A step has no states and no sub-elements, so a
 * handler's `$` selectors are ignored.
 */
export function formatKeyframesSteps(steps: KeyframesSteps): {
  css: string;
  declarations: string;
} {
  const rules: string[] = [];
  const allDeclarations: string[] = [];
  const ignored: string[] = [];

  for (const [key, value] of Object.entries(steps)) {
    // The type has no strings. One that comes without a type check must not be
    // read as a map: its characters would be the values of styles 0, 1, 2.
    if (typeof value === 'string') {
      ignored.push(`${key} { ${value} }`);
      continue;
    }

    const styles = (value || {}) as StyleValueStateMap;
    const styleNames = Object.keys(styles).sort();
    const styleMap: StyleValueStateMap = {};
    const handlerQueue: StyleHandler[] = [];
    const seenHandlers = new Set<StyleHandler>();

    styleNames.forEach((styleName) => {
      const style = styles[styleName];
      // A step has no states either. A handler would skip a map of them, or
      // give the property its default value.
      if (style && typeof style === 'object') {
        ignored.push(`${key} { ${styleName}: ${JSON.stringify(style)} }`);
        return;
      }
      styleMap[styleName] = style;
      getStyleHandlers(styleName).forEach((handler) => {
        if (!seenHandlers.has(handler)) {
          seenHandlers.add(handler);
          handlerQueue.push(handler);
        }
      });
    });

    const declarationPairs: { prop: string; value: string }[] = [];

    handlerQueue.forEach((handler) => {
      const filteredMap: StyleValueStateMap = {};
      for (const name of handlerInputs(handler)) {
        const v = styleMap[name];
        if (v !== undefined) filteredMap[name] = v;
      }

      const result = handler(filteredMap);
      if (!result) return;

      const results = Array.isArray(result) ? result : [result];
      results.forEach((cssMap) => {
        if (!cssMap || typeof cssMap !== 'object') return;
        const { $: _$, ...props } = cssMap as CSSMap;

        Object.entries(props).forEach(([prop, val]) => {
          if (val == null || val === '') return;

          if (Array.isArray(val)) {
            val.forEach((v) => {
              if (v != null && v !== '') {
                declarationPairs.push({ prop, value: String(v) });
              }
            });
          } else {
            declarationPairs.push({ prop, value: String(val) });
          }
        });
      });
    });

    const declarations = declarationPairs
      .map((d) => `${d.prop}: ${d.value}`)
      .join('; ');

    rules.push(`${key} { ${declarations.trim()} }`);
    if (declarations) allDeclarations.push(declarations);
  }

  if (ignored.length > 0) {
    emitWarning(
      'INVALID_KEYFRAMES_STEP',
      `Keyframes ignore this: ${ignored.join(' ')}. A step is an object of styles, not a CSS string, and each style has one value, without states: { opacity: 0.4 }.`,
    );
  }

  return { css: rules.join(' '), declarations: allDeclarations.join('; ') };
}

type Rules = readonly InferenceRule[];

const setsToken = (steps: KeyframesSteps): boolean =>
  Object.values(steps).some((step) =>
    Object.keys(step ?? {}).some((name) => /^([$#]|--)/.test(name)),
  );

/**
 * An element and the keyframes that it animates can refer to each other's
 * tokens: `$angle: '$start'`. A type then comes from both together. Most
 * keyframes set no token, so this is empty for them.
 *
 * @param elements - The rules of the element, and those of its sub-elements
 * @returns For each of these, the rules to give to `inferPropertyTypes()`. First
 *   give it the keyframes and the rules alone.
 */
export function getAnimatedRules(
  keyframes: Iterable<KeyframesSteps>,
  elements: readonly Rules[],
): Rules[] {
  const steps = [...keyframes].filter(setsToken).map(formatKeyframesSteps);
  return steps.length > 0 ? elements.map((rules) => [...steps, ...rules]) : [];
}

/**
 * Format a @keyframes rule as a CSS string.
 */
export function formatKeyframesCSS(
  name: string,
  steps: KeyframesSteps,
): string {
  return `@keyframes ${name} { ${formatKeyframesSteps(steps).css} }`;
}
