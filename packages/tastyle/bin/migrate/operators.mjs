/**
 * Adds parentheses to the states that Tasty 4 would read in another order. `&`
 * is read before `^` and `|` now, as in JavaScript. In Tasty 3 it came last:
 * `a | b & c` was `(a | b) & c`, so that is what it becomes.
 *
 * It changes a string only where nothing but a state can stand. Elsewhere, a
 * text can look like one: `Docs | Plans & pricing`. And when code joins a state
 * from parts, a part can bring operators of its own. Both are reported.
 */
import {
  readParentArgument,
  readStateExpression,
  stateArgument,
  stateType,
  tokenizeStateKey,
} from '@tastyle/core/internal/state-keys';
import { readStateMap } from './state-keys.mjs';
import { isCast, keyOf, lastName, textOf, unwrap } from './syntax.mjs';

export const OPERATOR_NOTES = {
  mixedState:
    "& is read before |, a comma and ^ now. If this is a state, parentheses keep its meaning: '(a | b) & c' for 'a | b & c'.",
  joinedState:
    '& is read before |, a comma and ^ now. If this is a state, and a part of it can have one of them, put that part in parentheses: `(${state}) & open`.',
  splitState:
    "A state that has an & and is joined with |, a comma or ^ means something else now: with 'a & b' in x, `${x} | c` was 'a & (b | c)' and is '(a & b) | c'. If a part of this state can have an &, check which of them you need.",
};

