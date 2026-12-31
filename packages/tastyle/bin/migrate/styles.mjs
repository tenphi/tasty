/**
 * Keeps the CSS of styles that Tasty 4 reads in another way: single values,
 * selectors, and a side or a limit without its base. Where only a person can
 * say what is right, it reports the place. It leaves out what Tasty 4 warns
 * about, because the linter and the console name those places.
 */
import {
  dropVendorPrefix,
  getWeakerNames,
  pseudoElementIndex,
  pseudoElementName,
  splitSelectorsSafely,
} from '@tastyle/core/internal/state-keys';
import { isOverRecipe } from './names.mjs';
import { SHORTHANDS } from './state-keys.mjs';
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
    "A side or a limit sets only itself now, in each state in which its base has no value. Before, paddingTop without padding set the other sides to 0, and maxWidth without width set width to auto. If the element needs that, give the base that value: padding: 0 or width: 'auto'.",
  otherWinner:
    'These two set the same thing, and the first one wins now, in any order. Before, the second one won here. If you need that, delete the first one.',
  nestedRecipe:
    'A recipe works in a sub-element of a sub-element now. Before, it did nothing there. If you do not want its styles, delete it.',
  overVariant:
    'In a sub-element, a state map without a default applies over the value of a variant now, as on the element itself. Before, the variant applied over the map. If you need that, move the states to the variants.',
  lostElement:
    "'& h1' in $ is an h1 inside of the root now. Before, it matched nothing.",
  selectorKey:
    "Write the styles of a pseudo-element as a sub-element, with a name that is free: Before: { $: '&::before', … }.",
  selectorUse:
    "The styles of a pseudo-element have a name now. If these are styles of Tasty, use the name: base.Before for base['&::before']. If the object still has the old key, rename it there too.",
  rawStateValue:
    'The value in @($name=…) is one of Tasty now: 2x is 16px. Before, it was a text. If you compare with the text, write @($name="2x").',
  recipeList:
    'In a list of recipes, a state map without a default extends the map of the recipe before it now. Before, it replaced that map. If you need that, give it a default, such as false.',
};

/** `paddingTop` and `maxWidth`, with the base and the value it had without them. */
const SIDE =
  /^(padding|margin|scrollMargin|scrollPadding)(Top|Right|Bottom|Left)$/;
const LIMIT = /^(?:min|max)(Width|Height|BlockSize|InlineSize)$/;
/** A logical style of Tasty that lost to the physical ones on an element. */
const LOGICAL =
  /^((block|inline)(Padding|Margin|Inset|ScrollMargin|ScrollPadding)|blockBorder)$/;
/**
 * The shorthands that shared a class with their longhands, or came after them.
 * Tasty 3 sorted the styles of an element by name, so the last name won there.
 */
const SORTED =
  /^(border(Block|Inline)?(Color|Style|Width|Radius)|columns|containIntrinsicSize|corner\w+|flexFlow|grid(Gap|Template)?|lineClamp|mask\w*|placeSelf|rule\w*|scroll(Margin|Padding)\w+|userSelect)$/;
/**
 * Two styles that look like a pair, `borderRadius border`, and set different
 * things. Or Tasty 3 put them together in any order too, as it did for
 * `paddingTop padding`.
 */
const NO_PAIR =
  /^(\w+(Top|Right|Bottom|Left)|border(\w*Radius|Collapse|Spacing)|outlineOffset|overflow(Wrap|Clip\w+)|(maskBorder|fontSynthesis)\w+|fill\w+|colorScheme|contentVisibility|(transform|perspective)\w+) (?!\w*radius$)|^flex(Direction|Flow|Wrap) flex$| (all|top|right|bottom|left|font|flow|place|align|justify)$/i;
