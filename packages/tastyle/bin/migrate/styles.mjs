/**
 * Keeps the CSS of styles that Tasty 4 reads in another way: single values,
 * selectors, and a side or a limit without its base. Where only a person can
 * say what is right, it reports the place. It leaves out what Tasty 4 warns
 * about, because the linter and the console name those places.
 */
import {
  pseudoElementIndex,
  pseudoElementName,
  splitSelectorsSafely,
} from '@tastyle/core/internal/state-keys';
import { keyOf, textOf, unwrap, valuesIn } from './syntax.mjs';
import { canChange, fixAffix, fixValue, hasLostElement } from './values.mjs';

export const STYLE_NOTES = {
  // Rewritten. The CSS stays, but it may not be what the author meant.
  timeAfterEasing:
    "In transition, a time after the easing was the delay. Now it is the duration, as in CSS. If you meant the duration, write 'fill ease-in 0.2s' again.",
  borderSide:
    'borderTop and the like were plain CSS, which draws no line without a style. Now Tasty adds the parts that you leave out. If you want the line, remove the none.',
  affix:
    "$ is read as CSS now: a space means inside, and a pseudo needs an element before it. The new text selects what the old one did. Check if you meant 'h1 .active', '&::before' of the root, or '@::before' of the sub-element.",
  oddValue:
    'Tasty 3 read these values in an unexpected way. If you meant something else, write that.',
  // By hand.
  openTransition:
    'This value of transition is set in another place. If it has a time after an easing, that is the duration now, and was the delay.',
  openBorder:
    "This value of border is set in another place. If it has a group for all sides and one for some, as in '2bw dashed, 1bw top', the second group takes what it leaves out from the first one now.",
  openBorderSide:
    'borderTop and the like take what they leave out from the defaults of Tasty now: 1bw, solid and #border. A token alone is the width. Check that this value has all three parts.',
  loneSide:
    "A side or a limit alone sets only itself now. Before, paddingTop without padding set the other sides to 0, and maxWidth without width set width to auto. If the element needs that, add the base: padding: 0 or width: 'auto'.",
  lostElement:
    "'& h1' in $ is an h1 inside of the root now. Before, it matched nothing.",
  selectorKey:
    "Write the styles of a pseudo-element as a sub-element, with a name that is free: Before: { $: '&::before', … }.",
  rawStateValue:
    'The value in @($name=…) is one of Tasty now: 2x is 16px. Before, it was a text. If you compare with the text, write @($name="2x").',
  recipeList:
    'In a list of recipes, a state map without a default extends the map of the recipe before it now. Before, it replaced that map. If you need that, give it a default, such as false.',
};

/** `paddingTop` and `maxWidth`, with the base and the value it had without them. */
const SIDE =
  /^(padding|margin|scrollMargin|scrollPadding)(Top|Right|Bottom|Left)$/;
