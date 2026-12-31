/**
 * Rewrites one file from Tasty 3 to Tasty 4: the names of the packages, the
 * state keys and some styles. It changes only the characters that mean something
 * else in v4, so the formatting of the file stays. What it can't change, it
 * reports.
 */
import { findEntries, isTasty, TOOL, V3_TOOL } from './entries.mjs';
import { createLegacyVisitor } from './legacy.mjs';
import { createLintConfigVisitor } from './lint-config.mjs';
import { readNames } from './names.mjs';
import {
  createOperatorVisitor,
  readState,
  readStateNames,
} from './operators.mjs';
import { REMOVED_NAME } from './removed-exports.mjs';
import { createStateKeyVisitor } from './state-keys.mjs';
import { createStyleVisitor, readElements } from './styles.mjs';
import { hasCode, readTrees, walk } from './syntax.mjs';

/** What the visitors look for. A file without any of it is not parsed. */
const HAS_WORK =
  /(['"`])(?:(?!\1)[^\\]|\\.)*?(?<!&)&(?!&)|\}\s*[|^,]|[|^,]\s*\$\{|''|""|``|\b__?\b|fill|background|url\(|handlers|[pP]resets\b|propert(y|ies)\b|@tenphi\/tasty|@tastyle\/|(from|to|%)['"]?\s*:|\b(key|state|stateKey)\s*(\?|&&|\|\|)/;
/** Names that say that code holds styles, for what is wrong only in styles. */
const HAS_STYLES = /styles|\wstyle\b|recipes|@\(\s*\$/i;
/** An import of the engine of Tasty 4. Its ESLint plugin can come first. */
const V4_IMPORT =
  /(?<=\b(from|import|require\()\s*)['"]@tastyle\/(?!eslint-plugin)/g;
/** Styles in a file of another kind: a template for new files, or a rule for agents. */
const USES_TASTY = /@tenphi\/tasty|\btasty(Static)?\(/;
/** `'':` and `_:` as text. Not the end of `a ? '' : b` or `class="" :id="b"`. */
const STATE_KEY =
  /(?<!\?\s*|case\s+|[\w='"\\])(?:''|"")\s*:(?!:)|(?<![\w$.'"])(['"]?)_\1\s*:/g;
/** `'a | b & c':` as text. */
const MIXED_KEY = /(['"])([^'"&\n]*&[^'"\n]*)\1\s*:(?!:)/g;
/** The key alone in a sentence: `''`. With `null` next to it, it is a value. */
const QUOTED_KEY =
  /(?<!`(?:undefined|null|false)`.*)`(''|"")`(?!.*`(?:undefined|null|false)`)/g;

/**
 * @param {string} text
 * @param {string} path From the root of the repository.
 * @param {object} project
 * @param {boolean} project.inTasty Whether the package of the file uses Tasty.
 * @param {Set<string>} project.libraries Packages that are built on Tasty.
 * @param {Set<string>} project.lintConfigs See `findLintConfigs()`.
 * @param {Map} [project.states] See `readStateNames()`.
 * @param {Set<string>} [project.elements] See `readElements()`.
 * @returns The new text, and what the report needs, with offsets into the old
 *   text:
 *   - `entries`: the entries of Tasty 4 that its code imports, without the
 *     ESLint plugin
 *   - `usesTool`: whether it uses the command line, the documentation or the
 *     harness of Tasty
 *   - `v4Import`: where it imports Tasty 4 already, or -1
 *   - `keys`: the reserved keys of its state maps, as they were
 *   - `mixed`: the states that got parentheses
 *   - `notes`: what a person has to do
 *   - `styles`: how many values and names of styles it changed
 *   - `keyNames` and `constants`: see `createStateKeyVisitor()`
 *   - `recipes` and `recipeLists`: see `createStyleVisitor()`
 *   - `samples`: state keys and removed names in a comment, a string or a guide
 *   - `unread`: state keys in code that is not read, such as that of Vue
 *   - `error`: why that code can't be read, when it has an error
 */
export function migrateSource(text, path, project) {
  const { inTasty, libraries, lintConfigs } = project;
  const { states = readStateNames([text]), elements = readElements([text]) } =
    project;
  const out = {
    edits: [],
    keys: [],
    mixed: [],
    notes: [],
    styles: 0,
    keyNames: new Set(),
    constants: [],
    recipes: new Map(),
    recipeLists: [],
  };
  const isConfig = lintConfigs.has(path);
  const hasWork =
    HAS_WORK.test(text) ||
    (inTasty &&
      (HAS_STYLES.test(text) ||
        [...libraries].some((name) => text.includes(name)))) ||
    text.search(REMOVED_NAME) !== -1;
  const code =
    isConfig || (hasCode(path) && hasWork) ? [...readTrees(text, path)] : [];
  const blockAt = (offset) =>
    code.find(({ start, end }) => start <= offset && offset < end);

  const isImport = (offset) => isInCode(text, path, offset, blockAt(offset));
  const v4Import = [...text.matchAll(V4_IMPORT)].find(({ index }) =>
    isImport(index),
  );

  const entries = [];
  let usesTool = V3_TOOL.test(text);
  for (const { start, end, entry, quote } of findEntries(text, path)) {
    out.edits.push({ start, end, text: entry });
    usesTool ||= entry === TOOL;
    if (quote !== '`' && isTasty(entry) && isImport(start)) {
      entries.push(entry);
    }
  }

  const trees = code.flatMap(({ tree }) => tree ?? []);
  const names = readNames(trees, libraries);
  const file = { text, path, names, inTasty };
  const stateKeys = createStateKeyVisitor(file, out);
  const operators = createOperatorVisitor(file, states, out);
  const styles = createStyleVisitor(file, elements, out);
  const legacy = createLegacyVisitor(file, out);
  const visitConfig = isConfig && createLintConfigVisitor(text, out);
  const texts = [];
  for (const tree of trees) {
    walk(tree, (node, parents) => {
      stateKeys.visit(node, parents);
      operators.visit(node, parents);
      styles.visit(node, parents);
      legacy.visit(node, parents);
      if (visitConfig) visitConfig(node, parents);
      if (isText(node)) texts.push(node);
    });
  }
  stateKeys.finish();
  operators.finish();
  styles.finish();
  legacy.finish();

  const isIn = (nodes, index) =>
    nodes.some((node) => node.start <= index && index < node.end);
  // The start of a string is the key itself, which is changed by now.
  const isShown = (index) =>
    texts.some(
      ({ type, start, end }) =>
        (type === 'StringLiteral' ? start < index : start <= index) &&
        index < end,
    );
  const samples = [];
  const unread = [];
  const hasKeys = isRead(path) || USES_TASTY.test(text);
  for (const index of hasKeys ? findStateKeys(text) : []) {
    const block = blockAt(index);
    if (block?.tree) {
      if (isShown(index)) samples.push(index);
    } else if (block?.isSnippet || isProse(text, path, index)) {
      // A sample in a guide is often not valid code.
      samples.push(index);
    } else {
      unread.push(index);
    }
  }
  if (inTasty && hasCode(path)) {
    const isGuide = /\.mdx?$/.test(path);
    // Those that a guide imports have a note.
    const imports = names.taken.map(({ node }) => node);
    const found = [
      ...text.matchAll(REMOVED_NAME),
      // A guide on something else has empty strings too.
      ...(/tasty/i.test(text) ? text.matchAll(QUOTED_KEY) : []),
    ];
    for (const { index } of found) {
      if (isGuide ? !isIn(imports, index) : isIn(texts, index)) {
        samples.push(index);
      }
    }
  }

  return {
    text: applyEdits(text, out.edits),
    entries,
    usesTool,
    v4Import: v4Import?.index ?? -1,
    keys: out.keys,
    mixed: out.mixed.sort((a, b) => a.start - b.start),
    notes: out.notes.sort((a, b) => a.start - b.start),
    styles: out.styles,
    keyNames: out.keyNames,
    constants: out.constants,
    recipes: out.recipes,
    recipeLists: out.recipeLists,
    samples: samples.sort((a, b) => a - b),
    unread,
    error: code.find(({ error, isSnippet }) => error && !isSnippet)?.error,
  };
}

/** Where the text has a state key that means something else in Tasty 4. */
function findStateKeys(text) {
  const mixed = [...text.matchAll(MIXED_KEY)].filter(
    ([, , key]) => readState(key)?.groups.length > 0,
  );
  return [...text.matchAll(STATE_KEY), ...mixed]
    .map(({ index }) => index)
    .sort((a, b) => a - b);
}

/** Whether a node can show code: a comment or a text, and not a key itself. */
function isText({ type, value }) {
  return type === 'StringLiteral'
    ? value.length > 1
    : /^(Comment|TemplateElement$|JSXText$)/.test(type);
}

/** Files that can have styles, with those whose code this command cannot read. */
function isRead(path) {
  return hasCode(path) || /\.(vue|svelte|json)$/.test(path);
}

/** Whether a name of a package is in code, and not in a guide or a setting. */
function isInCode(text, path, start, block) {
  if (/\.md$/.test(path)) return false;
  if (path.endsWith('.json') || !isRead(path)) {
    // Babel imports the plugins that its config names, also in a package.json.
    return text.startsWith('@tenphi/tasty/babel-plugin', start);
  }
  if (!path.endsWith('.mdx')) return true;
  const line = text.slice(text.lastIndexOf('\n', start) + 1, start);
  return !block && /^(import|export|\})/.test(line);
}

/** Whether a state key outside of a tree is only shown, and not used. */
function isProse(text, path, index) {
  // A key in JSON has double quotes, and one in a text of it has not.
  if (path.endsWith('.json')) return text[index] !== '"';
  // MDX has JSX between its paragraphs, and code in backticks.
  const line = text.slice(text.lastIndexOf('\n', index) + 1, index);
  return (
    path.endsWith('.md') ||
    (path.endsWith('.mdx') && line.split('`').length % 2 === 0)
  );
}

function applyEdits(text, edits) {
  let result = '';
  let position = 0;
  // An insertion comes before a change at the same place, and what is in a part
  // that goes away has no place any more.
  edits.sort((a, b) => a.start - b.start || a.end - b.end);
  for (const edit of edits) {
    if (edit.start < position) continue;
    result += text.slice(position, edit.start) + edit.text;
    position = edit.end;
  }
  return result + text.slice(position);
}
