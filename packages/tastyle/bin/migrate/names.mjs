/**
 * Tells what the names in a file stand for, as far as the file itself says:
 * what comes from Tasty or from a UI library built on it, which components
 * `tasty()` made here, and which code holds styles.
 */
import { CONTAINER_STYLES, TEXT_STYLES } from '@tastyle/core';
import { isTasty, packageOf } from './entries.mjs';
import {
  isCast,
  keyOf,
  lastName,
  rootName,
  textOf,
  unwrap,
  walk,
} from './syntax.mjs';

/** Names of variables, props, parameters and functions that hold styles. */
const STYLES_NAME = /(styles|.style|^recipes)$/i;
/** Names of types that describe styles: `Styles`, `CardStyles`, … */
const STYLES_TYPE = /Styles$/;

/** The styles that Tasty's components take as props. */
const STYLE_PROPS = new Set([...CONTAINER_STYLES, ...TEXT_STYLES]);

/**
 * @param {import('@babel/parser').ParseResult[]} trees
 * @param {Set<string>} libraries Packages that are built on Tasty.
 */
export function readNames(trees, libraries) {
  /** Local name → what it is called in Tasty itself. `*` for all of it. */
  const imported = new Map();
  /** Local names of components that take Tasty styles. */
  const components = new Set();
  /** Local name → the UI library it comes from. */
  const origins = new Map();
  /** What the file takes from Tasty itself: `{ name, entry, node }`. */
  const taken = [];

  /** `names` has `{ local, name, node }`, without `local` for `export … from`. */
  const addImport = (source, names) => {
    const fromTasty = isTasty(source);
    if (!fromTasty && !libraries.has(packageOf(source))) return;
    for (const { local, name, node } of names) {
      if (fromTasty) taken.push({ name, entry: source, node });
      if (!local) continue;
      components.add(local);
      if (!fromTasty) origins.set(local, packageOf(source));
      if (fromTasty || name === 'tasty') imported.set(local, name);
    }
  };

  for (const tree of trees) {
    walk(tree, (node) => {
      if (node.type === 'ImportDeclaration') {
        addImport(
          node.source.value,
          node.specifiers.map((specifier) => ({
            local: specifier.local.name,
            name: specifier.imported ? nameOf(specifier.imported) : '*',
            node: specifier,
          })),
        );
      } else if (node.source?.type === 'StringLiteral') {
        // export … from
        addImport(
          node.source.value,
          (node.specifiers ?? []).map((specifier) => ({
            name: specifier.local ? nameOf(specifier.local) : '*',
            node: specifier,
          })),
        );
      } else if (node.type === 'VariableDeclarator') {
        const source = requiredModule(node.init);
        if (source) addImport(source, patternNames(node.id));
      }
    });
  }
  for (const tree of trees) {
    walk(tree, (node) => {
      if (node.type !== 'VariableDeclarator' || node.id.type !== 'Identifier') {
        return;
      }
      if (makesComponent(node.init)) components.add(node.id.name);
    });
  }

  /** What a call calls in Tasty. Undefined when it is not Tasty's. */
  function tastyName(callee) {
    const name = imported.get(rootName(callee));
    return name === '*' ? lastName(callee) : name;
  }

  /** `tasty(…)`, also inside `Object.assign(…)`, `memo(…)` and the like. */
  function makesComponent(node) {
    node = unwrap(node);
    if (node?.type !== 'CallExpression') return false;
    return (
      tastyName(node.callee) === 'tasty' || node.arguments.some(makesComponent)
    );
  }

  function isStylesType(type) {
    return identifiersIn(type).some(
      (name) => STYLES_TYPE.test(name) || imported.has(name),
    );
  }

  /** Whether a node is inside of a call, a prop or an object that holds styles. */
  function isInStyles(node, parents) {
    let child = node;
    let isInFunction = false;
    for (let i = parents.length - 1; i >= 0; i--) {
      const parent = parents[i];
      if (/CallExpression$|^NewExpression$/.test(parent.type)) {
        if (
          parent.callee !== child &&
          !isInFunction &&
          (tastyName(parent.callee) !== undefined ||
            isStylesName(lastName(parent.callee)))
        ) {
          return true;
        }
      } else if (parent.type === 'JSXAttribute') {
        const name = keyOf(parent);
        return (
          isStylesName(name) ||
          (isStyleName(name) && components.has(rootName(parents[i - 1].name)))
        );
      } else if (/^(Object|Class)Property$/.test(parent.type)) {
        if (isStylesName(keyOf(parent))) return true;
      } else if (isCast(parent) || /Function|Method$/.test(parent.type)) {
        const type = parent.typeAnnotation ?? parent.returnType;
        if (type && isStylesType(type)) return true;
        isInFunction ||= !isCast(parent);
        if (isStylesName(parent.id?.name)) return true;
      } else if (parent.type === 'VariableDeclarator') {
        const { name, typeAnnotation } = parent.id;
        return (
          isStylesName(name) ||
          Boolean(typeAnnotation && isStylesType(typeAnnotation))
        );
      } else if (/^Assignment/.test(parent.type)) {
        return identifiersIn(parent.left).some(isStylesName);
      }
      child = parent;
    }
    return false;
  }

  /**
   * The UI library that a map has to fit: it goes to `<Button styles={…}>`,
   * `tasty(Button, …)` or `useCard(…)`, or it has a map of the library in it.
   */
  function libraryOf(object, parents) {
    for (const { type, argument } of object.properties) {
      const library = origins.get(rootName(argument));
      if (type === 'SpreadElement' && library) return library;
    }
    for (const node of [...parents].reverse()) {
      if (node.type === 'JSXOpeningElement') {
        return origins.get(rootName(node.name));
      }
      if (/CallExpression$/.test(node.type)) {
        const [first] = node.arguments;
        const library =
          origins.get(rootName(node.callee)) ?? origins.get(rootName(first));
        if (library) return library;
      }
    }
    return undefined;
  }

  return {
    taken,
    tastyName,
    isNamespace: (local) => imported.get(local) === '*',
    isInStyles,
    libraryOf,
  };
}

/** Whether a name says that it holds styles: `cardStyles`, `recipes`. */
export function isStylesName(name) {
  return Boolean(name) && STYLES_NAME.test(name);
}

/** Every name in a type or in the target of an assignment. */
function identifiersIn(root) {
  const names = [];
  walk(root, ({ type, name }) => {
    if (type === 'Identifier') names.push(name);
  });
  return names;
}

/** Whether a name says that its value is one style: `width`, `$gap`, `#text`. */
export function isStyleName(name) {
  return name !== null && (STYLE_PROPS.has(name) || /^[$#][a-z]/i.test(name));
}

/** The module of `require('x')` or `await import('x')`. */
function requiredModule(node) {
  if (node?.type === 'AwaitExpression') node = node.argument;
  if (node?.type !== 'CallExpression') return null;
  return node.callee.type === 'Import' || node.callee.name === 'require'
    ? textOf(node.arguments[0])
    : null;
}

/** The local names of `x` or `{ a, b: c }`, each with its name in the module. */
function patternNames(pattern) {
  if (pattern.type === 'Identifier') {
    return [{ local: pattern.name, name: '*', node: pattern }];
  }
  return (pattern.properties ?? [])
    .filter((prop) => prop.value?.type === 'Identifier')
    .map((prop) => ({ local: prop.value.name, name: keyOf(prop), node: prop }));
}

/** The name in `import { name }` or `import { 'name' as … }`. */
function nameOf(node) {
  return node.name ?? node.value;
}
