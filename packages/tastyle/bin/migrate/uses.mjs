/**
 * Where a file uses an object that it keeps in a variable or makes in a
 * function: `const box = { … }` in `tasty({ styles: box })`.
 */
import { isCast, textOf, unwrap, walk } from './syntax.mjs';

/** What can give an object: `{ … }`, `a ? b : c`, `mergeStyles(…)`, `() => …` */
const GIVES_OBJECT =
  /^(Object|Conditional|Logical|Call|Function|ArrowFunction)Expression$/;
const SCOPE =
  /Function|Method$|^(Program|BlockStatement|ForStatement|ForInStatement|ForOfStatement|SwitchStatement)$/;
/** More than anyone reads. A name of a minified file can have thousands. */
const MAX_USES = 100;
const MAX_DEPTH = 200;

/**
 * @param {import('@babel/parser').ParseResult[]} trees
 * @returns {(declaration: object) =>
 *   ({ node: object, parents: object[], path: (string | null)[] } | null)[]}
 *   The places of the value of a `VariableDeclarator` or of what a function
 *   returns. `path` has the keys that a place takes from it: `card` of
 *   `box.card`, and null for `box[size]`. A null stands for a use that the file
 *   doesn't show, such as an export.
 */
export function readUses(trees) {
  /** Scope → name → its declaration, or null for one without such a value. */
  const scopes = new Map();
  /** Declaration → its uses. */
  const uses = new Map();
  /** The names of these declarations. */
  const names = new Set();

  function declare(scope, name, declaration) {
    if (!scopes.has(scope)) scopes.set(scope, new Map());
    scopes.get(scope).set(name, declaration);
    if (!declaration) return;
    uses.set(declaration, []);
    names.add(name);
  }

  function readDeclaration(node, parents) {
    const scopeOf = () => parents.findLast(({ type }) => SCOPE.test(type));
    if (node.type === 'VariableDeclarator') {
      const isKept =
        node.id.type === 'Identifier' &&
        GIVES_OBJECT.test(unwrap(node.init)?.type);
      for (const name of namesIn(node.id)) {
        declare(scopeOf(), name, isKept ? node : null);
      }
    } else if (node.type === 'FunctionDeclaration' && node.id) {
      declare(scopeOf(), node.id.name, node);
    }
    for (const name of (node.params ?? []).flatMap(namesIn)) {
      declare(node, name, null);
    }
    if (uses.has(node) && isExport(parents.at(-1), parents.at(-2))) {
      uses.get(node).push(null);
    }
  }

  function readUse(node, parents) {
    if (!names.has(node.name) || !isRead(node, parents.at(-1))) return;
    const scope = parents.findLast((parent) =>
      scopes.get(parent)?.has(node.name),
    );
    const declaration = scopes.get(scope)?.get(node.name);
    const found = uses.get(declaration);
    if (!found || found.length > MAX_USES) return;
    found.push(
      found.length === MAX_USES || parents.length > MAX_DEPTH
        ? null
        : placeOf(node, parents, declaration),
    );
  }

  for (const tree of trees) walk(tree, readDeclaration);
  if (uses.size > 0) for (const tree of trees) walk(tree, readUse);
  return (declaration) => uses.get(declaration) ?? [];
}

/** The place of `make()` for a function, and that of `box.card` for an object. */
function placeOf(node, parents, declaration) {
  const isFunction = /Function/.test(
    (unwrap(declaration.init) ?? declaration).type,
  );
  let end = parents.length;
  if (isFunction) {
    const call = parents[end - 1];
    if (call.callee !== node) return null;
    node = call;
    end--;
  }
  const path = [];
  for (; end > 0; end--) {
    const parent = parents[end - 1];
    if (/MemberExpression$/.test(parent.type) && parent.object === node) {
      const { computed, property } = parent;
      path.push(computed ? textOf(property) : property.name);
    } else if (!isCast(parent)) break;
    node = parent;
  }
  return { node, parents: parents.slice(0, end), path };
}

/** Whether a name stands for its value, and is not a key, a type or a new name. */
function isRead(node, parent) {
  if (/MemberExpression$/.test(parent.type)) {
    return parent.object === node || parent.computed;
  }
  if (parent.type === 'ObjectProperty') {
    return parent.value === node || (parent.computed && parent.key === node);
  }
  if (parent.id === node) return false;
  return !/^(TS|JSX)/.test(parent.type) || isCast(parent) || isInBraces(parent);
}

/** `{box}` as a value or a child in JSX. */
function isInBraces({ type }) {
  return /^JSX(ExpressionContainer|SpreadAttribute)$/.test(type);
}

/** `export const a = …` and `export function a() {}` */
function isExport(parent, above) {
  return [parent, above].some(
    (node) => node && /^Export(Named|Default)Declaration$/.test(node.type),
  );
}

/** The names that a pattern or a parameter declares. */
function namesIn(pattern) {
  switch (pattern?.type) {
    case 'Identifier':
      return [pattern.name];
    case 'ObjectPattern':
      return pattern.properties.flatMap((prop) =>
        namesIn(prop.value ?? prop.argument),
      );
    case 'ArrayPattern':
      return pattern.elements.flatMap(namesIn);
    case 'AssignmentPattern':
      return namesIn(pattern.left);
    case 'RestElement':
      return namesIn(pattern.argument);
    case 'TSParameterProperty':
      return namesIn(pattern.parameter);
    default:
      return [];
  }
}
