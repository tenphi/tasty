/**
 * Renames the reserved state keys: `_`, the floor, to `__`, and `''`, the
 * default, to `_`. Reports the places where code uses them in another way than
 * as a key of a state map.
 *
 * The two keys need different care. A `''` is rare in other maps, and v4 still
 * reads one that is missed as the default. A `_` is common in other libraries,
 * and v4 reads it as something else without a word. So a `''` is renamed on a
 * single sign, and listed then, while a `_` without a `''` next to it is renamed
 * only inside of styles, and always listed.
 */
import { isStyleName, isStylesName } from './names.mjs';
import {
  isCast,
  keyOf,
  lastName,
  textOf,
  unwrap,
  valuesIn,
} from './syntax.mjs';

export const STATE_KEY_NOTES = {
  defaultKey: "This may be a state map. If it is, rename its '' to _.",
  floorKey: 'This may be a state map. If it is, rename its _ to __.',
  defaultUse:
    "The key of the default state is _ now. If '' means that state here, write '_'.",
  defaultTest:
    "The key of the default state is _ now, which is not empty. If this tests the key of a state, compare it with '_'.",
  ignoredDefault:
    "Tasty 3 took the value of _ here, because there was no other state, and never that of ''. If you meant the other one, take that.",
  emptyDefault:
    'undefined says that there is no such key now. So this map adds its states to those of the component it goes to, and before it replaced them. If you need that, write null.',
  emptyState:
    'null and undefined say that there is no such state now, so the default applies. Before, the style had no value in that state. If you need that, write false.',
  floorUse:
    "The key of the floor, which applies under every state, is __ now. If '_' means it here, write '__'.",
};

/**
 * What a state looks like and a name does not: @dark, :hover, !a, [open], (a),
 * a & b, size=s. A comma is one only before such a state: `a, @dark`.
 */