/** The CSS of a side with one of these was not valid. */
const CSS_KEYWORD = /^(inherit|initial|unset|revert|revert-layer)$/;
/** `Icon: { … }`, but not `Before: { $: '&::before' }`, and `data-element="Icon"` */
const ELEMENT =
  /\b([A-Z]\w*)['"]?\s*:\s*\{(?!\s*\$\s*:\s*['"`]&)|data-element=[{'"`]+(\w+)/g;
/** A value in a style query that is more than its text in Tasty: 2x, #name, $name */
const RAW_STATE_VALUE =
  /@\([^&|]*?\$[\w-]+\s*=\s*([#$]|-?\d*\.?\d+(x|r|cr|bw|ow)\b)/;

/**
 * The names of the sub-elements in some files, without those of a
 * pseudo-element.
 *
 * @param {Iterable<string>} texts
 */
export function readElements(texts) {
  const elements = new Set();
  for (const text of texts) {
    for (const [, key, name] of text.matchAll(ELEMENT)) {
      elements.add(key ?? name);
    }
  }
  return elements;
}

/**
 * A visitor for `walk()`. It takes the same as the one in `state-keys.mjs`, and
 * `elements`, what `readElements()` gives. `out` also takes `styles`, the number
 * of changes, and for the report on lists of recipes `recipes` and `recipeLists`.
 */
export function createStyleVisitor(file, elements, out) {
  const { text, names, inTasty } = file;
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
    if (!names.isStyle(prop, parents)) return;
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
    const { properties } = object;
    const keys = properties.map(keyOf);
    const affix = properties[keys.indexOf('$')];
    const recipe = properties[keys.indexOf('recipe')];
    const selectors = properties.filter((prop) => keyOf(prop)?.startsWith('&'));
    const sides = properties.filter((prop) => baseOf(prop));
    const pairs = pairsIn(properties);
    const missing = properties.flatMap(({ value }) =>
      [...valuesAt(value)].filter(isUndefined),
    );
    const variants = objectAt(object, 'variants');
    if (variants) readVariants(objectAt(object, 'styles'), variants);
    const found = [affix, recipe, ...selectors, ...sides, ...pairs, ...missing];
    if (!found.some(Boolean) || !names.isInStyles(object, parents)) return;

    if (affix) readAffix(affix);
    for (const prop of selectors) readSelectorKey(prop, keys);
    const place = names.placeOf(object, parents);
    readSides(sides, properties, place);
    readPairs(pairs, place);
    if (place.depth < 2) {
      if (!place.isOver && isOverRecipe(object)) readNulls(properties, place);
      return;
    }
    if (recipe) note('nestedRecipe', recipe);
    // These styles replaced those they go over, and now they extend them.
    if (place.isOver) for (const node of missing) change(node, 'null');
  }

  /**
   * In the first styles of an element, a `null` kept out the value of the recipe
   * next to it. That is `false` now.
   */
  function readNulls(properties, { isOver }) {
    for (const prop of properties) {
      const key = keyOf(prop);
      if (key === 'recipe' || /^[A-Z&.@]/.test(key)) continue;
      for (const node of [...valuesAt(prop.value)].filter(isNull)) {
        // `backgroundColor: false` also turns off a fill.
        if (Object.hasOwn(SHORTHANDS, key)) note('emptyState', prop);
        else if (isOver === false) change(node, 'false');
        else note('nullState', prop);
      }
    }
  }

  /** Reports the maps in the sub-elements of `styles` that a variant sets too. */
  function readVariants(styles, variants) {
    const compare = (base, over, isInside) => {
      for (const prop of base?.properties ?? []) {
        const key = keyOf(prop);
        const map = objectAt(base, key);
        const other = over?.properties.find((prop) => keyOf(prop) === key);
        if (!map || !other) continue;
        if (/^[A-Z&]/.test(key)) compare(map, objectAt(over, key), true);
        else if (isInside && !map.properties.some((s) => keyOf(s) === '')) {
          note('overVariant', prop);
        }
      }
    };
    for (const variant of variants.properties) {
      compare(styles, objectAt(variants, keyOf(variant)), false);
    }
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

  /**
   * `'&::before': { … }` → `Before: { $: '&::before', … }`. The name has the
   * whole selector in it: styles that go over these can have another selector
   * for the same pseudo-element, and both have to stay.
   */
  function readSelectorKey(prop, keys) {
    const key = keyOf(prop);
    // Tasty warns about the others, and says what to write.
    if (!isPseudoElement(key)) return;

    const name = elementNameOf(key);
    const value = unwrap(prop.value);
    const isReady =
      value.type === 'ObjectExpression' &&
      !value.properties.some((inner) => keyOf(inner) === '$') &&
      !keys.includes(name) &&
      // In a `$`, `Icon` is a sub-element, and an id or an escape is an error.
      !/[A-Z#\\]/.test(key.replace(/\[[^\]]*\]/g, ''));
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

  /**
   * The name of a pseudo-element. Another element can have it, also in a file
   * with a part of these styles. So all files take the same other name then.
   */
  function elementNameOf(key) {
    const name = pseudoElementName(key);
    return elements.has(name) ? `Pseudo${name}` : name;
  }

  /** Reports code that reads the old key: `base['&::before']`. */
  function readSelectorUse(key, node) {
    if (!key?.startsWith('&') || !isPseudoElement(key)) return;
    const detail = `'${key}' → ${elementNameOf(key)}`;
    notes.push({ kind: 'selectorUse', start: node.start, node, detail });
  }

  const endOfKey = (prop) => text.indexOf(']', prop.key.end) + 1;

  /**
   * Adds the base that a side or a limit had by itself, also in the states in
   * which the base has no value. The side stays, because it has to stay also
   * where other styles set the base again.
   */
  function readSides(sides, properties, { isOver, isSpread }) {
    const isWhole =
      isOver === false &&
      !isSpread &&
      properties.every(
        (prop) => prop.type === 'ObjectProperty' && keyOf(prop) !== 'recipe',
      );
    for (const base of new Set(sides.map(baseOf))) {
      const all = sides.filter((prop) => baseOf(prop) === base);
      // Browsers ignored a side such as `inherit`, with all others.
      const props = all.filter((prop) =>
        [...valuesIn(prop.value)].some(
          (node) => !isEmpty(node) && !isKeyword(keyOf(prop), node),
        ),
      );
      if (props.length === 0) continue;
      const [first] = props;
      const value = SIDE.test(keyOf(first)) ? '0' : "'auto'";
      const baseProp = properties.findLast((prop) => keyOf(prop) === base);
      const isSet =
        baseProp &&
        !isEmpty(unwrap(baseProp.value)) &&
        (hasValue(baseProp.value, true) ||
          props.every((prop) => isCovered(prop.value, baseProp.value)));
      if (isSet) continue;

      const canAdd =
        isWhole &&
        all.every((prop) =>
          [...valuesIn(prop.value)].every(
            (node) => !isKeyword(keyOf(prop), node),
          ),
        ) &&
        props.some((prop) => hasValue(prop.value));
      if (!canAdd) {
        for (const prop of props) note('loneSide', prop);
      } else if (baseProp) {
        fillStates(baseProp.value, value);
        out.styles++;
      } else {
        const { start } = first;
        const before = text.slice(text.slice(0, start).trimEnd().length, start);
        const space = /\r?\n[^\n]*$/.exec(before)?.[0] ?? ' ';
        edits.push({ start, end: start, text: `${base}: ${value},${space}` });
        out.styles++;
      }
    }
  }

  /** Writes a value where a style has none: in a state, or as its default. */
  function fillStates(node, value) {
    for (const item of valuesIn(node)) {
      if (!isEmpty(item)) continue;
      edits.push({ start: item.start, end: item.end, text: value });
    }
    const map = unwrap(node);
    if (map.type !== 'ObjectExpression') return;
    if (map.properties.some((state) => keyOf(state) === '')) return;
    const start = map.start + 1;
    const space = /\s*/y.exec(text.slice(start))[0] || ' ';
    edits.push({ start, end: start, text: `${space}_: ${value},` });
  }

  /**
   * Reports two styles for the same thing, when the other one wins now. In a
   * sub-element and in global styles, it was the last one in the code.
   */
  function readPairs(pairs, { depth, isGlobal }) {
    for (const [winner, loser] of pairs) {
      const [name, other] = [keyOf(winner), keyOf(loser)];
      const isChanged =
        depth > 0 || isGlobal
          ? winner.start < loser.start
          : LOGICAL.test(name) || (SORTED.test(other) && name < other);
      if (isChanged) {
        const detail = `${name} over ${other}`;
        const { start } = winner;
        notes.push({ kind: 'otherWinner', start, node: winner, detail });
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
    } else if (/MemberExpression$/.test(type) && node.computed) {
      readSelectorUse(keyOf({ key: node.property, computed: true }), node);
    } else if (type === 'ObjectPattern') {
      for (const prop of node.properties) readSelectorUse(keyOf(prop), prop);
    } else if (type === 'StringLiteral' && RAW_STATE_VALUE.test(node.value)) {
      note('rawStateValue', node);
    }
  }

  return { visit, finish: () => open.forEach(readOpen) };
}

/** Whether a key is a pseudo-element of the element itself: `&:hover::before`. */
function isPseudoElement(key) {
  const items = splitSelectorsSafely(key);
  const [first] = items;
  return (
    pseudoElementIndex(first) < first.length &&
    items.every((item) => item.lastIndexOf('&') === 0)
  );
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

/** Pairs of styles that set the same thing: the first one wins in Tasty 4. */
function pairsIn(properties) {
  const styles = new Map();
  for (const prop of properties) {
    if (prop.type !== 'ObjectProperty' || isEmpty(unwrap(prop.value))) continue;
    if (keyOf(prop)) styles.set(keyOf(prop), prop);
  }
  /** `mask` → the names `mask` and `-webkit-mask`, if they are there. */
  const written = new Map();
  for (const name of styles.keys()) {
    const plainName = dropVendorPrefix(name);
    written.set(plainName, [...(written.get(plainName) ?? []), name]);
  }
  return [...styles].flatMap(([name, winner]) =>
    [...new Set(getWeakerNames(name))]
      .flatMap((weaker) => written.get(weaker) ?? [])
      .filter((other) => !NO_PAIR.test(`${name} ${other}`))
      .map((other) => [winner, styles.get(other)]),
  );
}

/** The object that is the value of a key. */
function objectAt(object, key) {
  const prop = object?.properties.find((prop) => keyOf(prop) === key);
  const value = unwrap(prop?.value);
  return value?.type === 'ObjectExpression' ? value : undefined;
}

/** The values of a style itself, and not those of its states. */
function* valuesAt(node) {
  if (unwrap(node)?.type !== 'ObjectExpression') yield* valuesIn(node);
}

/**
 * Whether a style has a value in every state, as far as the code says it. An
 * expression that the code doesn't show gives `isOpen`.
 */
function hasValue(node, isOpen = false) {
  node = unwrap(node);
  if (node.type === 'ConditionalExpression') {
    return (
      hasValue(node.consequent, isOpen) && hasValue(node.alternate, isOpen)
    );
  }
  if (node.type === 'ObjectExpression') {
    const { properties } = node;
    if (properties.some(({ value }) => !value)) return isOpen;
    const valueOf = (key) =>
      properties.find((state) => keyOf(state) === key)?.value;
    // A floor shows where no state has a value.
    const floor = valueOf('_');
    if (floor && hasValue(floor, isOpen)) return true;
    return (
      valueOf('') !== undefined &&
      properties.every(({ value }) => hasValue(value, isOpen))
    );
  }
  return /^(String|Template|Numeric|Boolean)Literal$/.test(node.type)
    ? !isEmpty(node)
    : isOpen && !isEmpty(node);
}

/** Whether a base has a value in every state in which its side has one. */
function isCovered(side, base) {
  const [states, others] = [unwrap(side), unwrap(base)].map((map) =>
    map.type === 'ObjectExpression' ? map.properties : [],
  );
  const known = others.map(keyOf);
  return (
    states.length > 0 &&
    states.every((state) => known.includes(keyOf(state))) &&
    others.every(({ value }) => value && hasValue(value, true))
  );
}

/** Whether a side has a word such as `inherit`, which a limit can have too. */
function isKeyword(name, node) {
  return SIDE.test(name) && CSS_KEYWORD.test(textOf(node)?.trim());
}

function isUndefined(node) {
  return node?.name === 'undefined';
}

function isNull(node) {
  return node.type === 'NullLiteral';
}

function isEmpty(node) {
  const { value } = node;
  return isNull(node) || value === false || isUndefined(node);
}