const LIMIT = /^(?:min|max)(Width|Height|BlockSize|InlineSize)$/;
/** A value that is more than its text in Tasty: 2x, #name, $name */
const RAW_STATE_VALUE =
  /@\(\s*\$[\w-]+\s*=\s*([#$]|-?\d*\.?\d+(x|r|cr|bw|ow)\b)/;

/**
 * A visitor for `walk()`. It takes the same as the one in `state-keys.mjs`.
 * `out` also takes `styles`, the number of changes, and for the report on
 * lists of recipes `recipes` and `recipeLists`.
 */
export function createStyleVisitor({ text, names, inTasty }, out) {
  const { edits, notes } = out;
  /** Name → its values in this file. */
  const values = new Map();
  /** Values that are not literals, for `finish()`. */
  const open = [];

  const note = (kind, node) => notes.push({ kind, start: node.start, node });
  const sourceOf = ({ start, end }) => text.slice(start, end);

  function change(node, newText) {
    edits.push({ start: node.start, end: node.end, text: newText });
    out.styles++;
  }

  /** Changes a value, and lists it when `kind` says so. */
  function replace(kind, name, node, newText) {
    change(node, newText);
    if (!kind) return;
    const detail = `${name}: ${sourceOf(node)} → ${newText}`;
    notes.push({ kind, start: node.start, node, detail, isFixed: true });
  }

  function readStyle(prop, parents) {
    const name = keyOf(prop);
    if (!canChange(name)) return;
    // The name of a prop says that it is a style, and that of a key does not.
    const isInStyles =
      prop.type === 'JSXAttribute'
        ? names.isInStyles(prop.value, [...parents, prop])
        : names.isInStyles(prop, parents);
    if (!isInStyles) return;
    for (const node of valuesIn(prop.value)) readValue(name, node);
  }

  function readValue(name, node) {
    const value = literalOf(node);
    if (value === undefined) {
      const kind = openKind(name);
      if (kind) open.push({ kind, name, node });
      return;
    }
    const fix = fixValue(name, value);
    if (!fix) return;
    if (fix.value === undefined) note(fix.kind, node);
    else replace(fix.kind, name, node, quote(fix.value, node));
  }

  /** The value of a literal. Undefined for others, and for a text with escapes. */
  function literalOf(node) {
    if (/^(Numeric|Boolean)Literal$/.test(node.type)) return node.value;
    const value = node.expressions?.length > 0 ? null : textOf(node);
    return value !== null && sourceOf(node).slice(1, -1) === value
      ? value
      : undefined;
  }

  /** The source of a new value, in the quotes of the old one. */
  function quote(value, node) {
    if (typeof value !== 'string') return String(value);
    const mark = /^['"`]/.exec(sourceOf(node))?.[0] ?? "'";
    return mark + value + mark;
  }

  /** Reports a value that this file does not have, or that is read in another way. */
  function readOpen({ kind, name, node }) {
    const found =
      node.type === 'Identifier' ? (values.get(node.name) ?? [null]) : [node];
    const isKnown = found.every(
      (value) =>
        value && [...valuesIn(value)].every((item) => isSame(name, item)),
    );
    if (!isKnown && node.name !== 'undefined') note(kind, node);
  }

  /** Whether a value gives the same CSS, also one with parts such as `${size}`. */
  function isSame(name, node) {
    const string = textOf(node);
    if (string === null) {
      return /^(Null|Numeric|Boolean)Literal$/.test(node.type);
    }
    if (node.expressions?.length > 0) {
      const groups = string.split(',').map((group) => group.trim());
      const isOneLine = name !== 'transition' && groups.length === 1;
      if (groups.includes('x')) return false;
      if (!isOneLine && name !== 'transition') return false;
    }
    // After the name, a part of a transition can be a time.
    return !fixValue(name, string.replace(/(?<=[\w)]\s+)x(?=$|[\s,m])/g, '1'));
  }

  function readObject(object, parents) {
    const keys = object.properties.map(keyOf);
    const affix = object.properties[keys.indexOf('$')];
    const selectors = object.properties.filter((prop) =>
      keyOf(prop)?.startsWith('&'),
    );
    const sides = object.properties.filter((prop) => baseOf(prop));
    if (!affix && selectors.length + sides.length === 0) return;
    if (!names.isInStyles(object, parents)) return;

    if (affix) readAffix(affix);
    for (const prop of selectors) readSelectorKey(prop, keys);
    readSides(sides, object, parents);
  }

  function readAffix(prop) {
    const value = literalOf(unwrap(prop.value));
    if (typeof value !== 'string') return;
    if (hasLostElement(value)) note('lostElement', prop);
    const newValue = fixAffix(value);
    if (newValue !== value) {
      const node = unwrap(prop.value);
      replace('affix', '$', node, quote(newValue, node));
    }
  }

  /** `'&::before': { … }` → `Before: { $: '&::before', … }` */
  function readSelectorKey(prop, keys) {
    const items = splitSelectorsSafely(keyOf(prop));
    const [first] = items;
    const name = pseudoElementName(first.slice(pseudoElementIndex(first)));
    // Tasty warns about the others, and says what to write.
    if (!name || items.some((item) => item.lastIndexOf('&') !== 0)) return;

    const value = unwrap(prop.value);
    const isReady =
      value.type === 'ObjectExpression' &&
      !value.properties.some((inner) => keyOf(inner) === '$') &&
      !keys.includes(name) &&
      // In a `$`, `Icon` is a sub-element, and an id or an escape is an error.
      !/[A-Z#\\]/.test(keyOf(prop).replace(/\[[^\]]*\]/g, ''));
    if (!isReady) return note('selectorKey', prop);

    keys.push(name);
    const selector = sourceOf(prop.key);
    change(
      prop.computed ? { start: prop.start, end: endOfKey(prop) } : prop.key,
      name,
    );
    // The new line takes the space that is before the first style.
    const start = value.start + 1;
    const space = /\s*/y.exec(text.slice(start))[0] || ' ';
    edits.push({ start, end: start, text: `${space}$: ${selector},` });
  }

  const endOfKey = (prop) => text.indexOf(']', prop.key.end) + 1;

  /**
   * Adds the base that a side or a limit had by itself. The side stays, because
   * it has to stay also where other styles set the base again.
   */
  function readSides(sides, object, parents) {
    const { properties } = object;
    const isWhole =
      names.isWhole(object, parents) &&
      properties.every(
        (prop) => prop.type === 'ObjectProperty' && keyOf(prop) !== 'recipe',
      );
    for (const [base, props] of Map.groupBy(sides, baseOf)) {
      if (properties.some((prop) => keyOf(prop) === base)) continue;
      const [first] = props;
      if (isWhole && props.some(({ value }) => hasValue(value))) {
        const { start } = first;
        const line = text.slice(text.lastIndexOf('\n', start) + 1, start);
        const space = line.trim() === '' ? `\n${line}` : ' ';
        const value = SIDE.test(keyOf(first)) ? '0' : "'auto'";
        edits.push({ start, end: start, text: `${base}: ${value},${space}` });
        out.styles++;
      } else {
        for (const prop of props) {
          if (!isEmpty(unwrap(prop.value))) note('loneSide', prop);
        }
      }
    }
  }

  /** `recipes: { card: { … } }`, and the styles that each of them extends. */
  function readRecipes(value) {
    for (const recipe of unwrap(value)?.properties ?? []) {
      const styles = unwrap(recipe.value)?.properties ?? [];
      const extended = styles.filter(
        (prop) =>
          unwrap(prop.value)?.type === 'ObjectExpression' &&
          !unwrap(prop.value).properties.some((state) => keyOf(state) === ''),
      );
      out.recipes.set(keyOf(recipe), {
        styles: styles.map(keyOf),
        extended: extended.map(keyOf),
      });
    }
  }

  function readRecipeList(prop, parents) {
    for (const node of valuesIn(prop.value)) {
      const lists = (textOf(node) ?? '')
        .split('/')
        .map((list) => list.split(/\s+/).filter(Boolean))
        .filter((list) => list.length > 1);
      if (lists.length > 0 && names.isInStyles(prop, parents)) {
        out.recipeLists.push({
          kind: 'recipeList',
          start: node.start,
          node,
          lists,
        });
      }
    }
  }

  function visit(node, parents) {
    if (!inTasty) return;
    const { type } = node;
    if (type === 'ObjectProperty' || type === 'JSXAttribute') {
      readStyle(node, parents);
      if (keyOf(node) === 'recipes') readRecipes(node.value);
      if (keyOf(node) === 'recipe') readRecipeList(node, parents);
    } else if (type === 'ObjectExpression') {
      readObject(node, parents);
    } else if (type === 'VariableDeclarator' && node.id.type === 'Identifier') {
      const { name } = node.id;
      if (!values.has(name)) values.set(name, []);
      values.get(name).push(node.init);
      if (/recipes$/i.test(name)) readRecipes(node.init);
    } else if (type === 'StringLiteral' && RAW_STATE_VALUE.test(node.value)) {
      note('rawStateValue', node);
    }
  }

  return { visit, finish: () => open.forEach(readOpen) };
}

/** The note for a value of a style that is not a literal. */
function openKind(name) {
  if (name === 'transition') return 'openTransition';
  if (/^(border|blockBorder|inlineBorder)$/.test(name)) return 'openBorder';
  return /^border/.test(name) ? 'openBorderSide' : null;
}

/** The base of a side or a limit: `padding` of `paddingTop`. */
function baseOf(prop) {
  const key = keyOf(prop) ?? '';
  const limited = LIMIT.exec(key)?.[1];
  return limited
    ? limited[0].toLowerCase() + limited.slice(1)
    : SIDE.exec(key)?.[1];
}

/** Whether a style has a value in every state, as far as the code says it. */
function hasValue(node) {
  node = unwrap(node);
  if (node.type === 'ConditionalExpression') {
    return hasValue(node.consequent) && hasValue(node.alternate);
  }
  if (node.type === 'ObjectExpression') {
    return (
      node.properties.some((state) => /^_?$/.test(keyOf(state))) &&
      node.properties.every(({ value }) => value && hasValue(value))
    );
  }
  return (
    /^(String|Template|Numeric|Boolean)Literal$/.test(node.type) &&
    !isEmpty(node)
  );
}

function isEmpty({ type, value, name }) {
  return type === 'NullLiteral' || value === false || name === 'undefined';
}
