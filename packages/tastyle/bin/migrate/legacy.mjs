/**
 * Reports the code that Tasty 4 does not read any more, or reads in another
 * way, apart from the state keys and the names of the packages. Little of it
 * gives an error, so the type check is not enough to find it.
 */
import { replacementOf } from './removed-exports.mjs';
import {
  keyOf,
  lastName,
  removalOf,
  textOf,
  unwrap,
  valuesIn,
} from './syntax.mjs';

export const LEGACY_NOTES = {
  removedExport: 'These are not exported any more:',
  twoColorFill:
    "fill and backgroundColor take one color. '#surface #dark.04' is '#surface+#dark.04' now. The lint rule tasty/prefer-fill-mix fixes most of them.",
  backgroundStyles:
    'background does not remove the other background* styles any more. Delete those that had no effect.',
  urlCase:
    'A url() keeps its capitals now. It was made lowercase before, so check the name of the file or the id.',
  lineHeight:
    "A number in lineHeight is a ratio now, as in CSS. Before, it was in pixels: write '20px' in place of 20.",
  keyframesString:
    "The steps of keyframes are objects now: '50%': { opacity: 0.4 }, not '50%': 'opacity: 0.4'.",
  propertyName:
    'A CSS property is named $name now, or #name for a color. Another name does nothing.',
  handlerTuple:
    'A style handler is a function now, or defineHandler(names, fn) for several names. A list is an error.',
  backgroundHandler:
    "A handler for fill, image or a background* style replaces only the names it lists, and no longer all of them. List the one it makes, and pass those it gives way to: defineHandler(['fill'], fn, { reads: styleHandlers.fill.reads }).",
  presetName:
    'No preset can have the name of a modifier, and normal is one now, in any case. configure() throws an error. Tasty 3 never applied this preset: give it another name.',
  removedOption: 'These options are gone:',
  nextStatic:
    'Next.js puts the CSS of tastyStatic() on the pages that use it, and no public/tasty.css is written. Remove the option output, and delete that file, its line in .gitignore and any link to it. Import the files with rules for every page in the root layout. Start a path in url() from the root.',
};

/** Function → its options that are gone, with what to do. */
const REMOVED_OPTIONS = {
  computeStyles: {
    ssrCollector:
      'use runWithCollector(collector, () => computeStyles(styles)) from @tastyle/react/ssr',
    stableStyles: 'remove it, it only saved time',
  },
  configure: {
    colorSpace: 'remove it, it did nothing',
    devMode: 'remove it, it only counted for tastyDebug',
  },
  createInjector: {
    devMode: 'remove it, it only counted for tastyDebug',
    states: 'remove it, it did nothing',
  },
  filterBaseProps: { labelable: 'remove it, it did nothing' },
};

