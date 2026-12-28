import { CSS_WIDE_KEYWORDS } from '../parser/const';
import { toSnakeCase } from '../utils/string';
import { parseStyle } from '../utils/styles';
import { checkInDevBuild } from '../utils/warnings';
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
};

const EASINGS = new Set(
  'ease ease-in ease-out ease-in-out linear step-start step-end'.split(' '),
);
const RE_EASING_FUNCTION = /^(cubic-bezier|steps|linear)\(/;

export type TransitionWordKind =
  'time' | 'function' | 'easing' | 'behavior' | 'name';

/** CSS tells the words of a transition apart by their kind, not their place. */
export function transitionWordKind(word: string): TransitionWordKind {
  if (EASINGS.has(word) || RE_EASING_FUNCTION.test(word)) return 'easing';
  if (word === 'allow-discrete' || word === 'normal') return 'behavior';
  if (/^[-+]?\.?\d/.test(word)) return 'time';
  // `var()` of a `$token`, or another one that can give a time.
  return word.includes('(') ? 'function' : 'name';
}

function getTiming(name: string): string {
  const varName = name.startsWith('--')
    ? `${name}-transition`
    : `--${name}-transition`;
  // `$transition` is one of Tasty's default properties, so it always has a
  // value: no fallback of its own is needed.
  return `var(${varName}, var(--transition))`;
}

/** Warns about what CSS can't read as one transition. */
function checkTransition(
  value: string,
  kinds: TransitionWordKind[],
  hasSlash: boolean,
): void {
  checkInDevBuild(() => {
    const count = (kind: TransitionWordKind) =>
      kinds.filter((item) => item === kind).length;

    if (hasSlash) {
      warnValue(
        'transition',
        value,
        'this style reads no slash. Write a space instead.',
      );
    } else if (!count('name')) {
      warnValue(
        'transition',
        value,
        'it needs the name of a style or a property, such as "fill 0.2s" or ' +
          '"all 0.2s". A "$token" can\'t be the name.',
      );
    } else if (count('name') > 1 || count('easing') > 1 || count('time') > 2) {
      warnValue(
        'transition',
        value,
        'a transition has one name, one easing and two times: the duration, ' +
          'then the delay. Write a comma before the next one, such as ' +
          '"fill 0.2s, radius 0.2s".',
      );
    }
  });
}

function handleTransition({ transition }: { transition?: string }) {
  if (!transition) return null;

  const processed = parseStyle(transition);
  const lowercase = processed.output.toLowerCase();

  // `none` turns every transition off. It is the whole value, not a property
  // name to transition with a timing token of its own.
  if (lowercase === 'none' || CSS_WIDE_KEYWORDS.has(lowercase)) {
    return { transition: lowercase };
  }

  const map: Record<string, string> = {};
  // Properties set by an entry that names exactly one property. A group such
  // as `theme` that also covers one of them leaves it alone, whatever the
  // order: in `opacity 120ms ease-in-out, theme`, the opacity entry is the
  // author's intent, not something `theme` should silently overwrite. Entries
  // of the same kind still resolve last-wins, as CSS does.
  const named = new Set<string>();

  for (const { all, parts } of processed.groups) {
    if (!all.length) continue;

    // Only a custom property has a name with a case of its own.
    const words = all.map((word) =>
      word.includes('--') ? word : word.toLowerCase(),
    );
    const kinds = words.map(transitionWordKind);
    const nameIndex = kinds.indexOf('name');
    checkTransition(transition, kinds, parts.length > 1);

    if (nameIndex < 0) continue;

    let name = words[nameIndex];
    // `maxHeight` is `max-height`, as the name of a style is.
    if (name !== all[nameIndex] && /[a-z][A-Z]/.test(all[nameIndex])) {
      name = toSnakeCase(all[nameIndex]);
    }

    // The first time is the duration and the second the delay, so the order of
    // the words stays. CSS ignores a time without a unit, also a zero.
    const timing = words
      .filter((_, i) => i !== nameIndex)
      .map((word) => (word === '0' ? '0s' : word));
    const hasDuration = kinds.some(
      (kind, i) => i !== nameIndex && kind !== 'easing' && kind !== 'behavior',
    );
    if (!hasDuration) timing.unshift(getTiming(name));

    const value = timing.join(' ');
    const styles = MAP[name] ?? [name];
    const isGroup = styles.length > 1;

    for (const style of styles) {
      if (isGroup && named.has(style)) continue;
      map[style] = value;
      if (!isGroup) named.add(style);
    }
  }

  // Maybe no group has a name.
  const result = Object.keys(map)
    .map((style) => `${style} ${map[style]}`)
    .join(', ');
  if (!result) return null;

  return { transition: result };
}

export const transitionStyle = createHandler(['transition'], handleTransition);