const STATE_SYNTAX =
  /^!*(@(\(|[a-z][\w-]*($|[\s(:]))|::?-?[a-z]|[[(])|^!|[\w)\]]\s*([&|^]\s*[\w(@:.![]|,\s*[@:.![])|^[a-z][\w-]*[~^$*|]?=/i;
/** A string that is a state wherever it stands. */
const STATE_STRING = /^!?(@(\(|[a-z][\w-]*($|[\s(:]))|:[a-z])/i;
/** What a state can look like, and other names too: hovered, .big.wide */
const STATE_NAME = /^\.?[a-z][\w-]*(\s*[,.]\s*[a-z][\w-]*)*$/i;
/** What a value of Tasty has: #name (not a hex color), $name, 2x, 1bw, @inherit */
const TASTY_VALUE =
  /(^|[\s(,+])(#(?![\da-f]{3,8}\b)[a-z][\w-]*|\$[a-z][\w-]*|-?\d*\.?\d+(x|r|bw|ow|cr)\b|@inherit\b)/i;
const NOT_A_VALUE = /Function|^JSX|^Class|^RegExp|^Array|^New/;
/**
 * What code that walks over a state map calls its keys. Other names are not
 * enough: a comparison with '' is about a text in almost every other case.
 */
const KEY_VARIABLE = /(^|\.)(key|state|stateKey)$/;
/** Styles that apply over one that sets the same property. */
const SHORTHANDS = {
  backgroundColor: 'fill',
  fontFamily: 'preset',
  fontSize: 'preset',
  fontStyle: 'preset',
  fontWeight: 'preset',
  letterSpacing: 'preset',
  lineHeight: 'preset',
  textTransform: 'preset',
};
/** Methods of strings, whose '_' is a separator. */
const STRING_METHOD =
  /^(split|join|concat|replace|replaceAll|startsWith|endsWith|indexOf|lastIndexOf|padStart|padEnd)$/;

/**
 * A visitor for `walk()`.
 *
 * @param {object} file `{ text, path, names, inTasty }`: `inTasty` says whether
 *   the package of the file uses Tasty at all.
 * @param {object} out Takes `edits`, `notes` and `keys`. A note and a key have
 *   the `node` that shows a person what it is about, and one in a map has the
 *   `object` too: the report leaves out what is before the key. The `library`
 *   of a key is the UI library that the map is for. It also takes `keyNames`,
 *   the names of computed keys, and `constants`, notes on names for a ''. The
 *   two can be in different files.
 */
export function createStateKeyVisitor(file, out) {
  const { text, names, inTasty } = file;
  const { edits, notes, keys } = out;
  /** The states next to the keys that were renamed. */
  const known = new Set();
  /**
   * Strings that stand for the same thing, such as a parameter or the items of
   * a list, by what that is.
   */
  const uses = new Map();

  function note(kind, node, { start } = node, object) {
    notes.push({ kind, start, node, object });
  }

  function readObject(object, parents) {
    const reserved = object.properties.filter(
      (prop) => prop.type === 'ObjectProperty' && isReserved(keyOf(prop)),
    );
    if (reserved.length === 0) return;
    const found = reserved.map(keyOf);
    const signs = signsOf(object, found, parents, names);
    if (!signs) return;

    const { node, isLikely, isSure } = signs;
    const isLone = !found.includes('');
    const isRenamed = inTasty && isMap(signs, found);
    if (isRenamed && (signs.isInStyles || signs.isNamed)) {
      if (dropDefault(object, node)) return;
      readEmptyStates(object, parents, node);
    }
    for (const prop of reserved) {
      const key = keyOf(prop);
      const { start } = prop;
      if (isRenamed || (key === '__' && isLikely)) {
        const library = names.libraryOf(object, parents);
        const isUnsure = !isSure;
        keys.push({ key, start, node, object, isLone, isUnsure, library });
        if (key !== '__') edits.push(rename(prop, key));
      } else if (inTasty || signs.isOwn) {
        // Without Tasty around, only a map that looks like its own is asked about.
        if (key === '') note('defaultKey', node, prop, object);
        if (key === '_') note('floorKey', node, prop, object);
      }
    }
    if (!isRenamed) return;
    for (const prop of object.properties) {
      known.add(keyOf(prop));
      if (prop.computed && lastName(prop.key)) {
        out.keyNames.add(lastName(prop.key));
      }
    }
  }

  /**
   * `{ _: X, '': Y }` was X, and is Y with the new keys. So the '' goes, and the
   * `_` is the default.
   */
  function dropDefault(object, node) {
    const props = object.properties.filter(({ value }) => !isUndefined(value));
    const index = object.properties.findIndex((prop) => keyOf(prop) === '');
    if (props.map(keyOf).sort().join() !== ',_') return false;

    const { start, end } = object.properties[index];
    const next = object.properties[index + 1];
    const before = object.properties[index - 1];
    edits.push(
      next
        ? { start, end: next.start, text: '' }
        : { start: before.end, end, text: '' },
    );
    notes.push({ kind: 'ignoredDefault', start, node, isFixed: true });
    out.styles++;
    return true;
  }

  /**
   * In a map with a default, a state with `null` or `undefined` had no value.
   * That is `false` now.
   */
  function readEmptyStates(object, parents, node) {
    const base = object.properties.find((prop) => keyOf(prop) === '');
    if (!base) return;
    if (isUndefined(base.value)) {
      const [styles, style] = [parents.at(-2), parents.at(-1)];
      const isExtension =
        style.type !== 'ObjectProperty' ||
        !names.isWhole(styles, parents.slice(0, -2));
      if (isExtension) note('emptyDefault', node, base, object);
    }
    if (isEmpty(base.value) || textOf(base.value) === '') return;

    const siblings = parents.at(-2)?.properties?.map(keyOf) ?? [];
    for (const prop of object.properties) {
      const isState =
        prop.type === 'ObjectProperty' && !isReserved(keyOf(prop));
      if (!isState) continue;
      const value = unwrap(prop.value);
      if (/^(NullLiteral|Identifier)$/.test(value.type) && isEmpty(value)) {
        // `backgroundColor: false` also turns off a fill, and null does not.
        const isOver = siblings.includes(SHORTHANDS[keyOf(parents.at(-1))]);
        if (isOver) {
          note('emptyState', node, prop, object);
          continue;
        }
        edits.push({ start: value.start, end: value.end, text: 'false' });
        out.styles++;
      } else if (
        value.type === 'ConditionalExpression' &&
        [...valuesIn(value)].some(isEmpty)
      ) {
        note('emptyState', node, prop, object);
      }
    }
  }

  /** The edit of one key. `''` loses its quotes, and `_` keeps those it has. */
  function rename(prop, key) {
    const { start, end } = prop.key;
    const name = key === '' ? '_' : '__';
    if (prop.shorthand) return { start, end, text: `${name}: ${key}` };
    const isQuoted =
      prop.computed || (key === '_' && prop.key.type !== 'Identifier');
    const quote = isQuoted ? text[start] : '';
    return { start, end, text: quote + name + quote };
  }

  /**
   * Keeps the names of computed keys, such as `[BASE]` and `[STATE.base]`, and
   * those that stand for a '': `BASE = ''`, `{ base: '' }`, `enum { Base = '' }`.
   */
  function readName(node, parents) {
    if (
      node.type === 'ObjectProperty' &&
      node.computed &&
      lastName(node.key) &&
      node.value.type !== 'ObjectExpression' &&
      names.isInStyles(node, parents)
    ) {
      out.keyNames.add(lastName(node.key));
    }
    if (/^(ObjectProperty|VariableDeclarator|TSEnumMember)$/.test(node.type)) {
      const value = node.value ?? node.init ?? node.initializer;
      if (textOf(value) === '') {
        const name = node.id?.name ?? keyOf(node);
        const { start } = node;
        out.constants.push({ kind: 'defaultUse', name, start, node });
      }
    }
  }

  /**
   * Reports a test whether a key is empty: `key || 'default'`, or one whose
   * result has the key in a text or as a name, `key && map[key]`. Most others,
   * such as `if (key)`, are about something else than a state.
   */
  function readTest(node, test, result) {
    const key = sourceOf(test);
    if (!KEY_VARIABLE.test(key) || !/^[\w.]+$/.test(key)) return;
    const value = unwrap(result);
    const parts = value.computed ? [value.property] : (value.expressions ?? []);
    if (
      node.operator === '||'
        ? textOf(value)
        : parts.some((part) => sourceOf(part) === key)
    ) {
      note('defaultTest', node);
    }
  }

  /** Keeps strings that `finish()` looks at, when all states are known. */
  function readUses(of, node, values) {
    if (!uses.has(of)) uses.set(of, []);
    for (const value of values) {
      const string = textOf(value);
      if (string !== null) uses.get(of).push({ string, value, node });
    }
  }

  function visit(node, parents) {
    if (node.type === 'ObjectExpression') readObject(node, parents);
    if (!inTasty) return;

    const parent = parents.at(-1);
    readName(node, parents);
    if (
      node.type === 'ObjectPattern' ||
      node.type === 'TSInterfaceBody' ||
      node.type === 'TSTypeLiteral'
    ) {
      for (const prop of node.properties ?? node.body ?? node.members) {
        const key = keyOf(prop);
        if (key === '') note('defaultUse', node, prop, node);
        // `({ _ })` and `_: unused` are common ways to name nothing.
        else if (key === '_' && node.type !== 'ObjectPattern') {
          note('floorUse', node, prop, node);
        }
      }
    } else if (/MemberExpression$/.test(node.type)) {
      const key = node.computed ? textOf(node.property) : node.property.name;
      if (key === '') note('defaultUse', node);
      // i18n._('…') is a call of something else.
      if (key === '_' && !node.computed && parent.callee !== node) {
        note('floorUse', node);
      }
    } else if (node.type === 'BinaryExpression') {
      const { left, operator, right } = node;
      if (operator === 'in' && textOf(left) === '') note('defaultUse', node);
      if (/^[!=]==?$/.test(operator)) {
        readUses(sourceOf(left), node, [right]);
        readUses(sourceOf(right), node, [left]);
      }
    } else if (node.type === 'LogicalExpression') {
      // state ?? ''
      readUses(sourceOf(node.left), node, [node.right]);
      if (node.operator !== '??') readTest(node, node.left, node.right);
    } else if (node.type === 'ConditionalExpression') {
      readTest(node, node.test, node.consequent);
    } else if (node.type === 'SwitchCase' && node.test) {
      readUses(sourceOf(parent.discriminant), node, [node.test]);
    } else if (/CallExpression$/.test(node.type)) {
      const callee = sourceOf(node.callee);
      const name = lastName(node.callee);
      node.arguments.forEach((argument, index) => {
        // The '' in get(object, path, '') is no key.
        const isLookup =
          /^hasOwn/.test(name) || (index === 0 && /^(get|has)$/.test(name));
        if (isLookup && textOf(argument) === '') {
          note('defaultUse', node);
        } else readUses(`${callee}(${index}`, node, [argument]);
      });
    } else if (node.type === 'ArrayExpression' || node.type === 'TSUnionType') {
      // ['', '@dark'], or the pairs of Object.fromEntries()
      readUses(
        node,
        node,
        (node.elements ?? node.types).map((item) =>
          item?.type === 'ArrayExpression' ? item.elements[0] : item,
        ),
      );
    } else if (
      node.type === 'StringLiteral' &&
      node.value === '_' &&
      !isKey(node, parent) &&
      !isSeparator(node, parent)
    ) {
      note('floorUse', parent, node);
    }
  }

  /** Reports a '' where a state stands, by its name or elsewhere in the file. */
  function finish() {
    const isState = ({ string }) =>
      STATE_STRING.test(string) || (string !== '' && known.has(string));
    for (const [of, items] of uses) {
      if (!KEY_VARIABLE.test(of) && !items.some(isState)) continue;
      for (const { string, value, node } of items) {
        if (string === '') note('defaultUse', node, value);
      }
    }
  }

  function sourceOf({ start, end }) {
    return text.slice(start, end);
  }

  return { visit, finish };
}

function isUndefined(node) {
  return unwrap(node)?.name === 'undefined';
}

/** Whether a value is `null`, `undefined` or `false`. */
function isEmpty(node) {
  const { type, value } = unwrap(node);
  return type === 'NullLiteral' || value === false || isUndefined(node);
}

function isReserved(key) {
  return key === '' || key === '_' || key === '__';
}

/**
 * Whether the keys of an object are states: `isState` when they are, and
 * `isLikely` when they can be. A key with an & is no sign of it. It can be the
 * text of a translation, which has a '' too: `{ '': '', 'Terms & privacy': '' }`.
 */
export function readStateMap(object, parents, { names, inTasty }) {
  const keys = object.properties
    .filter(({ type }) => type === 'ObjectProperty')
    .map(keyOf);
  const reserved = keys.filter(isReserved);
  const signs = signsOf(object, reserved, parents, names);
  if (!inTasty || !signs) return {};
  const hasSign =
    signs.isNamed ||
    signs.hasValue ||
    keys.some((key) => STATE_STRING.test(key ?? ''));
  return {
    isState: hasSign && isMap(signs, reserved),
    isLikely: signs.isNamed || isMap(signs, reserved),
  };
}

function isMap({ isInStyles, isLikely }, reserved) {
  return isInStyles || (isLikely && reserved.includes(''));
}

/**
 * What says that an object with a reserved key is a state map. Null when it is
 * none.
 *
 * - `node`: the property, prop or variable that has the object.
 * - `isInStyles`: it is a value inside of what is known to be styles.
 * - `isNamed`: its name is that of a style, such as `padding`.
 * - `hasValue`: it has a value as Tasty writes them.
 * - `isOwn`: it has a state or a value as Tasty writes them, or both keys.
 * - `isLikely`: there is a sign of any kind, such as the name `padding`.
 * - `isSure`: there is more than one. A single one can be a coincidence:
 *   `{ '': '#top' }` has the target of a link, `color: { '': 'Any' }` a label,
 *   `rowStyles = { '': 'row' }` is a table that code looks up by '', and
 *   `{ '': 'No status', _: 'Unknown' }` one of labels.
 *
 * The value of a state is never an object. A map of objects is a table, such as
 * one of styles by status, and is only asked about.
 */
function signsOf(object, reserved, parents, names) {
  const others = [];
  for (const prop of object.properties) {
    if (prop.type === 'SpreadElement') continue;
    if (prop.type !== 'ObjectProperty' || NOT_A_VALUE.test(prop.value.type)) {
      return null;
    }
    const key = keyOf(prop);
    if (key !== null && !isReserved(key)) others.push(key);
  }
  // match(kind, { file: '#blue', _: '#gray' }) reads the map itself.
  const parent = parents.findLast((node) => !isCast(node));
  const isArgument = /CallExpression$/.test(parent.type);
  const inStyles = !isArgument && names.isInStyles(object, parents);
  const areStates = others.every(
    (key) => STATE_SYNTAX.test(key) || STATE_NAME.test(key),
  );
  if (!inStyles && !areStates) return null;

  const isTable = object.properties.every(
    ({ type, value }) =>
      type === 'SpreadElement' || unwrap(value).type === 'ObjectExpression',
  );
  const holder = holderOf(object, parents);
  const isNamed = holder !== null && isStyleName(keyOf(holder));
  // It is the value of one style, unlike `rowStyles = {…}` or `{…}[status]`.
  const isStyle =
    holder !== null &&
    holder.type !== 'VariableDeclarator' &&
    !isStylesName(keyOf(holder));
  const hasBoth = reserved.includes('') && reserved.includes('_');
  const hasValue = object.properties.some((prop) =>
    TASTY_VALUE.test(textOf(prop.value)),
  );
  const isWritten = hasValue || others.some((key) => STATE_SYNTAX.test(key));
  const isOwn = hasBoth || isWritten;
  return {
    node: holder ?? object,
    isInStyles: inStyles && !isTable,
    isNamed: isNamed && !isTable,
    hasValue,
    isOwn,
    isLikely: !isTable && (inStyles || isOwn || isNamed),
    isSure:
      (inStyles && isStyle) || (isOwn && isNamed) || (hasBoth && isWritten),
  };
}

/**
 * The property, prop or variable whose value an object is, also through
 * `a ? {…} : b`, `a && {…}` and `as`. Null when it is another place.
 */
function holderOf(object, parents) {
  let child = object;
  for (let i = parents.length - 1; i >= 0; i--) {
    const node = parents[i];
    const passes =
      isCast(node) ||
      (node.type === 'ConditionalExpression' && node.test !== child) ||
      node.type === 'LogicalExpression' ||
      node.type === 'JSXExpressionContainer';
    if (!passes) {
      return /^(ObjectProperty|JSXAttribute|VariableDeclarator)$/.test(
        node.type,
      )
        ? node
        : null;
    }
    child = node;
  }
  return null;
}

function isKey(node, parent) {
  return parent.key === node;
}

function isSeparator(node, parent) {
  return (
    parent.type === 'JSXAttribute' ||
    (parent.type === 'BinaryExpression' && parent.operator === '+') ||
    (/CallExpression$/.test(parent.type) &&
      STRING_METHOD.test(lastName(parent.callee)))
  );
}
