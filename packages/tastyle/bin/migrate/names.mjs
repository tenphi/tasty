/**
 * Tells what the names in a file stand for, as far as the file itself says:
 * what comes from Tasty or from a UI library built on it, which components
 * `tasty()` made here, and which code holds styles.
 */
import { CONTAINER_STYLES, styleHandlers, TEXT_STYLES } from '@tastyle/core';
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
import { readUses } from './uses.mjs';

/** Names of variables, props, parameters and functions that hold styles. */
const STYLES_NAME = /(styles|.style|^recipes)$/i;
/** Styles whose own names look like that. */
const STYLE_OF_STYLES =
  /^(border(Top|Right|Bottom|Left|(Block|Inline)(Start|End)?)?|columnRule|font|list|outline|text(Decoration|Emphasis)|transform)Style$/;
/** Names of types that describe styles: `Styles`, `CardStyles`, … */
const STYLES_TYPE = /Styles$/;
/** Functions of Tasty that take all styles of an element. */
const STYLES_FUNCTION =
  /^(tasty|tastyStatic|useStyles|useGlobalStyles|renderStyles|computeStyles)$/;

/** Other libraries for styles, which a file can use next to Tasty. */
const CSS_LIBRARY =
  /^(@(chakra-ui|compiled|emotion|fluentui|griffel|linaria|mantine|material-ui|mui|pandacss|stitches|stylexjs|theme-ui|vanilla-extract)\/|styled-|(antd|aphrodite|goober|jss|react-jss|react-native|react-select|theme-ui|tss-react)(\/|$))/;

/** Props with plain CSS. */
const CSS_PROP = /^(css|style|sx)$/;

/** What a sub-element or a selector has as its key in styles. */
const SELECTOR_KEY = /^[A-Z&.]/;

