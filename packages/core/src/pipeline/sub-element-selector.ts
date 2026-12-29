/**
 * Where the nested styles of a styles object go: the selector of a sub-element,
 * with its `$`, and of a key that is a selector itself.
 */

import { RESERVED_ALIASES, outlineOf } from '../parser/state-key';
import { createStyle } from '../styles/createStyle';
import { getStyleHandlers } from '../styles/predefined';
import type { Styles } from '../styles/types';
import { isSelector } from '../utils/is-selector';
import { isStateMap } from '../utils/read-state-map';
import { toSnakeCase } from '../utils/string';
import {
  pseudoElementIndex,
  pseudoElementName,
  splitSelectorsSafely,
  transformSelectorContent,
} from '../utils/selector-transform';
import { checkInDevBuild } from '../utils/warnings';

import { emitWarning } from './warnings';

/**
 * Returns what the styles under `key` add to the selector they are nested in,
 * one text for each item of a list, or null when they can't have a selector:
 *
 * - `Label` gives ` [data-element="Label"]`, or what its `$` says.
 * - `&:hover` and `.active` give `:hover` and ` .active`.
 */
export function getNestedSelectors(
  key: string,
  styles: Styles,
  isInSubElement: boolean | undefined,
): string[] | null {
  if (!/^[A-Z]/.test(key)) {
    warnSelectorKey(key, isInSubElement);
    return splitSelectorsSafely(key).map((selector) => {
      // Comments can precede a later branch's nesting reference.
      const part = selector.replace(/^(?:\/\*[\s\S]*?\*\/\s*)+/, '');
      return part.startsWith('&') ? part.slice(1) : ` ${part}`;
    });
  }

  const items = splitSelectorsSafely(String(styles.$ ?? ''));
  if (items.length === 0) return [` ${elementSelector(key)}`];

  const selectors: string[] = [];
  for (const item of items) {
    const selector = readAffix(item, key);
    if (selector === null) return null;
    selectors.push(selector);
  }
  return selectors;
}

function elementSelector(name: string): string {
  return `[data-element="${name}"]`;
}