/** Stands for an expression in the text of a state. It reads as a name. */
const PART = 'x';
const OPERATOR = /[&|^,]/;
/** The end of a text that goes on: ` & open`, or `open & `. */
const JOINT = /^\s*&\s|\s&\s*$/;
/** `name = …` and `name: …`, with the string when there is nothing else. */
const DEFINITION =
  /(?<![\w$])([\w$]+)['"]?\s*(?::\s*[\w.<>]+\s*(?==))?(?:=(?![=>])|:(?!:))\s*(?:(['"`])((?:(?!\2)[^\\$])*)\2(?=\s*(?:[,;)}\n]|as\b|satisfies\b|$)))?/g;

/**
 * What the names in all files stand for, to know the parts of a joined key. A
 * name with several values has the operators of all of them. `isUnknown`: one of
 * them is no state, such as ` & open` or a call.
 *
 * @param {Iterable<string>} texts
 * @returns {Map<string, { hasAnd: boolean, hasOr: boolean, isUnknown: boolean }>}
 */
export function readStateNames(texts) {
  const states = new Map();
  for (const text of texts) {
    for (const [, name, , value] of text.matchAll(DEFINITION)) {
      const state = (value && readState(value)) || {
        hasAnd: /&/.test(value),
        hasOr: /[|^,]/.test(value),
        isUnknown: true,
      };
      states.set(name, join(state, states.get(name)));
    }
  }
  return states;
}

/**
 * A visitor for `walk()`. It takes the same as the one in `state-keys.mjs`, and
 * `states`, what `readStateNames()` gives. `out.mixed` gets what it changed.
 */
export function createOperatorVisitor(file, states, out) {
  const { text, inTasty } = file;
  /** Strings, and calls of `join()` with their `separator`. */
  const found = [];
  /** `key += …`, which can have a string in it. */
  const additions = [];
  /** Name → its values in this file. Null: a value that only running it tells. */
  const values = new Map();
  /** Name → what it is called in the file it comes from. */
  const imported = new Map();
  /** Object → what `readStateMap()` says. */
  const maps = new Map();

  function addValue(name, value) {
    if (!values.has(name)) values.set(name, []);
    values.get(name).push(value);
  }

  function visit(node, parents) {
    if (!inTasty) return;
    const { type } = node;
    const parent = parents.at(-1);
    if (type === 'ImportSpecifier') {
      imported.set(node.local.name, node.imported.name);
    } else if (type === 'VariableDeclarator' && node.id.type === 'Identifier') {
      addValue(node.id.name, node.init);
    } else if (type === 'Identifier' && isBinding(node, parents)) {
      addValue(node.name, null);
    } else if (type === 'AssignmentExpression') {
      const { left, operator, right } = node;
      if (left.type === 'Identifier') {
        addValue(left.name, right);
        if (operator !== '=') addValue(left.name, null);
      }
      if (operator === '+=') additions.push(node);
    } else if (
      /CallExpression$/.test(type) &&
      lastName(node.callee) === 'join'
    ) {
      const [argument] = node.arguments;
      const separator = argument ? textOf(argument) : ',';
      if (OPERATOR.test(separator)) {
        found.push({ node, separator, ...placeOf(node, parents) });
      }
    } else if (
      isText(node) &&
      !isPartOfText(parents) &&
      parent.type !== 'TaggedTemplateExpression'
    ) {
      const written = readText(node, text);
      if (written.text.includes('&') || written.parts.size > 0) {
        found.push({ node, written, ...placeOf(node, parents) });
      }
    }
  }

  /** Reads the states when the values of all names in the file are known. */
  function finish() {
    for (const item of found) {
      const { node, separator, holder, isValue } = item;
      const name = holder.id?.name;
      const isConstant =
        isValue && out.keyNames.has(name) && values.get(name)?.length === 1;
      const isState = item.isState || isConstant;
      if (separator === undefined) readString({ ...item, isState });
      else if (
        /^\s+&\s+$/.test(separator) ||
        (isState && /&/.test(separator))
      ) {
        note('joinedState', node, holder);
      } else if (isState) note('splitState', node, holder);
      else noteHelper(/&/.test(separator) ? 'joinedState' : 'splitState', item);
    }
    for (const node of additions) {
      const added = readText(node.right, text).text;
      if (JOINT.test(added)) note('joinedState', node, node);
      else if (
        /^\s*[|,^]|[|,^]\s*$/.test(added) &&
        out.keyNames.has(lastName(node.left))
      ) {
        note('splitState', node, node);
      }
    }
  }

  function readString({ node, written, holder, isState, ...place }) {
    const { parts } = written;
    /** Whether it has a part such as ' & open', so that it can only be a state. */
    const hasJoint = [...parts.values()].some((part) => endsOf(part) === 2);
    /** Whether parts next to each other join a state: `a${' | b'}${rest}` */
    let isInParts = false;
    const state = readState(written.text, (start, end) => {
      const inside = [...parts].filter(
        ([offset]) => start <= offset && offset < end,
      );
      // In `[title="…"]` or `:is(…)`, an operator is not one of the state.
      const joining = inside.filter(
        ([offset, part]) =>
          !/[[("']/.test(written.text.slice(start, offset)) && endsOf(part) > 0,
      );
      // `${a}`, or `${a}${b}`
      const isAllParts = inside.length * PART.length === end - start;
      isInParts ||=
        joining.length > 1 ||
        (isAllParts && inside.length > joining.length && joining.length > 0);
      if (isAllParts) return joinAll(inside.map(([, part]) => valueOf(part)));
      return joining.length > 0 ? undefined : {};
    });
    if (!state) {
      // `open ${isBig ? '& big' : ''}`, `${isDark ? '' : '!'}@dark | a & b`
      const isJoined =
        parts.size > 0 &&
        (OPERATOR.test(written.text) ||
          [...parts.values()].some((part) => endsOf(part) > 0));
      if (isState && isJoined) note('joinedState', node, holder);
      return;
    }

    // `a=1&b=2,3` is a part of a URL.
    const isSpaced = !/\S&|&\S/.test(written.text);
    const hasBar = /\s[|^]\s/.test(written.text);
    const canBeState =
      isState ||
      place.isLikely ||
      (!place.isObject &&
        isSpaced &&
        // 'hovered, focused & open', but not 'Docs, plans & pricing'
        (state.isWritten || !/(^|[^\w-])[A-Z]/.test(written.text)));
    const kind = parts.size > 0 ? 'joinedState' : 'mixedState';
    const places = state.groups.flatMap(({ start, end }) => [
      { at: written.placeOf(start), text: '(' },
      { at: written.placeOf(end, true), text: ')' },
    ]);
    if (state.isRegrouped) {
      // Parentheses would give it a meaning that it never had.
      note('splitState', node, holder);
    } else if (isState && places.length > 0 && places.every(hasPlace)) {
      for (const { at, text } of places) {
        out.edits.push({ start: at, end: at, text });
      }
      out.mixed.push({ start: node.start, node: holder });
    } else if (places.length > 0 && canBeState) {
      note(kind, node, holder);
    }
    if (state.isJoined) {
      if (isState || hasJoint || (place.isKey && hasBar)) {
        note('splitState', node, holder);
      } else noteHelper('splitState', { node, holder, ...place });
    }
    if (
      (state.isUnknown && (isState || isSpaced)) ||
      (isInParts && (isState || hasJoint))
    ) {
      note('joinedState', node, holder);
    }
  }

  /** `or = (a, b) => `${a} | ${b}``: a state when a key calls `or()`. */
  function noteHelper(kind, { node, holder, helper }) {
    const { start } = node;
    if (helper) out.constants.push({ kind, name: helper, start, node: holder });
  }

  function note(kind, { start }, node) {
    out.notes.push({ kind, start, node });
  }

  /**
   * Where a string stands.
   *
   * - `holder`: the property or the variable that has it, or the string.
   * - `isValue`: it is the value of a variable.
   * - `isKey`: it is the key of a map, and `isObject`: of an object in it, such
   *   as a selector.
   * - `isState`: nothing but a state can stand there. It is a key of a state
   *   map, or an alias in styles or in `states`.
   * - `isLikely`: a state can stand there, such as in a map that is named like a
   *   style, in `{ '@name': … }` or in a call inside of styles.
   * - `helper`: the name of the function that returns it.
   */
  function placeOf(node, parents) {
    let index = parents.length - 1;
    let child = node;
    while (isTransparent(parents[index], child)) child = parents[index--];
    const holder = parents[index];
    if (holder.type === 'VariableDeclarator') {
      return { holder, isValue: holder.init === child };
    }
    const object = parents[index - 1];
    if (
      holder.type !== 'ObjectProperty' ||
      object.type !== 'ObjectExpression'
    ) {
      return {
        holder: node,
        isLikely: file.names.isInStyles(node, parents),
        helper: functionWith(child, parents.slice(0, index + 1)),
      };
    }

    const around = parents.slice(0, index - 1);
    if (holder.value !== child) {
      const isObject = unwrap(holder.value).type === 'ObjectExpression';
      if (!maps.has(object)) {
        maps.set(object, readStateMap(object, around, file));
      }
      return {
        holder,
        isKey: true,
        isObject,
        ...(!isObject && maps.get(object)),
      };
    }
    const isAlias = /^@[a-z]/i.test(keyOf(holder) ?? '');
    const map = around.findLast((node) => !isCast(node));
    const isStates = /states$/i.test(map.id?.name ?? keyOf(map) ?? '');
    return {
      holder,
      isLikely: isAlias,
      isState: isAlias && (isStates || file.names.isInStyles(object, around)),
    };
  }

  /** The operators in the value of an expression. Undefined: it can have any. */
  const valueOf = remember((node, depth) => {
    if (/^(String|Template)Literal$/.test(node.type)) {
      const written = readText(node, text);
      return written.parts.size === 0
        ? (readState(written.text) ?? undefined)
        : undefined;
    }
    if (node.type === 'ConditionalExpression') {
      return joinAll(
        [node.consequent, node.alternate].map((one) => valueOf(one, depth + 1)),
      );
    }
    if (isImported(node)) {
      const constant = states.get(nameOf(node));
      return constant?.isUnknown ? undefined : constant;
    }
    return joinAll(valuesOf(node).map((one) => valueOf(one, depth + 1)));
  });

  /**
   * Whether the text of an expression shows an operator: 0 for none, 2 for an
   * `&` at one of its ends, as in ' & open', and 1 for all others.
   */
  const endsOf = remember((node, depth) => {
    const { type } = node;
    if (isText(node)) {
      const { text: string } = readText(node, text);
      return JOINT.test(string) ? 2 : Number(OPERATOR.test(string));
    }
    if (isImported(node)) {
      const constant = states.get(nameOf(node));
      return Number(Boolean(constant?.hasAnd || constant?.hasOr));
    }
    const all =
      type === 'ConditionalExpression'
        ? [node.consequent, node.alternate]
        : type === 'LogicalExpression'
          ? [node.left, node.right]
          : valuesOf(node);
    return Math.max(0, ...all.map((one) => endsOf(one, depth + 1) ?? 0));
  });

  /**
   * Keeps the answers for names: a minified file uses the same few everywhere.
   * A name can also stand for itself, so there is an end to the depth.
   */
  function remember(read) {
    const answers = new Map();
    return (node, depth = 0) => {
      node = unwrap(node);
      if (!node || depth > 5) return undefined;
      if (!/^Identifier$|MemberExpression$/.test(node.type)) {
        return read(node, depth);
      }
      const key = `${depth} ${text.slice(node.start, node.end)}`;
      if (!answers.has(key)) answers.set(key, read(node, depth));
      return answers.get(key);
    };
  }

  /** Whether an expression is `a` or `a.b` with an `a` of another file. */
  function isImported(node) {
    while (node.type === 'MemberExpression') node = unwrap(node.object);
    // A parameter can have the same name.
    return imported.has(node.name) && !values.has(node.name);
  }

  /** The name that `a` or `a.b` of another file has there. */
  function nameOf(node) {
    return node.type === 'Identifier'
      ? imported.get(node.name)
      : (textOf(node.property) ?? lastName(node));
  }

  /** What `a` or `a.b` stands for in this file. Null: it can be anything. */
  function valuesOf(node) {
    if (node?.type === 'Identifier') {
      const all = values.get(node.name) ?? [null];
      return all.length > 20 ? [null] : all;
    }
    if (node?.type !== 'MemberExpression') return [null];
    const name = node.computed ? textOf(node.property) : node.property.name;
    return valuesOf(unwrap(node.object)).map((one) => {
      const object = unwrap(one);
      if (object?.type !== 'ObjectExpression' || name === null) return null;
      // A spread after it, or a computed key, can replace the value.
      const last = object.properties.findLast(
        (prop) =>
          prop.type !== 'ObjectProperty' || [name, null].includes(keyOf(prop)),
      );
      return last?.type === 'ObjectProperty' && keyOf(last) === name
        ? last.value
        : null;
    });
  }

  return { visit, finish };
}

/**
 * The operators of a state. Null for a text that Tasty can't read as one.
 *
 * - `hasAnd`, `hasOr`: whether it has an `&`, or a `|`, `,` or `^`, outside of
 *   all parentheses.
 * - `groups`: what needs parentheses to stay together, as `{ start, end }`.
 * - `isWritten`: it has more than names, such as `@dark`, `:hover` or `!open`.
 * - `isRegrouped`: Tasty 3 took a part of it apart, so parentheses don't help:
 *   `${x} | c` was `a & (b | c)` with `a & b` for `x`.
 * - `isUnknown`: a part next to an `&` can have an operator.
 * - `isJoined`: a part next to a `|`, `,` or `^` can have one.
 *
 * @param {(start: number, end: number) =>
 *   { hasAnd?: boolean, hasOr?: boolean } | undefined} [valueAt] What a name in
 *   the text stands for. Undefined: it can be anything.
 */
export function readState(text, valueAt = () => ({})) {
  const result = {
    groups: [],
    isWritten: false,
    isRegrouped: false,
    isUnknown: false,
    isJoined: false,
  };

  /** Null when it is no state. */
  function read(text, offset) {
    let isState = true;
    const fail = () => {
      isState = false;
    };
    const skip = () => undefined;
    const tokens = tokenizeStateKey(text, fail);
    readStateExpression(tokens, {
      ...{ state: skip, and: skip, or: skip, xor: skip, not: skip },
      ...{ missing: fail, unclosed: fail, unexpected: fail },
    });
    if (!isState) return null;

    let index = 0;
    /** Reads up to the end, or to the `)` of the group it is in. */
    function readGroup() {
      const terms = [{ parts: [], hasOr: false }];
      for (; index < tokens.length && tokens[index].value !== ')'; index++) {
        const { value, start } = tokens[index];
        if (value === '&') {
          terms.push({ parts: [], hasOr: false });
          continue;
        }
        const term = terms.at(-1);
        term.start ??= offset + start;
        if (value === '|' || value === '^') {
          term.hasOr = true;
        } else if (value === '(') {
          index++;
          readGroup();
          result.isWritten = true;
        } else if (value === '!') {
          result.isWritten = true;
        } else {
          term.parts.push(readTerm(value, offset + start));
        }
        term.end = offset + tokens[index].start + tokens[index].value.length;
      }

      const hasAnd = terms.length > 1;
      for (const term of terms) {
        const { parts } = term;
        const hasOr = term.hasOr || parts.some((part) => part?.hasOr);
        result.isJoined ||= term.hasOr && parts.includes(undefined);
        result.isRegrouped ||= hasOr && parts.some((part) => part?.hasAnd);
        if (hasAnd && hasOr) result.groups.push(term);
        else if (hasAnd && parts.includes(undefined)) result.isUnknown = true;
        term.hasOr = hasOr;
      }
      return {
        hasAnd: hasAnd || terms.some(({ parts }) => parts[0]?.hasAnd),
        hasOr: terms.some(({ hasOr }) => hasOr),
      };
    }
    return readGroup();
  }

  function readTerm(value, start) {
    const type = stateType(value);
    result.isWritten ||= type !== 'key';
    if (!/^@(own|root|parent)\($/.test(type)) {
      return valueAt(start, start + value.length);
    }
    let inner = stateArgument(value);
    const offset = start + value.indexOf('(') + 1;
    if (type === '@parent(') inner = readParentArgument(inner).condition;
    read(inner, offset + stateArgument(value).indexOf(inner));
    return {};
  }

  const operators = read(text, 0);
  return operators && { ...operators, ...result };
}

function join(one, other) {
  return {
    hasAnd: one.hasAnd || Boolean(other?.hasAnd),
    hasOr: one.hasOr || Boolean(other?.hasOr),
    isUnknown: Boolean(one.isUnknown || other?.isUnknown),
  };
}

function joinAll(states) {
  return states.every(Boolean) ? states.reduce(join) : undefined;
}

/**
 * The text of a string, a template or a sum of them. `parts` has its
 * expressions by their offset in the text, and `placeOf()` turns an offset of
 * the text into one of the file. Null: there is no place for a character.
 */
function readText(node, source) {
  const parts = new Map();
  const pieces = [];
  let text = '';
  const addPart = (part) => {
    parts.set(text.length, part);
    text += PART;
  };
  const addPiece = (value, start, end) => {
    pieces.push({
      from: text.length,
      to: text.length + value.length,
      // With an escape in it, the offsets differ.
      start: source.slice(start, end) === value ? start : null,
    });
    text += value;
  };

  /** A template can hold another one: `${`${a} | b`} & c` */
  function add(node) {
    for (const item of itemsOf(node).map(unwrap)) {
      if (item.type === 'StringLiteral') {
        addPiece(item.value, item.start + 1, item.end - 1);
      } else if (item.type === 'TemplateLiteral') {
        item.quasis.forEach(({ value, start, end }, i) => {
          addPiece(value.cooked ?? '', start, end);
          if (item.expressions[i]) add(item.expressions[i]);
        });
      } else if (isSum(item)) {
        add(item);
      } else {
        addPart(item);
      }
    }
  }
  add(node);

  /** At the edge of two strings, the place is in the one with the group. */
  function placeOf(offset, isEnd) {
    const has = ({ from, to }) => from <= offset && offset <= to;
    const piece = isEnd ? pieces.find(has) : pieces.findLast(has);
    return piece && piece.start !== null
      ? piece.start + offset - piece.from
      : null;
  }
  return { text, parts, placeOf };
}

/** `a`, `'b'` and `c` of `a + 'b' + c`. A sum can be very long. */
function itemsOf(node) {
  const items = [];
  for (; isSum(node); node = node.left) items.push(node.right);
  return [node, ...items.reverse()];
}

function isSum(node) {
  return node.type === 'BinaryExpression' && node.operator === '+';
}

/** Whether `readText()` reads the text of a node, and not only a part of it. */
function isText(node) {
  return /^(String|Template)Literal$/.test(node.type) || isSum(node);
}

/** Whether a node belongs to the text around it, which is read as a whole. */
function isPartOfText(parents) {
  const index = parents.findLastIndex((parent) => !isCast(parent));
  const parent = parents[index];
  return (
    isSum(parent) ||
    (parent.type === 'TemplateLiteral' &&
      parents[index - 1].type !== 'TaggedTemplateExpression')
  );
}

function hasPlace({ at }) {
  return at !== null;
}

/** Whether the value of `node` can be the one of `parent`. */
function isTransparent(parent, node) {
  return (
    isCast(parent) ||
    (parent.type === 'ConditionalExpression' && parent.test !== node) ||
    parent.type === 'LogicalExpression'
  );
}

/** The name of the function that returns a node: `or` of `or = () => node`. */
function functionWith(node, parents) {
  const parent = parents.at(-1);
  if (parent.type !== 'ReturnStatement' && parent.body !== node) return null;
  const index = parents.findLastIndex(({ type }) =>
    /Function|Method$/.test(type),
  );
  const [holder, fn] = parents.slice(index - 1);
  return fn.id?.name ?? keyOf(fn) ?? holder.id?.name ?? keyOf(holder);
}

/** Whether a name gets a value that this file does not show. */
function isBinding(node, parents) {
  let child = node;
  for (let i = parents.length - 1; i >= 0; i--) {
    const parent = parents[i];
    const { type } = parent;
    // Those of a single name have a value that shows.
    if (/^(AssignmentExpression|VariableDeclarator)$/.test(type)) {
      return child !== node && (parent.left ?? parent.id) === child;
    }
    if (parent.params) return parent.params.includes(child);
    const isPattern =
      /Pattern$|^RestElement$/.test(type) ||
      (type === 'ObjectProperty' && parent.value === child);
    if (!isPattern || parent.right === child) return false;
    child = parent;
  }
  return false;
}
