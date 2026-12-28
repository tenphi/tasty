/**
 * Where the nested styles of a styles object go: the selector of a sub-element,
 * with its `$`, and of a key that is a selector itself.
 */

import type { Styles } from '../styles/types';
import {
  pseudoElementIndex,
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

/**
 * The name to give the sub-element of a pseudo-element: `WebkitScrollbar` for
 * `::-webkit-scrollbar`.
 */
export function pseudoElementName(pseudoElement: string): string {
  return pseudoElement.replace(/[^a-z]+([a-z]?)/gi, (_, letter) =>
    letter.toUpperCase(),
  );
}

/** The states of one element: `:hover`, `.active` and `[open]`. */
const ELEMENT_STATES =
  /:[\w-]+(?:\((?:[^()]|\([^()]*\))*\))?|\.[\w-]+|\[[^\]]+\]/g;

/**
 * Warns about a style key that is a selector, and says what to write. One that
 * starts with `:` is ignored. The others still give their CSS.
 */
export function warnSelectorKey(
  key: string,
  isInSubElement: boolean | undefined,
): void {
  checkInDevBuild(() => {
    const isIgnored = key[0] === ':';
    const selector = isIgnored ? `&${key}` : key;
    const items = splitSelectorsSafely(selector);
    const [first] = items;
    const pseudoElement = first.slice(pseudoElementIndex(first));
    const states = items.map((item) => item.slice(1).match(ELEMENT_STATES));
    const isState = items.every(
      (item, i) => item === `&${states[i]?.join('')}`,
    );
    let fix: string;

    if (first.lastIndexOf('&') > 0) {
      fix = `the state in a value: fill: { '@parent(.dark)': … }`;
    } else if (isState && !pseudoElement) {
      const state = states.map((item) => item?.join(' & ')).join(' | ');
      fix = `the state in a value: fill: { '${isInSubElement ? `@own(${state})` : state}': … }`;
    } else {
      const name = pseudoElementName(pseudoElement) || 'Name';
      fix = `a sub-element: ${name}: { $: '${selector}', … }`;
    }

    emitWarning(
      'SELECTOR_KEY',
      `Style key "${key}" is a selector${isIgnored ? ', so Tasty ignores it' : ''}. ` +
        `Write ${fix}.`,
    );
  });
}

/**
 * The parts of a `$`, one group for each: a combinator with the spaces around
 * it, a space, an element, the root, and what attaches to an element (a pseudo,
 * a class or an attribute). A part in no group is what `$` can't have.
 */
const AFFIX_PARTS =
  /\s*([>+~])\s*|(\s+)|([a-zA-Z][a-zA-Z0-9-]*|[*@])|(&)|(::?-?[a-z][a-z0-9-]*(?:\((?:[^()]|\([^()]*\))*\))?|\.[a-zA-Z_-][\w-]*|\[[^\]]+\])|[^\s>+~@.:[\]A-Z]+|[^]/g;

/** After a combinator at the end of a selector, an element has to follow. */
const ENDS_IN_COMBINATOR = /[>+~] $/;

/**
 * Whether an item of the `$` of the sub-element `key` starts with an element,
 * or with the root and more.
 */
function startsWithElement(item: string, key: string): boolean {
  if (/^::|^:(?:before|after|first-line|first-letter)\b/.test(item)) {
    emitWarning(
      'INVALID_SELECTOR_AFFIX',
      `Selector affix "${item}" has no element before it. ` +
        `Write "&${item}" for the element itself, "@${item}" for this ` +
        `sub-element, or "*${item}" for every descendant.`,
    );
  } else if (item[0] === ':') {
    emitWarning(
      'INVALID_SELECTOR_AFFIX',
      `Selector affix "${item}" has no element before it. ` +
        `Write the state in a value, such as fill: ` +
        `{ '@own(:hover)': … }, or "*${item}" for every descendant.`,
    );
  } else if (/^[+~]/.test(item)) {
    emitWarning(
      'INVALID_SELECTOR_AFFIX',
      `Selector affix "${item}" targets elements outside the root scope. ` +
        `Write an element of the root before it: "> Element ${item}".`,
    );
  } else if (item === '&') {
    emitWarning(
      'INVALID_SELECTOR_AFFIX',
      `Selector affix "&" is the root itself. ` +
        `Write the styles of "${key}" in the root.`,
    );
  } else {
    return true;
  }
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
  const parts = (isAtRoot ? item.slice(1) : item).matchAll(AFFIX_PARTS);
  let selector = isAtRoot ? '' : ' ';
  let endsInOther = false;

  for (const [part, combinator, space, element, root, attached] of parts) {
    endsInOther = false;

    if (combinator) {
      if (ENDS_IN_COMBINATOR.test(selector)) {
        emitWarning(
          'INVALID_SELECTOR_AFFIX',
          `Selector affix "${item}" contains consecutive combinators.`,
        );
        return null;
      }
      selector = `${selector.trimEnd()} ${combinator} `;
    } else if (space) {
      selector += ' ';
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
    } else if (root || (attached?.[0] === ':' && attached.includes('&'))) {
      emitWarning(
        'INVALID_SELECTOR_AFFIX',
        `Selector affix "${item}" has "&" after its start. "&" is the root, ` +
          `so it can only come first. Write what is around the root as a ` +
          `state: fill: { '@parent(.dark)': … }.`,
      );
      return null;
    } else if (attached) {
      // An attribute is text. A pseudo can have elements as arguments.
      selector +=
        attached[0] === ':'
          ? transformSelectorContent(attached).replaceAll('@', self)
          : attached;
    } else {
      emitWarning(
        'INVALID_SELECTOR_AFFIX',
        `Selector affix "${item}" contains unrecognized token "${part}". ` +
          `Valid tokens: combinators (>, +, ~), element names (Uppercase), ` +
          `tags, *, @, &, pseudo (:hover, ::before), class (.name), ` +
          `attribute ([attr]).`,
      );
      return null;
    }
  }

  if (ENDS_IN_COMBINATOR.test(selector)) return selector + self;
  // With `@`, the item already says where this sub-element is.
  return endsInOther && !item.includes('@') ? `${selector} ${self}` : selector;
}