const KEYFRAME = /^(from|to|[\d.]+%)(\s*,\s*(from|to|[\d.]+%))*$/;
/** `opacity: 0.4`, but not a URL. */
const DECLARATION = /^\s*-{0,2}[a-z][\w-]*\s*:(?!\/\/)/i;
const PROPERTY_FUNCTION = /^(useProperty|property|isPropertyDefined)$/;
/** A name that Tasty 3 took for a property, next to `$name` and `#name`. */
const PROPERTY_NAME = /^(--)?([a-z_][\w-]*)$/i;
/** The styles that had one handler together in Tasty 3. */
const BACKGROUND_STYLE = /^(fill|image|background([A-Z]\w*)?)$/;
/** The modifiers of `preset`. Tasty 3 took the others in lower case for one too. */
const PRESET_MODIFIER = /^(strong|bold|italic|icon|tight|normal)$/i;
/** An address with capitals. Data in a URL names no file. */
const URL_CASE = /url\((?!\s*["']?data:)[^)]*[A-Z]/;

/**
 * A visitor for `walk()`. It takes the same as the one in `state-keys.mjs`.
 * Keyframes, properties and handlers often have a file of their own that does
 * not import Tasty, so it reads all files of a package that uses Tasty.
 */
export function createLegacyVisitor(
  { text, names, inTasty },
  { edits, notes },
) {
  const note = (kind, node, detail) =>
    notes.push({ kind, start: node.start, node, detail });

  /** `tastyDebug` in an import, that import, and the statements next to it. */
  let debugName;
  let debugImport;
  let debugBody;
  /** Its `tastyDebug.install();`, and how many times it has the name. */
  const installs = [];
  let debugUses = 0;

  for (const { name, entry, node } of inTasty ? names.taken : []) {
    if (
      name === 'tastyDebug' &&
      node.type === 'ImportSpecifier' &&
      !debugName
    ) {
      debugName = node;
    } else {
      noteRemoved(node, name, entry);
    }
    if (name === 'withTastyZero') note('nextStatic', node);
  }

  /** The call of a Tasty function that has the node inside its arguments. */
  const callOf = (name, parents) =>
    parents.findLast(
      (parent) =>
        parent.type === 'CallExpression' &&
        names.tastyName(parent.callee) === name,
    );
  const isInCallOf = (name, parents) => Boolean(callOf(name, parents));

  function noteRemoved(node, name, entry) {
    const replacement = replacementOf(name, entry);
    if (replacement) note('removedExport', node, `${name}: ${replacement}`);
  }

  function readProperty(prop, parents) {
    const key = keyOf(prop);
    const value = unwrap(prop.value);
    if (key === 'fill' || key === 'backgroundColor') {
      for (const item of valuesIn(value)) {
        if (hasTwoColors(item)) note('twoColorFill', item);
      }
    }
    if (key === 'lineHeight' && !isInPresets(parents)) {
      for (const item of valuesIn(value)) {
        const isNumber = item.type === 'NumericLiteral' && item.value > 0;
        if (isNumber && names.isStyle(prop, parents)) {
          note('lineHeight', item);
        }
      }
    }
    for (const [name, options] of Object.entries(REMOVED_OPTIONS)) {
      if (Object.hasOwn(options, key) && isInCallOf(name, parents)) {
        readRemovedOption(prop, parents, callOf(name, parents), options[key]);
      }
    }
    readRegistry(key, value, parents);
  }

  function readRemovedOption(prop, parents, call, advice) {
    const key = keyOf(prop);
    if (key === 'devMode') {
      // That of the compiler is still there: it adds comments to the CSS.
      if (names.entryOf(call.callee) === '@tenphi/tasty/zero') return;
      const object = parents.at(-1);
      const edit =
        object === unwrap(call.arguments[0]) &&
        removalIn(text, prop, object.properties);
      if (edit) {
        edits.push(edit);
        return;
      }
    }
    note('removedOption', prop, `${key}: ${advice}`);
  }

  function readDebug(node, parents) {
    const { name } = debugName.local;
    if (node.type === 'ImportDeclaration') {
      if (!node.specifiers.includes(debugName)) return;
      debugImport = node;
      debugBody = parents.at(-1).body;
    } else if (node.type === 'ExpressionStatement') {
      const { callee } = node.expression;
      const isInstall =
        callee?.object?.name === name && lastName(callee) === 'install';
      if (isInstall && parents.at(-1).type === 'Program') installs.push(node);
    } else if (node.type === 'Identifier' && node.name === name) {
      if (!parents.includes(debugName)) debugUses++;
    }
  }

  /** `install()` alone only made the tools ready for the console, so it goes. */
  function finish() {
    if (!debugName) return;
    const { specifiers } = debugImport;
    const isShared = specifiers.length > 1;
    const lines = isShared ? installs : [...installs, debugImport];
    const edit = isShared && removalIn(text, debugName, specifiers);
    if (
      installs.length === 0 ||
      installs.length < debugUses ||
      // A file with nothing else has to go too, with what imports it.
      debugBody.length === lines.length ||
      (isShared && !edit) ||
      !lines.every((line) => hasOwnLines(text, line)) ||
      lines.some(isBeforeJoiner)
    ) {
      noteRemoved(debugName, 'tastyDebug');
      return;
    }
    for (const { start, end } of lines) {
      const next = text.indexOf('\n', end) + 1 || text.length;
      edits.push({ start, end: next, text: '' });
    }
    if (edit) edits.push(edit);
  }

  /** Without the line, `(run)()` below it would continue the statement above. */
  function isBeforeJoiner(line) {
    const next = debugBody[debugBody.indexOf(line) + 1];
    return /^[([`/<+-]/.test(text.slice(next?.start ?? text.length));
  }

  /** In a preset, a number in `lineHeight` was a ratio in Tasty 3 too. */
  const isInPresets = (parents) =>
    isInCallOf('generateTypographyTokens', parents) ||
    parents.some((parent) =>
      /presets$/i.test(keyOf(parent) ?? parent.id?.name),
    );

  /**
   * `properties`, `handlers` and `presets`, as an option of `configure()` or a
   * variable.
   */
  function readRegistry(key, value, parents) {
    if (value?.type !== 'ObjectExpression') return;
    if (/presets$/i.test(key)) value.properties.forEach(readPreset);
    if (key === 'handlers') value.properties.forEach(readHandler);
    if (key === '@property' || key === 'properties') {
      // `properties` is a common name. `--size` in it is a sign, `size` is none.
      const isTastys = key === '@property' || isInCallOf('configure', parents);
      for (const entry of value.properties) {
        const name = keyOf(entry);
        if (isTastys || name?.startsWith('--')) readPropertyName(entry, name);
      }
    }
  }

  function readPreset(entry) {
    const fields = unwrap(entry.value)?.properties?.map(keyOf) ?? [];
    const isPreset = fields.some((key) => /^(font|line)[A-Z]/.test(key));
    if (isPreset && PRESET_MODIFIER.test(keyOf(entry))) {
      note('presetName', entry);
    }
  }

  /** `name: fn`, `name(…) {…}`, `name: defineHandler(names, fn)` or `name: [names, fn]`. */
  function readHandler(entry) {
    const value = unwrap(entry.value);
    const isList = isTuple(value);
    if (isList) note('handlerTuple', entry);

    const isDefined =
      value?.type === 'CallExpression' &&
      lastName(value.callee) === 'defineHandler';
    // Another library can have a handler for `image`, but no such call or list.
    if (!isList && !isDefined && names.taken.length === 0) return;
    const [list, , options] = isList
      ? value.elements
      : isDefined
        ? value.arguments
        : [];
    const handled =
      list?.type === 'ArrayExpression'
        ? list.elements.map(textOf)
        : [textOf(list) ?? keyOf(entry)];
    if (
      handled.some((name) => BACKGROUND_STYLE.test(name)) &&
      !(options && handled.length === 1)
    ) {
      note('backgroundHandler', entry);
    }
  }

  function readPropertyName(node, name) {
    const [, , bare] = PROPERTY_NAME.exec(name ?? '') ?? [];
    if (!bare) return;
    const token = bare.endsWith('-color')
      ? `#${bare.slice(0, -'-color'.length)}`
      : `$${bare}`;
    note('propertyName', node, `${name} is ${token}`);
  }

  function readObject(object, parents) {
    const steps = object.properties;
    if (steps.every((step) => KEYFRAME.test(keyOf(step)))) {
      const text = steps.find(({ value }) => DECLARATION.test(textOf(value)));
      if (text) note('keyframesString', text);
      return;
    }
    const background = steps.find((prop) => keyOf(prop) === 'background');
    const others = steps
      .map(keyOf)
      .filter((key) => /^background[A-Z]/.test(key ?? ''));
    if (
      background &&
      others.length > 0 &&
      !/^(Null|Boolean)Literal$/.test(background.value?.type) &&
      names.isInStyles(object, parents)
    ) {
      note('backgroundStyles', background, `background, ${others.join(', ')}`);
    }
  }

  /** The src of a font keeps its case in Tasty 3, and so does a text of CSS. */
  function readUrl(node, parents) {
    const holder = parents.findLast(({ type }) =>
      /^(ObjectProperty|JSXAttribute)$/.test(type),
    );
    if (holder && keyOf(holder) !== 'src' && names.isInStyles(node, parents)) {
      note('urlCase', node);
    }
  }

  function visit(node, parents) {
    if (!inTasty) return;
    if (debugName) readDebug(node, parents);
    if (node.type === 'ObjectProperty' || node.type === 'JSXAttribute') {
      readProperty(node, parents);
    } else if (node.type === 'VariableDeclarator') {
      readRegistry(node.id.name, unwrap(node.init), parents);
    } else if (/MemberExpression$/.test(node.type)) {
      // Tasty.strToRgb, after `import * as Tasty`. Or window.tastyDebug
      const name = lastName(node);
      if (names.isNamespace(node.object.name) || name === 'tastyDebug') {
        noteRemoved(node, name);
      }
    } else if (node.type === 'ObjectExpression') {
      readObject(node, parents);
    } else if (
      node.type === 'NewExpression' &&
      names.tastyName(node.callee) === 'StyleInjector'
    ) {
      // The type has the same name in Tasty 4, so an import says nothing.
      note('removedExport', node, 'new StyleInjector(): use createInjector()');
    } else if (
      node.type === 'CallExpression' &&
      names.tastyName(node.callee) === 'generateTypographyTokens'
    ) {
      readRegistry('presets', unwrap(node.arguments[0]), parents);
    } else if (
      node.type === 'CallExpression' &&
      PROPERTY_FUNCTION.test(lastName(node.callee)) &&
      names.tastyName(node.callee)
    ) {
      const name = unwrap(node.arguments[0]);
      // `${name}` can have the $ or not.
      if (name?.quasis?.[0].value.cooked !== '') {
        readPropertyName(name, textOf(name));
      }
    } else if (
      /^(String|Template)Literal$/.test(node.type) &&
      URL_CASE.test(textOf(node))
    ) {
      readUrl(node, parents);
    }
  }

  return { visit, finish };
}

/**
 * The edit that removes one of a list in braces. Null when a comment is next to
 * it, which can be about another one of the list.
 */
function removalIn(text, node, list) {
  const index = list.indexOf(node);
  const start = list[index - 1]?.end ?? text.lastIndexOf('{', node.start) + 1;
  const end = list[index + 1]?.start ?? text.indexOf('}', node.end);
  const around = text.slice(start, node.start) + text.slice(node.end, end);
  if (/[^\s,]/.test(around)) return null;
  return list.length > 1 ? removalOf(node, list) : { start, end, text: '' };
}

/** Whether nothing else is on the lines of a statement, and no comment above. */
function hasOwnLines(text, { start, end }) {
  const [above = '', indent] = text.slice(0, start).split('\n').slice(-2);
  return (
    (indent ?? above) === '' &&
    !/^\s*\/\/|\*\/\s*$/.test(above) &&
    /^[ \t]*(\r?\n|$)/.test(text.slice(end))
  );
}

/** `['a', fn]` or `[['a', 'b'], fn]`, and not a list of functions. */
function isTuple(node) {
  return (
    node?.type === 'ArrayExpression' &&
    (node.elements[0]?.type === 'ArrayExpression' ||
      textOf(node.elements[0]) !== null)
  );
}

/**
 * `#a #b` and `#a 4%, #b`, but not `#a+#b.04` or `color-mix(in oklab, #a, #b)`,
 * and not `Choose a color`, the label of a field.
 */
function hasTwoColors(node) {
  const value = textOf(node);
  if (value === null) return false;
  if (node.type === 'StringLiteral' && !/[#$]|\w\(/.test(value)) return false;
  let flat = value.replace('!important', '');
  while (/\([^()]*\)/.test(flat)) flat = flat.replace(/\([^()]*\)/g, '');
  return (
    flat
      .replace(/\s*\+\s*/g, '+')
      .trim()
      .split(/[\s,]+/).length > 1
  );
}
