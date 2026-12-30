import { CSS_WIDE_KEYWORDS, RE_NUMBER } from '../parser/const';
import type { StyleDetails } from '../parser/types';
import { toSnakeCase } from '../utils/string';
import { parseStyle } from '../utils/styles';
import type { StyleValue } from '../utils/styles';
import { checkInDevEnv } from '../utils/warnings';
import { createHandler } from './create-handler';
import { warnValue } from './read-groups';

const MAP: Record<string, string[]> = {
  fade: ['mask', 'mask-composite'],
  translate: ['transform', 'translate'],
  rotate: ['transform', 'rotate'],
  scale: ['transform', 'scale'],
  fill: ['background-color'],
  image: [
    'background-image',
    'background-position',
    'background-size',
    'background-repeat',
    'background-attachment',
    'background-origin',
    'background-clip',
  ],
  background: [
    'background-color',
    'background-image',
    'background-position',
    'background-size',
    'background-repeat',
    'background-attachment',
    'background-origin',
    'background-clip',
  ],
  border: [
    'border',
    'border-top',
    'border-right',
    'border-bottom',
    'border-left',
  ],
  filter: ['filter', 'backdrop-filter'],
  radius: ['border-radius'],
  shadow: ['box-shadow'],
  outline: ['outline', 'outline-offset'],
  preset: [
    'font-size',
    'line-height',
    'letter-spacing',
    'font-weight',
    'font-style',
  ],
  text: ['font-weight', 'text-decoration-color'],
  color: ['color'],
  opacity: ['opacity'],
  theme: [
    'color',
    'background-color',
    'background-image',
    'box-shadow',
    'border',
    'border-radius',
    'outline',
    'opacity',
  ],
  width: ['max-width', 'min-width', 'width'],
  height: ['max-height', 'min-height', 'height'],
  gap: ['gap', 'margin'],
  inset: ['inset', 'top', 'right', 'bottom', 'left'],
  'block-size': ['max-block-size', 'min-block-size', 'block-size'],
  'inline-size': ['max-inline-size', 'min-inline-size', 'inline-size'],
  'svg-fill': ['fill'],
  hide: ['display'],
  flow: ['flex-flow', 'grid-auto-flow'],
  align: ['align-items', 'align-content'],
  justify: ['justify-items', 'justify-content'],
  place: ['align-items', 'align-content', 'justify-items', 'justify-content'],
  'grid-areas': ['grid-template-areas'],
  'grid-columns': ['grid-template-columns'],
  'grid-rows': ['grid-template-rows'],
  scrollbar: ['scrollbar-color', 'scrollbar-width', 'scrollbar-gutter'],
};

/** `inline-padding`, which CSS calls `padding-inline`. */
const RE_AXIS_STYLE =
  /^(block|inline)-(padding|margin|inset|border|scroll-margin|scroll-padding)$/;

/** The name in a transition as CSS writes it: `max-height` for `maxHeight`. */
export function transitionName(written: string): string {
  // Only a custom property has a name with a case of its own.
  if (written.includes('--')) return written;
  return /[a-z][A-Z]/.test(written)
    ? toSnakeCase(written)
    : written.toLowerCase();
}

/**
 * The CSS properties behind a name that `transitionName()` gives. Any name that
 * is no style of Tasty is a property itself.
 */
export function transitionProperties(name: string): string[] {
  // A name from `Object.prototype`, such as `constructor`, is not in the map.
  return Object.hasOwn(MAP, name)
    ? MAP[name]
    : [name.replace(RE_AXIS_STYLE, '$2-$1')];
}

