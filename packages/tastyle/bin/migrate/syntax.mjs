/**
 * Reads the code in a file: its syntax trees, whose offsets point into the
 * file, and small questions about a node.
 */
import { parse, parseExpression } from '@babel/parser';

const OPTIONS = {
  sourceType: 'unambiguous',
  // A name declared twice, as in the samples of a guide, is no reason to stop.
  errorRecovery: true,
  attachComment: false,
  allowAwaitOutsideFunction: true,
  allowReturnOutsideFunction: true,
  allowNewTargetOutsideFunction: true,
  allowUndeclaredExports: true,
};

/** A snippet in a guide is often a part of a file: an object, its content, or a prop. */
const SNIPPET_WRAPPERS = [
  ['', ''],
  ['({', '})'],
  ['(', ')'],
  ['<A ', ' />'],
];

/** Whether the file holds code this module can read. */
export function hasCode(path) {
  return /\.([cm]?[jt]sx?|mdx?|astro)$/.test(path);
}

/**
 * The trees of a file: one for a module or for Astro's frontmatter, one for
 * each code block in Markdown. The comments are in it too. `tree` is null when
 * the code cannot be read, and `error` says why, with the offset of it.
 */
export function* readTrees(text, path) {
  for (const { start, end, isSnippet, isForeign } of codeIn(text, path)) {
    const code = text.slice(start, end);
    let tree = null;
    let error;
    const wrappers = isSnippet ? SNIPPET_WRAPPERS : [['', '']];
    for (const [before, after] of isForeign ? [] : wrappers) {
      try {
        tree ??= parseCode(before + code + after, path, start - before.length);
      } catch ({ message, pos }) {
        error ??= { message: message.replace(/ \(\d+:\d+\)$/, ''), start: pos };
      }
    }
    yield { start, end, isSnippet, tree, error };
  }
}

function* codeIn(text, path) {
  if (/\.mdx?$/.test(path)) {
    const block =
      /^([ \t]*(?:>[ \t]*)?)(`{3,}|~{3,})[ \t]*([\w-]*)[^\n]*\n([\s\S]*?)^\1\2[ \t]*\r?$/gm;
    const language = /^([jt]sx?|javascript|typescript|mjs|mdx)$/;
    for (const match of text.matchAll(block)) {
      const start = match.index + match[0].indexOf('\n') + 1;
      yield {
        start,
        end: start + match[4].length,
        isSnippet: true,
        // Such as a command in a shell, or the JSON it takes.
        isForeign: !language.test(match[3]),
      };
    }
  } else if (path.endsWith('.astro')) {
    const match = /^\s*---\r?\n([\s\S]*?)^---/m.exec(text);
    if (!match) return;
    const start = match.index + match[0].indexOf('\n') + 1;
    yield { start, end: start + match[1].length, isSnippet: false };
  } else {
    yield { start: 0, end: text.length, isSnippet: false };
  }
}

function parseCode(code, path, offset) {
  const isJavaScript = /\.[cm]?jsx?$/.test(path);
  const read = path.endsWith('.json') ? parseExpression : parse;
  const plugins = [
    isJavaScript ? 'flow' : 'typescript',
    // In a .ts file, `<T>x` is a type assertion.
    ...(/\.[cm]?ts$/.test(path) ? [] : ['jsx']),
    'explicitResourceManagement',
    'deprecatedImportAssert',
  ];
  const readWith = (decorators) =>
    read(code, {
      ...OPTIONS,
      startIndex: offset,
      plugins: [...plugins, ...decorators],
    });
  try {
    return readWith(['decorators', 'decoratorAutoAccessors']);
  } catch {
    // No single setting reads the decorators of both TypeScript and the standard.
    return readWith(['decorators-legacy']);
  }
}

/**
 * Calls `enter(node, parents)` for a node and everything in it. It keeps its
 * own stack: a chain of thousands of `+` in a generated file is too deep for
 * one call in another.
 */
export function walk(root, enter) {
  const parents = [];
  const rest = [root];
  while (rest.length > 0) {
    const node = rest.pop();
    if (node === null) {
      parents.pop();
      continue;
    }
    enter(node, parents);
    parents.push(node);
    rest.push(null);
    // Not one call with all of them: a list in a generated file is too long.
    for (const child of childrenOf(node).reverse()) rest.push(child);
  }
}

function childrenOf(node) {
  const children = [];
  for (const key in node) {
    if (key === 'loc' || key === 'extra' || key === 'errors') continue;
    const value = node[key];
    for (const child of Array.isArray(value) ? value : [value]) {
      if (typeof child?.type === 'string') children.push(child);
    }
  }
  return children;
}

/** The edit that removes one of a list, such as a property of an object. */
export function removalOf(node, list) {
  const index = list.indexOf(node);
  const next = list[index + 1];
  const before = list[index - 1];
  if (next) return { start: node.start, end: next.start, text: '' };
  return { start: before?.end ?? node.start, end: node.end, text: '' };
}

/** The node without `as`, `satisfies`, `!` and Flow's casts around it. */
export function unwrap(node) {
  while (node && isCast(node)) node = node.expression;
  return node;
}

export function isCast(node) {
  return (
    (/^TS(As|Satisfies|NonNull|Instantiation)Expression$|^TSTypeAssertion$/.test(
      node.type,
    ) ||
      node.type === 'TypeCastExpression') &&
    Boolean(node.expression)
  );
}

/** The text of a string. A template has an `x` for each of its expressions. */
export function textOf(node) {
  node = unwrap(node);
  if (node?.type === 'TSLiteralType') node = node.literal;
  if (node?.type === 'StringLiteral') return node.value;
  if (node?.type === 'TemplateLiteral') {
    return node.quasis.map((quasi) => quasi.value.cooked).join('x');
  }
  return null;
}

/** The name of a key or a prop. Null for one that only running the code tells. */
export function keyOf({ key, name, computed }) {
  if (name) return name.type === 'JSXIdentifier' ? name.name : null;
  if (!key) return null;
  if (key.type === 'Identifier') return computed ? null : key.name;
  if (key.type === 'NumericLiteral') return String(key.value);
  return key.type === 'TemplateLiteral' && key.expressions.length > 0
    ? null
    : textOf(key);
}

/** The first name of `a`, `a.b()` or `<a.b>`. */
export function rootName(node) {
  for (;;) {
    node = unwrap(node);
    if (node?.type === 'CallExpression') node = node.callee;
    else if (/MemberExpression$/.test(node?.type)) node = node.object;
    else break;
  }
  return /Identifier$/.test(node?.type) ? node.name : null;
}

/** The last name of `a` or `a.b`: what a call calls. */
export function lastName(node) {
  node = unwrap(node);
  if (/MemberExpression$/.test(node?.type)) node = node.property;
  return /Identifier$/.test(node?.type) ? node.name : null;
}

/** The values a style can have: itself, `a ? '…' : '…'`, and those of its states. */
export function* valuesIn(node) {
  node = unwrap(node);
  if (node?.type === 'JSXExpressionContainer') node = unwrap(node.expression);
  if (node?.type === 'ConditionalExpression') {
    yield* valuesIn(node.consequent);
    yield* valuesIn(node.alternate);
  } else if (node?.type === 'LogicalExpression') {
    yield* valuesIn(node.right);
  } else if (node?.type === 'ObjectExpression') {
    for (const { value } of node.properties) yield* valuesIn(value);
  } else if (node) {
    yield node;
  }
}