/** The styles that components often take as props. */
const STYLE_PROPS = new Set([
  ...CONTAINER_STYLES,
  ...TEXT_STYLES,
  ...Object.values(styleHandlers).flatMap(({ handles }) => handles),
]);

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
  /** Local names from another library for styles. */
  const foreign = new Set();
  /** Local name → the entry of Tasty it comes from. */
  const entries = new Map();
  /** What the file takes from Tasty itself: `{ name, entry, node }`. */
  const taken = [];

  /** `names` has `{ local, name, node }`, without `local` for `export … from`. */
  const addImport = (source, names) => {
    const fromTasty = isTasty(source);
    if (!fromTasty && !libraries.has(packageOf(source))) {
      if (!CSS_LIBRARY.test(source)) return;
      for (const { local } of names) foreign.add(local);
      return;
    }
    for (const { local, name, node } of names) {
      if (fromTasty) taken.push({ name, entry: source, node });
      if (!local) continue;
      components.add(local);
      if (fromTasty) entries.set(local, source);
      else origins.set(local, packageOf(source));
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
      } else if (
        node.type === 'CallExpression' &&
        lastName(node.callee) === 'then'
      ) {
        // import('…').then(({ name }) => …)
        const source = requiredModule(node.callee.object);
        const pattern = node.arguments[0]?.params?.[0];
        if (source && pattern?.type === 'ObjectPattern') {
          addImport(source, patternNames(pattern));
        }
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
  /** What `readUses()` gives. Most files don't need it. */
  let usesOf;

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

  /** Whether a type is that of plain CSS in React, which a `style` prop takes. */
  function isCssType(type) {
    return identifiersIn(type).includes('CSSProperties');
  }

  /**
   * The uses of what is at `keys` in the value of a declaration, each with the
   * keys that are left. Null for one that the file doesn't show.
   */
  function follow(declaration, keys) {
    usesOf ??= readUses(trees);
    return usesOf(declaration).flatMap((use) => {
      const length = keys.length - (use?.path.length ?? 0);
      if (!use || length < 0) return [null];
      const isHere = use.path.every(
        (key, i) => key === null || key === keys.at(-1 - i),
      );
      return isHere ? [{ ...use, keys: keys.slice(0, length) }] : [];
    });
  }

  /** Whether `css(…)`, `styled(A)(…)` or `<Box sx={…}>` is of another library. */
  function isForeign({ callee }, element) {
    return foreign.has(rootName(callee ?? element?.name));
  }

  /**
   * Whether a value goes to the `style` of an element or to another library,
   * which take plain CSS. `sx` takes a list too.
   */
  function isPlainCss(node, parents, keys, seen = new Set()) {
    let child = node;
    for (let i = parents.length - 1; i >= 0; i--) {
      const parent = parents[i];
      if (CSS_PROP.test(keyOf(parent))) return true;
      if (isDeclaration(parent)) {
        if (seen.has(parent)) return false;
        seen.add(parent);
        return follow(parent, keys).some(
          (use) => use && isPlainCss(use.node, use.parents, use.keys, seen),
        );
      }
      // Object.assign(element.style, styles)
      if (!passes(parent, child) && parent.type !== 'ArrayExpression') {
        return (
          lastName(parent.arguments?.[0]) === 'style' ||
          isForeign(parent, parents[i - 1])
        );
      }
      child = parent;
    }
    return false;
  }

  /** Whether what is at `keys` in the value of a declaration goes into styles. */
  const isUsedInStyles = remember(false, (declaration, keys) =>
    follow(declaration, keys).some(
      (use) => use && isInStyles(use.node, use.parents, use.keys),
    ),
  );

  /** What `placeOf()` says of all uses of a declaration together. */
  const placeOfUses = remember({ depth: 0 }, (declaration, keys) => {
    // Another file can use them: then only the keys in this one are known.
    const unknown = { depth: depthOf(keys) };
    const [first = unknown, ...others] = follow(declaration, keys).map((use) =>
      use ? placeOf(use.node, use.parents, use.keys) : unknown,
    );
    return others.reduce(
      (all, place) => ({
        isOver: all.isOver === place.isOver ? all.isOver : undefined,
        depth: Math.max(all.depth, place.depth),
        isGlobal: all.isGlobal,
        isSpread: all.isSpread || place.isSpread,
      }),
      first,
    );
  });

  /**
   * Whether a node is inside of a call, a prop or an object that holds styles.
   * `keys` are those it has in objects around it, from the inside.
   */
  function isInStyles(node, parents, keys = []) {
    keys = [...keys];
    let child = node;
    let isInFunction = false;
    /** Whether the node is still a part of the value. */
    let isPart = true;
    for (let i = parents.length - 1; i >= 0; i--) {
      const parent = parents[i];
      isPart &&= isDeclaration(parent) || passes(parent, child);
      if (/CallExpression$|^NewExpression$/.test(parent.type)) {
        const name = lastName(parent.callee);
        // This matcher of tests takes plain CSS.
        if (name === 'toHaveStyle') return false;
        if (parent.callee !== child && isForeign(parent)) return false;
        if (
          parent.callee !== child &&
          !isInFunction &&
          (tastyName(parent.callee) !== undefined || isStylesName(name))
        ) {
          return true;
        }
      } else if (parent.type === 'JSXAttribute') {
        const name = keyOf(parent);
        const element = parents[i - 1];
        return (
          (isStylesName(name) && !isForeign(parent, element)) ||
          (isStyleName(name) && components.has(rootName(element.name)))
        );
      } else if (/^(Object|Class)Property$/.test(parent.type)) {
        if (isStylesName(keyOf(parent))) return true;
        const hasObject = unwrap(parent.value)?.type === 'ObjectExpression';
        if (keyOf(parent) === 'style' && hasObject) return false;
        keys.push(keyOf(parent));
      } else if (isCast(parent) || /Function|Method$/.test(parent.type)) {
        const type = parent.typeAnnotation ?? parent.returnType;
        if (type && isStylesType(type)) return true;
        if (type && isCssType(type)) return false;
        isInFunction ||= !isCast(parent);
        if (isStylesName(parent.id?.name)) {
          return !(isPart && isPlainCss(child, parents.slice(0, i + 1), keys));
        }
        if (isPart && isDeclaration(parent) && isUsedInStyles(parent, keys)) {
          return true;
        }
      } else if (parent.type === 'VariableDeclarator') {
        const { name, typeAnnotation } = parent.id;
        if (typeAnnotation && isCssType(typeAnnotation)) return false;
        if (typeAnnotation && isStylesType(typeAnnotation)) return true;
        if (isPart && isPlainCss(child, parents.slice(0, i + 1), keys)) {
          return false;
        }
        return isStylesName(name) || (isPart && isUsedInStyles(parent, keys));
      } else if (/^Assignment/.test(parent.type)) {
        return identifiersIn(parent.left).some(isStylesName);
      }
      child = parent;
    }
    return false;
  }

  /**
   * Whether the name of a property or a prop says that it holds styles:
   * `rowStyles`, and also `listStyle` where it is not one of the styles.
   */
  function holdsStyles(prop, parents) {
    const name = keyOf(prop);
    return (
      isStylesName(name) &&
      !(STYLE_OF_STYLES.test(name) && isInStyles(prop, parents))
    );
  }

  /** Whether a property or a prop, such as `width`, is a style. */
  function isStyle(prop, parents) {
    // The name of a prop says that it is a style, and that of a key does not.
    return prop.type === 'JSXAttribute'
      ? isInStyles(prop.value, [...parents, prop])
      : isInStyles(prop, parents);
  }

  /**
   * What the styles in an object go over, as far as the file says it.
   *
   * - `isOver`: false when they are all styles of an element, or of one inside
   *   of it: those of `tasty({ styles })`, `useStyles()` or `globalStyles`. True
   *   when they go over styles that are elsewhere, as those of a `styles` prop, a
   *   variant or `tasty(Base, { styles })`. Undefined when the file doesn't say.
   * - `depth`: how many sub-elements and selectors are around the object.
   * - `isGlobal`: whether it has the styles of a selector on the page.
   * - `isSpread`: whether it is only a part of the styles.
   */
  function placeOf(object, parents, keys = []) {
    keys = [...keys];
    let isSpread = false;
    const place = (isOver, inside = keys, isGlobal = false) => ({
      isOver: inside.every((key) => SELECTOR_KEY.test(key))
        ? isOver
        : undefined,
      depth: depthOf(inside),
      isGlobal,
      isSpread,
    });

    let child = object;
    for (const parent of [...parents].reverse()) {
      const { type } = parent;
      if (type === 'JSXAttribute') {
        return place(isStylesName(keyOf(parent)) || undefined);
      }
      if (/CallExpression$/.test(type) && parent.callee !== child) {
        const name = tastyName(parent.callee);
        const index = parent.arguments.indexOf(child);
        const isFirst = parent.arguments
          .slice(0, index)
          .every((argument) => textOf(argument) !== null);
        if (name === 'mergeStyles') {
          if (!isFirst) return place(true);
        } else if (STYLES_FUNCTION.test(name)) {
          if (name !== 'tasty') {
            return place(!isFirst, keys, name === 'useGlobalStyles');
          }
          return keys.at(-1) === 'styles'
            ? place(!isFirst, keys.slice(0, -1))
            : place(undefined);
        }
      }
      if (isDeclaration(parent)) {
        const place = placeOfUses(parent, keys);
        return { ...place, isSpread: isSpread || place.isSpread };
      }
      if (!passes(parent, child)) return place(undefined);
      if (type === 'SpreadElement') isSpread = true;
      if (type === 'ObjectProperty') {
        const key = keyOf(parent);
        if (key === 'variants' && keys.length > 0) {
          return place(true, keys.slice(0, -1));
        }
        if (key === 'globalStyles' && keys.length > 0) {
          return place(false, keys.slice(0, -1), true);
        }
        // The tokens of `configure()` are styles of the page.
        if (key === 'tokens' && keys.length === 0) return place(false);
        keys.push(key);
      }
      child = parent;
    }
    return place(undefined);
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
    entryOf: (callee) => entries.get(rootName(callee)),
    isNamespace: (local) => imported.get(local) === '*',
    isInStyles,
    holdsStyles,
    isStyle,
    placeOf,
    libraryOf,
  };
}

/**
 * Keeps the answers of a function on a declaration and keys. A name can lead
 * back to itself, and gets `initial` then.
 */
function remember(initial, find) {
  const answers = new Map();
  const running = new Set();
  return (declaration, keys) => {
    if (running.has(declaration)) return initial;
    if (!answers.has(declaration)) answers.set(declaration, new Map());
    const found = answers.get(declaration);
    const path = keys.join('\n');
    if (!found.has(path)) {
      running.add(declaration);
      found.set(path, find(declaration, keys));
      running.delete(declaration);
    }
    return found.get(path);
  };
}

/** How many sub-elements and selectors are in a list of keys. */
function depthOf(keys) {
  return keys.filter((key) => SELECTOR_KEY.test(key)).length;
}

/** What `readUses()` has the uses of. */
function isDeclaration({ type }) {
  return type === 'VariableDeclarator' || type === 'FunctionDeclaration';
}

/** Whether the value of `parent` is that of `child`, or has it as a part. */
function passes(parent, child) {
  const { type } = parent;
  if (/CallExpression$/.test(type)) {
    // make(), useMemo(() => …), mergeStyles(a, b)
    return (
      parent.callee === child ||
      /^(useMemo|mergeStyles)$/.test(lastName(parent.callee))
    );
  }
  if (type === 'ConditionalExpression') return parent.test !== child;
  return (
    isCast(parent) ||
    /^(ObjectExpression|ObjectProperty|SpreadElement|LogicalExpression|JSXExpressionContainer|ReturnStatement|BlockStatement|IfStatement|SwitchStatement|SwitchCase)$|Function/.test(
      type,
    )
  );
}

/** Whether a name says that it holds styles: `cardStyles`, `recipes`. */
export function isStylesName(name) {
  // `setStyle()` gives plain CSS to an element.
  return Boolean(name) && name !== 'setStyle' && STYLES_NAME.test(name);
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

/** Whether the other styles in an object go over those of its `recipe`. */
export function isOverRecipe({ properties }) {
  const recipe = properties.find((prop) => keyOf(prop) === 'recipe');
  return Boolean(recipe) && !/^\s*(none\s*)?(\/|$)/.test(textOf(recipe.value));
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
