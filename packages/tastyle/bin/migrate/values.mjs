/**
 * Values that Tasty 4 reads in another way, each with the one that gives the
 * CSS of Tasty 3. It only knows texts, not where they are in the code.
 */
import { splitSelectorsSafely } from '@tastyle/core/internal/state-keys';

/** What a value can have, and one word of it: a function is a part of a word. */
const FUNCTION = String.raw`\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)`;
const GROUP = new RegExp(String.raw`(?:[^,()]|${FUNCTION})+`, 'g');
const WORD = new RegExp(String.raw`(?:[^\s,()]|${FUNCTION})+`, 'g');

const EASING =
  /^(ease|ease-in|ease-out|ease-in-out|linear|step-start|step-end|(cubic-bezier|steps|linear)\(.*)$/i;
const TIME = /^[-+]?\.?\d|\(|^\$/;
const SIDE = /^(top|right|bottom|left|start|end)$/;
const LINE_STYLE =
  /^(none|hidden|dotted|dashed|solid|double|groove|ridge|inset|outset)$/;
const LINE_WIDTH =
  /^([-+]?\.?\d|\$|\((?!#)|(calc|min|max|clamp|var)\(|(thin|medium|thick)$)/;
const NAMED_WIDTH = /(?<![\w$#-])(thin|medium|thick)(?![\w-])/g;
const CSS_KEYWORD = /^(inherit|initial|unset|revert|revert-layer)$/;

/** Styles in which `''` was a value, with that value. */
const EMPTY_VALUES = {
  ...Object.fromEntries(
    ['padding', 'margin', 'scrollMargin', 'scrollPadding'].flatMap((name) =>
      ['', 'Top', 'Right', 'Bottom', 'Left'].map((side) => [name + side, '0']),
    ),
  ),
  ...Object.fromEntries(
    ['width', 'height', 'blockSize', 'inlineSize'].flatMap((name) => {
      const limited = name[0].toUpperCase() + name.slice(1);
      return [
        [name, 'auto'],
        [`min${limited}`, 'initial'],
        [`max${limited}`, 'initial'],
      ];
    }),
  ),
  inset: 'auto',
  preset: 'inherit',
  outline: '1ow',
};

/** Styles that had the word `longhand`. */
const LONGHAND_STYLE =
  /^(border|radius|((block|inline)?(padding|margin|inset|border|scroll(Margin|Padding))))$/i;

const FIXES = {
  transition: fixTransition,
  border: fixBorder,
  blockBorder: fixBorder,
  inlineBorder: fixBorder,
  borderTop: fixBorderSide,
  borderRight: fixBorderSide,
  borderBottom: fixBorderSide,
  borderLeft: fixBorderSide,
  radius: fixRadius,
  outline: fixOutline,
  scrollbar: fixScrollbar,
  scrollMargin: fixScrollSpace,
  scrollPadding: fixScrollSpace,
  blockScrollMargin: fixScrollSpace,
  blockScrollPadding: fixScrollSpace,
  inlineScrollMargin: fixScrollSpace,
  inlineScrollPadding: fixScrollSpace,
  fontStyle: (value) => (value === false ? { value: 'normal' } : null),
  textOverflow: (value) =>
    value === true ? { value: 'initial', kind: 'oddValue' } : null,
};

/** Whether `fixValue()` can have an answer for a style. */
export function canChange(name) {
  return (
    Object.hasOwn(FIXES, name) ||
    Object.hasOwn(EMPTY_VALUES, name) ||
    LONGHAND_STYLE.test(name)
  );
}

/**
 * The value that gives the CSS of Tasty 3, or null when it is the same one.
 *
 * @param {string} name The style.
 * @param {string | number | boolean} value
 * @returns {{ value?: string | boolean, kind?: string } | null} `kind` is the
 *   note for a person. Without a `value`, the text does not say which one it is.
 */
export function fixValue(name, value) {
  if (value === '') {
    return Object.hasOwn(EMPTY_VALUES, name)
      ? { value: EMPTY_VALUES[name], kind: 'oddValue' }
      : null;
  }
  const isLonghand =
    typeof value === 'string' &&
    LONGHAND_STYLE.test(name) &&
    /(?<![\w-])longhand(?![\w-])/.test(value);
  const text = isLonghand
    ? value.replace(/\s*(?<![\w-])longhand(?![\w-])/g, '').trim() ||
      (/scroll/i.test(name) ? '0' : true)
    : value;
  const fix = Object.hasOwn(FIXES, name) ? FIXES[name](text) : null;
  return fix ?? (isLonghand ? { value: text } : null);
}

/**
 * Changes the comma groups of a value. `change` takes the words of a group, and
 * gives the new ones, or null to leave the group as it is.
 */
function mapGroups(value, change) {
  return value.replace(GROUP, (group) => {
    const words = change(wordsOf(group));
    if (!words) return group;
    const [, before, after] = /^(\s*)[^]*?(\s*)$/.exec(group);
    return before + words.join(' ') + after;
  });
}

function wordsOf(text) {
  return text.match(WORD) ?? [];
}

/** The fix with the new text of a value, or null when it is the old one. */
function changeTo(value, newValue, kind) {
  return newValue === value ? null : { value: newValue, kind };
}

/**
 * Tasty 3 read a transition by the place of its words. Right after an easing
 * came the delay, so the duration was that of the tokens, and it left out what
 * followed.
 */
function fixTransition(value) {
  if (typeof value !== 'string') return null;
  const newValue = mapGroups(value, (words) => {
    const [name, second] = words;
    if (!/^[a-z$#-]/i.test(name) || EASING.test(name)) return null;
    const rest = words.slice(1);
    if (second === 'allow-discrete' && !rest.some((word) => TIME.test(word))) {
      return [name, '0s', ...rest];
    }
    if (!EASING.test(second))
      return words.length > 4 ? words.slice(0, 4) : null;
    if (!rest.some((word) => TIME.test(word))) return null;
    const token = name
      .replace(/^##(.+)$/, '$1-color')
      .replace(/^(\$\$|--)/, '');
    const timing = `($${token}-transition, $transition)`;
    return [name, timing, second, words[2]];
  });
  return changeTo(value, newValue, 'timeAfterEasing');
}

/** The parts of a line, as Tasty tells them apart. */
function readLine(words) {
  const line = { sides: words.filter((word) => SIDE.test(word)) };
  for (const word of words) {
    if (SIDE.test(word)) continue;
    const part = LINE_STYLE.test(word)
      ? 'style'
      : LINE_WIDTH.test(word)
        ? 'width'
        : 'color';
    line[part] ??= word;
  }
  return line;
}

function isHidden({ width, style }) {
  return parseFloat(width) === 0 || /^(none|hidden)$/.test(style);
}

/** The default of a part, when the group for all sides has another one. */
function needs(part, defaultPart) {
  return part && part !== defaultPart && defaultPart;
}

/**
 * A group for some sides took what it left out from the defaults of Tasty. Now
 * it takes that from the group for all sides. And the word `thin` had no
 * meaning.
 */
function fixBorder(value) {
  if (typeof value !== 'string') return null;
  const sized = value.replace(NAMED_WIDTH, '1bw');
  const kind = sized === value ? undefined : 'oddValue';
  let base;
  const newValue = mapGroups(sized, (words) => {
    const { sides, width, style, color } = readLine(words);
    if (sides.length === 0) {
      base = { width, style, color };
      return null;
    }
    if (!base || isHidden({ width, style }) || CSS_KEYWORD.test(color)) {
      return null;
    }
    // `0` and `none` are not taken from the group for all sides.
    const line = [
      width ?? (parseFloat(base.width) !== 0 && needs(base.width, '1bw')),
      style ?? (!isHidden({ style: base.style }) && needs(base.style, 'solid')),
      color ?? needs(base.color, '#border'),
    ].filter(Boolean);
    return line.length + sides.length > words.length
      ? [...line, ...sides]
      : null;
  });
  return changeTo(value, newValue, kind);
}

/**
 * The border of one side was plain CSS: without a style it had no line, and
 * without a color it had the color of the text.
 */
function fixBorderSide(value) {
  // `true` gave no CSS.
  if (value === true) return { value: false, kind: 'borderSide' };
  if (typeof value === 'number') {
    return value === 0
      ? null
      : { value: `${value}px none`, kind: 'borderSide' };
  }
  if (typeof value !== 'string' || value.match(GROUP)?.length !== 1)
    return null;

  const words = wordsOf(value);
  const { width, style, color } = readLine(words);
  if (
    words.length > 2 ||
    isHidden({ width, style }) ||
    CSS_KEYWORD.test(value)
  ) {
    return null;
  }
  // A token could be any part of the line.
  if (/^\(?\$|^var\(/.test(width)) return { kind: 'openBorderSide' };
  if (!style) return { value: `${value} none`, kind: 'borderSide' };
  return changeTo(
    value,
    [width ?? 'medium', style, color ?? 'currentColor'].join(' '),
  );
}

/** The slash in `radius` had no meaning. */
function fixRadius(value) {
  const words = typeof value === 'string' ? wordsOf(value) : [];
  // Tasty warns about a slash next to a word such as `top`.
  if (!words.includes('/') || words.some((word) => /^[a-z]+$/.test(word))) {
    return null;
  }
  const radii = words.filter((word) => word !== '/');
  if (radii.length > 4) return null;
  return { value: radii.join(' '), kind: 'oddValue' };
}

/** `thin` had no meaning, and neither had `auto` after a width. */
function fixOutline(value) {
  if (typeof value !== 'string') return null;
  const sized = value.replace(NAMED_WIDTH, '1ow');
  const words = wordsOf(value);
  const autoAt = words.indexOf('auto');
  if (autoAt === -1) return changeTo(value, sized, 'oddValue');
  // `auto` was the width here, and browsers ignore that.
  const hasWidth = words
    .slice(0, autoAt)
    .some((word) => LINE_WIDTH.test(word.replace(NAMED_WIDTH, '')));
  if (!hasWidth) return null;
  return {
    value: sized.replace(/(?<=\s)auto(?=\s|$)/, 'solid'),
    kind: 'oddValue',
  };
}

/** `styled` and `tiny` were other names of `thin`. */
function fixScrollbar(value) {
  if (typeof value !== 'string') return null;
  const words = wordsOf(value);
  const others = words.filter((word) => !/^(styled|tiny)$/.test(word));
  if (others.length === words.length) return null;
  const isSet = others.some((word) => /^[a-z]/.test(word));
  return { value: (isSet ? others : ['thin', ...others]).join(' ') };
}

/** A side without a size was `0` in these, and is `1x` now, as in `padding`. */
function fixScrollSpace(value) {
  if (typeof value !== 'string') return null;
  const newValue = mapGroups(value, (words) =>
    words.length > 0 && words.every((word) => SIDE.test(word))
      ? ['0', ...words]
      : null,
  );
  return changeTo(value, newValue, 'oddValue');
}

const AFFIX_PARTS = /\[[^\]]*\]|::?[\w-]+|\.[\w-]+|[\w-]+|\s+|[^]/g;
/** `:is(h1, h2)`, and not `:not(.active)`. */
const LIST_OF_SELECTORS = /\([^()]*[\s>+~,@A-Z][^()]*\)$/;

/**
 * The `$` of a sub-element, with the spaces that give its old selector.
 *
 * Tasty 3 ignored them. It put one before every element, and none before a
 * class, an attribute or a pseudo, which it added to what was before.
 */
export function fixAffix(affix) {
  return splitSelectorsSafely(affix).map(fixAffixItem).join(', ');
}

function fixAffixItem(item) {
  const hasSelf = item.replace(/\[[^\]]*\]/g, '').includes('@');
  let text = '';
  if (item.startsWith(':')) text = hasSelf ? '&' : '*';

  for (const { 0: part, index } of item.matchAll(AFFIX_PARTS)) {
    const isPseudo = part[0] === ':';
    const isAttached = part[0] === '.' || part[0] === '[';
    const isElement = /^[*@a-z]/i.test(part);
    const before = text.trimEnd();
    const last = before.at(-1) ?? '';
    let isJoined = false;
    let isApart = false;
    if (last === '&') {
      isJoined = isPseudo || (isAttached && !hasSelf);
      isApart = hasSelf && (isElement || isAttached);
    } else if (/[\w\]@-]/.test(last)) {
      isJoined = isPseudo || isAttached;
      isApart = isElement;
    } else if (last === '*' || last === ')') {
      isJoined = isPseudo;
      // `*Body` was the body itself, not what is in it. Tasty warns about it.
      isApart =
        /^[*@a-z]/.test(part) ||
        (isAttached &&
          (last === '*' || LIST_OF_SELECTORS.test(item.slice(0, index))));
    }
    text = isJoined
      ? before + part
      : isApart
        ? `${before} ${part}`
        : text + part;
  }
  return text;
}

/**
 * Whether a `$` has an element after the root: `& h1`. Tasty 3 wrote the name of
 * the element right after the class name, so the selector matched nothing.
 */
export function hasLostElement(affix) {
  return splitSelectorsSafely(affix).some(
    (item) => /^&\s+[*a-z]/i.test(item) && !item.includes('@'),
  );
}