const EASINGS = new Set(
  'ease ease-in ease-out ease-in-out linear step-start step-end'.split(' '),
);
const RE_EASING_FUNCTION = /^(cubic-bezier|steps|linear)\(/;

type Kind = 'time' | 'function' | 'easing' | 'behavior' | 'name';

/** CSS tells the words of a transition apart by their kind, not their place. */
export function kindOf(word: string): Kind {
  if (/^[-+]?\.?\d/.test(word)) return 'time';
  if (word.includes('(')) {
    // `var()` of a `$token`, or another one that can give a time.
    return RE_EASING_FUNCTION.test(word) ? 'easing' : 'function';
  }
  if (EASINGS.has(word)) return 'easing';
  return word === 'allow-discrete' || word === 'normal' ? 'behavior' : 'name';
}

function getTiming(name: string): string {
  const varName = name.startsWith('--')
    ? `${name}-transition`
    : `--${name}-transition`;
  // `$transition` is one of Tasty's default properties, so it always has a
  // value: no fallback of its own is needed.
  return `var(${varName}, var(--transition))`;
}

/**
 * Whether a property sets another one too, as `border` sets `border-top`. The
 * names tell it, except for these: `row-gap` is a part of `gap`, a corner is a
 * part of `border-radius` and not of `border-top`, and `flex-direction` is one
 * of `flex-flow` and not of `flex`.
 *
 * It is also true for `outline` and `outline-offset`. That does no harm: a
 * property has the same time before and after one that doesn't set it.
 */
function covers(style: string, part: string): boolean {
  const name = part
    .replace(/^(border-|).+-(gap|radius)$/, '$1$2')
    .replace(/^flex-(direction|wrap)$/, 'flex-flow');
  return (
    style === 'all' ||
    style === part ||
    // `flex` doesn't set `flex-flow`, and no group has what it does set.
    (style !== 'flex' && `${name}-`.startsWith(`${style}-`))
  );
}

/** Warns about what CSS can't read as one transition of a list. */
function checkTransition(
  value: StyleValue,
  group: StyleDetails,
  isInList: boolean,
): void {
  checkInDevEnv(() => {
    const { all: words, parts } = group;
    const count = (kind: Kind) =>
      words.filter((word) => kindOf(word.toLowerCase()) === kind).length;
    const whole = words.find((written) => {
      const word = written.toLowerCase();
      return CSS_WIDE_KEYWORDS.has(word) || (isInList && word === 'none');
    });
    let problem: string | undefined;

    if (parts.length > 1) {
      problem = 'this style reads no slash. Write a space instead.';
    } else if (words.some((word) => word.includes('!'))) {
      problem = 'write it without "!important".';
    } else if (whole) {
      problem = `"${whole}" can only be the whole value.`;
    } else if (!count('name')) {
      problem =
        'it needs the name of a style or a property, such as "fill 0.2s" or ' +
        '"all 0.2s". A "$token" can\'t be the name.';
    } else if (count('name') > 1 || count('easing') > 1 || count('time') > 2) {
      problem =
        'a transition has one name, one easing and two times: the duration, ' +
        'then the delay. Write a comma before the next one, such as ' +
        '"fill 0.2s, radius 0.2s".';
    } else if (words.some((word) => RE_NUMBER.test(word) && +word !== 0)) {
      problem = 'a time needs a unit, such as "200ms" or "0.2s".';
    }
    if (problem) warnValue('transition', value, problem);
  });
}

function handleTransition({ transition }: { transition?: StyleValue }) {
  if (!transition) return null;

  const processed = parseStyle(transition);
  const lowercase = processed.output.toLowerCase();

  // `none` turns every transition off. It is the whole value, not a property
  // name to transition with a timing token of its own.
  if (lowercase === 'none' || CSS_WIDE_KEYWORDS.has(lowercase)) {
    return { transition: lowercase };
  }

  // In CSS the last one wins, so the order of the properties matters.
  const result = new Map<string, string>();
  const put = (style: string, value: string) => {
    result.delete(style);
    result.set(style, value);
  };
  // The properties that an entry names alone.
  const named = new Map<string, string>();

  for (const group of processed.groups) {
    const { all } = group;
    if (!all.length) continue;

    // The first time is the duration and the second the delay, so the order of
    // the words stays.
    const timing: string[] = [];
    let name: string | undefined;
    let hasDuration = false;

    for (const written of all) {
      // Only a custom property has a name with a case of its own.
      const word = written.includes('--') ? written : written.toLowerCase();
      const kind = kindOf(word);

      if (kind === 'name' && name === undefined) {
        name = word === written ? word : transitionName(written);
        continue;
      }
      if (kind !== 'easing' && kind !== 'behavior') hasDuration = true;
      // CSS ignores a time without a unit, also a zero.
      timing.push(word === '0' ? '0s' : word);
    }
    checkTransition(transition, group, processed.groups.length > 1);

    if (name === undefined) continue;
    if (!hasDuration) timing.unshift(getTiming(name));

    const value = timing.join(' ');
    const styles = transitionProperties(name);
    const covered = [...named].filter(([style]) =>
      styles.some((other) => covers(other, style)),
    );

    for (const style of styles) put(style, value);
    if (styles.length > 1) {
      // They keep their own times, whatever the order: in `opacity 120ms,
      // theme`, the opacity is the author's intent.
      for (const [style, own] of covered) put(style, own);
    } else {
      for (const [style] of covered) named.delete(style);
      named.set(styles[0], value);
    }
  }

  // Maybe no group has a name.
  if (!result.size) return null;

  return { transition: [...result].map((entry) => entry.join(' ')).join(', ') };
}

export const transitionStyle = createHandler(['transition'], handleTransition);