/** Warns about a style key with styles that starts with `@` and is no at-rule. */
export function warnAtKey(key: string, value: unknown): void {
  checkInDevBuild(() => {
    // Also the one in `@keyframes spin`, `@fontFace` and `@properties`.
    const start = key.toLowerCase().replace('-', '');
    const atRule = [
      '@keyframes',
      '@property',
      '@font-face',
      '@counter-style',
      '@function',
    ].find((name) => start.startsWith(name.replace('-', '').slice(0, 8)));
    if (!isStateMap(value) || key === atRule) return;

    const isState =
      /^@(?:media|supports|root|parent|own)?\(|^@starting$/.test(key) ||
      (/^@[\w-]+$/.test(key) && !RESERVED_ALIASES.has(key));
    const fix = atRule
      ? `Write '${atRule}': { name: … }.`
      : 'Write a state in a value: ' +
        `fill: { '${isState ? key : '@media(w < 600px)'}': … }.`;
    emitWarning(
      'SELECTOR_KEY',
      `Style key "${key}" can't have styles, so Tasty ignores it. ${fix}`,
    );
  });
}

/**
 * Whether a style key that is not one of `isSelector()` is a selector or a state
 * all the same: it has a sign that no name of a style has, or is `_` or `__`.
 */
export function isIgnoredKey(key: string): boolean {
  return /[\s:>*[,+~=|!^]|^__?$/.test(key);
}

/**
 * Warns about the key of a sub-element or a selector that has a value instead of
 * styles, such as `WebkitTextSizeAdjust: '100%'`.
 */
export function warnSubElement(key: string, value: unknown): void {
  checkInDevBuild(() => {
    const isProperty = /^(Webkit|Moz)[A-Z]/.test(key);
    // `false`, as in `condition && { … }`, is no sub-element. With styles,
    // `WebkitScrollbar` is one, and with a state map it can't be.
    if (!value || (isStateMap(value) && !(isProperty && '_' in value))) return;

    emitWarning(
      'SELECTOR_KEY',
      `Style key "${key}" ` +
        (/^[A-Z]/.test(key)
          ? 'starts with a capital letter, so it is a sub-element'
          : 'is a selector') +
        (isProperty
          ? `. For the CSS property, write "${toSnakeCase(key)}".`
          : `. It needs an object with styles, so Tasty ignores "${value}".`),
    );
  });
}

/** Warns about a style key that is the name of an element, such as `h1`. */
export function warnElementKey(key: string, value: unknown): void {
  checkInDevBuild(() => {
    // Only names that no CSS property has. A project can have a style `label`.
    if (
      !isStateMap(value) ||
      !/^(h[1-6]|[abgipqsu]|abbr|address|article|aside|audio|blockquote|body|br|button|canvas|caption|circle|cite|code|col|colgroup|dd|del|details|dfn|dialog|div|dl|dt|ellipse|em|fieldset|figcaption|figure|footer|form|header|hgroup|hr|html|iframe|img|input|ins|kbd|label|legend|li|line|main|mark|menu|meter|nav|ol|optgroup|option|output|path|picture|polygon|polyline|pre|progress|rect|samp|search|section|select|small|span|strong|sub|summary|sup|svg|table|tbody|td|template|textarea|tfoot|th|thead|time|tr|tspan|ul|use|var|video)$/.test(
        key,
      ) ||
      getStyleHandlers(key).some((handler) => handler !== createStyle(key))
    ) {
      return;
    }
    emitWarning(
      'SELECTOR_KEY',
      `Style key "${key}" is the name of an element, and Tasty reads it as a ` +
        `CSS property. Write a sub-element: Name: { $: '${key}', … }.`,
    );
  });
}

/**
 * Warns about a style key that is a selector or a state, and says what to write.
 * One of `isSelector()` still gives its CSS.
 */
export function warnSelectorKey(
  key: string,
  isInSubElement: boolean | undefined,
): void {
  checkInDevBuild(() => {
    // The states of `&:hover.x`, or null when the item has more than states. An
    // outline has `_` for an escape, and for what is in parentheses and quotes.
    const readElementStates = (item: string): string[] | null => {
      const states = Array.from(
        outlineOf(item).matchAll(
          /:[\w-]+(?:\(_*\))?|\.[\w\-\u0080-\uffff]+|\[[^\]]+\]/g,
        ),
        ({ index, 0: { length } }) => item.slice(index, index + length),
      );
      return item === `&${states.join('')}` ? states : null;
    };

    const isIgnored = !isSelector(key);
    // `_`, and what has an operator that only states have.
    const isState = isIgnored && /^_|^[^:[(]*[=|!^]| & /.test(key);
    // `:hover` and `[open]` are the element itself, and `+ a` is next to it.
    const items = splitSelectorsSafely(key).map((item) =>
      item.replace(/^(?=[:[])/, '&').replace(/^(?=[+~])/, '& '),
    );
    const [first] = items;
    // `.dark ` of `.dark & > a`, and the rest.
    const parent = first.slice(0, Math.max(first.lastIndexOf('&'), 0));
    const own = items.join(', ').slice(parent.length);
    const hasPseudoElement = pseudoElementIndex(first) < first.length;
    const states = (parent ? [own] : items).map(readElementStates);
    let fix: string;

    if (isState) {
      fix = `the state in a value: fill: { '${key}': … }`;
    } else if (items.includes('&')) {
      fix = 'the styles without it';
    } else if (parent.includes('&')) {
      fix = `a state that tells the elements apart: fill: { ':not(:first-child)': … }`;
    } else if (!hasPseudoElement && !states.includes(null)) {
      const state = states.map((item) => item!.join(' & ')).join(' | ');
      const all = [
        parent && '@parent(.dark)',
        state && isInSubElement ? `@own(${state})` : state,
      ];
      fix = `the state in a value: fill: { '${all.filter(Boolean).join(' & ')}': … }`;
    } else {
      const name = hasPseudoElement ? pseudoElementName(` ${own}`) : 'Name';
      const state = parent && `fill: { '@parent(.dark)': … }, `;
      fix = `a sub-element: ${name}: { $: '${own}', ${state}… }`;
    }

    emitWarning(
      'SELECTOR_KEY',
      `Style key "${key}" is a ${isState ? 'state' : 'selector'}` +
        `${isIgnored ? ', so Tasty ignores it' : ''}. Write ${fix}.`,
    );
  });
}

/**
 * The parts of a `$`, one group for each: spaces and combinators, an element,
 * and what attaches to an element (a pseudo, a class, an id or an attribute). A
 * part in no group is what `$` can't have. It reads an outline, where escapes
 * and what is in parentheses and quotes are `_`.
 */
const AFFIX_PARTS =
  /([\s>+~]+)|([a-zA-Z][a-zA-Z0-9-]*|[*@])|(::?-?[a-z][a-z0-9-]*(?:\(_*\))?|[.#](?!-?\d)[\w\-\u0080-\uffff]+|\[[^[\]]+\])|[^\s>+~@.:[\]A-Z]+|[^]/g;

/** After a combinator at the end of a selector, an element has to follow. */
const ENDS_IN_COMBINATOR = /[>+~] $/;

/**
 * Whether an item of the `$` of the sub-element `key` starts with an element,
 * or with the root and more.
 */
function startsWithElement(item: string, key: string): boolean {
  if (!/^[:+~]|^&$/.test(item)) return true;

  checkInDevBuild(() => {
    const noElement = `has no element before it. Write`;
    const problem = /^::|^:(?:before|after|first-line|first-letter)\b/.test(
      item,
    )
      ? `${noElement} "&${item}" for the element itself, "@${item}" for ` +
        `this sub-element, or "*${item}" for every descendant.`
      : item[0] === ':'
        ? `${noElement} the state in a value, such as fill: ` +
          `{ '@own(:hover)': … }, or "*${item}" for every descendant.`
        : item === '&'
          ? `is the root itself. Write the styles of "${key}" in the root.`
          : 'targets elements outside the root scope. Write an element of ' +
            `the root before it: "> Element ${item}".`;
    emitWarning(
      'INVALID_SELECTOR_AFFIX',
      `Selector affix "${item}" ${problem}`,
    );
  });
  return false;
}

/**
 * Reads one item of the `$` of the sub-element `key`. It is a selector as in
 * CSS, so a space means "inside", with two additions: a capitalized name is a
 * sub-element, and `@` is this one. The item starts inside of the root, or at
 * the root itself with `&`.
 *
 * This sub-element is added after a combinator at the end, and inside of
 * another sub-element at the end. Any other item is the whole selector.
 */
function readAffix(item: string, key: string): string | null {
  if (!startsWithElement(item, key)) return null;

  const self = elementSelector(key);
  const isAtRoot = item[0] === '&';
  const rest = isAtRoot ? item.slice(1) : item;
  // The item without quotes, escapes and attributes, where `&` and `@` are text.
  const signs = item
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\\./g, '')
    .replace(/\[[^[\]]*\]/g, '');
  let selector = isAtRoot ? '' : ' ';
  let endsInOther = false;

  if (signs.includes('&', 1)) {
    emitWarning(
      'INVALID_SELECTOR_AFFIX',
      `Selector affix "${item}" has "&" after its start. "&" is the root, ` +
        `so it can only come first. Write what is around the root as a ` +
        `state: fill: { '@parent(.dark)': … }.`,
    );
    return null;
  }

  for (const match of outlineOf(rest).matchAll(AFFIX_PARTS)) {
    const [outline, between, element, attached] = match;
    const part = rest.slice(match.index, match.index + outline.length);
    endsInOther = false;

    if (between) {
      const combinator = between.trim();
      if (combinator.length > 1) {
        emitWarning(
          'INVALID_SELECTOR_AFFIX',
          `Selector affix "${item}" contains consecutive combinators.`,
        );
        return null;
      }
      selector = `${selector.trimEnd()} ${combinator && `${combinator} `}`;
    } else if (element) {
      if (!selector.endsWith(' ')) {
        emitWarning(
          'INVALID_SELECTOR_AFFIX',
          `Selector affix "${item}" needs a space or a combinator ` +
            `before "${element}".`,
        );
        return null;
      }
      const isName = /^[A-Z]/.test(element);
      endsInOther = isName && element !== key;
      selector +=
        element === '@' ? self : isName ? elementSelector(element) : element;
    } else if (attached) {
      // An attribute is text. A pseudo can have elements as arguments.
      selector +=
        attached[0] === ':' ? transformSelectorContent(part, self) : part;
    } else {
      emitWarning(
        'INVALID_SELECTOR_AFFIX',
        `Selector affix "${item}" contains unrecognized token "${part}". ` +
          `Valid tokens: combinators (>, +, ~), element names (Uppercase), ` +
          `tags, *, @, &, pseudo (:hover, ::before), class (.name), ` +
          `id (#name), attribute ([attr]).`,
      );
      return null;
    }
  }

  if (ENDS_IN_COMBINATOR.test(selector)) return selector + self;
  // With `@`, the item already says where this sub-element is.
  return endsInOther && !signs.includes('@') ? `${selector} ${self}` : selector;
}
