/**
 * Puts the packages of Tasty 4 in the place of those of Tasty 3 in a
 * package.json and in the catalogs of a workspace. It edits the text: writing
 * parsed JSON back would reformat the file.
 */
import { parseExpression } from '@babel/parser';
import {
  findEntries,
  packageOf,
  PLUGIN,
  TOOL,
  V3_PACKAGE,
} from './entries.mjs';
import { walk } from './syntax.mjs';

const ENGINE_V3 = '@tenphi/tasty';
const PLUGIN_V3 = '@tenphi/eslint-plugin-tasty';
/** Needed to build an app or a library, and not to run it. */
const COMPILER = '@tastyle/compiler';
/** The command of Tasty 3 in a script. */
const V3_COMMAND = /(?<![\w./@:-])tasty(?= (styles|config)\b)/g;

/**
 * Whether a package.json lists the engine of a version of Tasty. The ESLint
 * plugin does not count: an app of Tasty 4 can still have the old one.
 */
export function readVersions(text) {
  return {
    v3: /"@tenphi\/tasty"\s*:/.test(text),
    v4: /"@tastyle\/(?!eslint-plugin)[\w-]+"\s*:/.test(text),
  };
}

/**
 * What the code of a package needs in the place of `@tenphi/tasty`.
 *
 * @param {[string, ReturnType<import('./source.mjs').migrateSource>][]} files
 *   Each path with what `migrateSource()` returns.
 * @param {boolean} needsCore Whether a package with `@tastyle/react` has to list
 *   the engine too.
 * @returns `packages`, and `runsCompiler`: the compiler is needed without the
 *   `devDependencies` too. `usesTool`: so is the package with the command line,
 *   to develop.
 */
export function readNeeds(files, needsCore) {
  const packages = new Set();
  let runsCompiler = false;
  for (const [path, { text, entries }] of files) {
    for (const entry of entries) {
      const name = packageOf(entry);
      packages.add(name);
      // `next start` loads next.config, and the code that inject mode makes
      // imports the compiler.
      runsCompiler ||=
        name === COMPILER &&
        (/(^|\/)next\.config\.\w+$/.test(path) ||
          /\bmode['"]?\s*:\s*['"]inject['"]/.test(text));
    }
  }
  if (packages.size === 0) packages.add('@tastyle/react');
  if (needsCore && packages.has('@tastyle/react')) {
    packages.add('@tastyle/core');
  }
  return {
    packages: [...packages].sort(),
    runsCompiler,
    usesTool: files.some(([, { usesTool }]) => usesTool),
  };
}

/**
 * @param {string} text
 * @param {ReturnType<typeof readNeeds>} needs
 * @param {string[]} allPackages The packages that all of the code needs, for
 *   catalogs and overrides.
 * @param {string} version The version of Tasty 4.
 */
export function migrateManifest(text, needs, allPackages, version) {
  const { packages, runsCompiler, usesTool } = needs;
  let json = text.replace(/^\uFEFF/, ' ');
  const root = parseExpression(json);
  const rangeIn = (section) =>
    valueOf(valueOf(root, section), ENGINE_V3)?.value;
  const isListed = (section) => rangeIn(section) !== undefined;
  const range = ['dependencies', 'devDependencies', 'peerDependencies']
    .map(rangeIn)
    .find(Boolean);

  // The compiler goes into one list: `dependencies` when the app or the library
  // runs it, else the devDependencies of a library, whose users don't need it.
  const home = runsCompiler
    ? 'dependencies'
    : isListed('devDependencies') && 'devDependencies';
  const packagesIn = (section) =>
    home && section !== home
      ? packages.filter((name) => name !== COMPILER)
      : packages;
  const add = (section, name) => {
    const newer = newRange(name, range ?? '^3.0.0', version);
    json = addPackage(json, section, name, newer ?? `^${version}`);
  };
  if (runsCompiler && range && !isListed(home)) add(home, COMPILER);

  if (usesTool) add('devDependencies', TOOL);
  json = renameCommand(json);

  /** One object at a time, because an override can be inside of another. */
  function nextEdit() {
    let found;
    walk(parseExpression(json), (object, parents) => {
      if (found || object.type !== 'ObjectExpression') return;
      if (isForAnother(parents)) return;
      const section = parents.at(-1)?.key?.value;
      const isList =
        parents.length === 2 && /dependencies(meta)?$/i.test(section);
      const engine = isList ? packagesIn(section) : allPackages;
      const next = replaceKeys(json, object, engine, version);
      if (next && next.text !== json.slice(next.start, next.end)) found = next;
    });
    return found;
  }
  let edit;
  while ((edit = nextEdit())) json = replace(json, edit);

  // Names in lists and settings. A linter has them as prefixes of its rules.
  const linter = valueOf(parseExpression(json), 'eslintConfig');
  for (const { start, end, entry } of [
    ...findEntries(json, 'package.json'),
  ].reverse()) {
    const isKey = /^\s*:/.test(json.slice(end + 1));
    const isInLinter = linter?.start < start && end < linter?.end;
    if (isKey || isInLinter) continue;
    json = replace(json, { start, end, text: entry });
  }
  return text.startsWith('\uFEFF') ? `\uFEFF${json.slice(1)}` : json;
}

function replace(source, { start, end, text }) {
  return source.slice(0, start) + text + source.slice(end);
}

function valueOf(object, name) {
  return object?.properties?.find((prop) => prop.key.value === name)?.value;
}

/** `tasty config` in a script is `tastyle config` now. */
function renameCommand(json) {
  const scripts = valueOf(parseExpression(json), 'scripts')?.properties ?? [];
  for (const { value } of [...scripts].reverse()) {
    const { start, end } = value;
    const script = json.slice(start, end);
    // `npx -p @tenphi/tasty tasty config` is only listed.
    if (V3_PACKAGE.test(script)) continue;
    const text = script.replace(V3_COMMAND, TOOL);
    json = replace(json, { start, end, text });
  }
  return json;
}

/**
 * Whether an object says what one dependency gets, which can still need Tasty 3:
 * `"overrides": { "ui": { … } }`.
 */
function isForAnother(parents) {
  const names = parents.flatMap(({ key }) => key?.value ?? []);
  const at = names.findIndex((name) =>
    /^(overrides|packageExtensions)$/.test(name),
  );
  const name = at === -1 ? undefined : names[at + 1];
  return name !== undefined && name !== ENGINE_V3 && name !== PLUGIN_V3;
}

/** Adds a package to a list of dependencies, and the list when there is none. */
function addPackage(json, section, name, range) {
  const root = parseExpression(json);
  const list = valueOf(root, section);
  if (valueOf(list, name)) return json;
  const entry = `"${name}": "${range}"`;

  const first = list?.properties[0];
  if (first) {
    // Before the next name, or at the end.
    const next = list.properties.find(({ key }) => key.value > name);
    const at = next?.start ?? list.properties.at(-1).end;
    const separator = `,${json.slice(list.start + 1, first.start)}`;
    const text = next ? entry + separator : separator + entry;
    return replace(json, { start: at, end: at, text });
  }

  // Such as a line break and two spaces.
  const separator = json.slice(root.start + 1, root.properties[0].start);
  const indent = /[^\n]*$/.exec(separator)[0];
  const text = `{${separator}${indent}${entry}${separator}}`;
  if (list) return replace(json, { start: list.start, end: list.end, text });

  // `dependencies` first, and the others after it.
  const isFirst = section === 'dependencies';
  const lists = root.properties.filter(({ key }) =>
    /^dependencies$|Dependencies$/.test(key.value),
  );
  if (isFirst && lists.length > 0) {
    const [{ start }] = lists;
    return replace(json, {
      start,
      end: start,
      text: `"${section}": ${text},${separator}`,
    });
  }
  const { end } =
    lists.find(({ key }) => key.value === 'dependencies') ??
    root.properties.at(-1);
  return replace(json, {
    start: end,
    end,
    text: `,${separator}"${section}": ${text}`,
  });
}

/** The new text of an object whose keys name Tasty 3, in the order it had. */
function replaceKeys(text, object, engine, version) {
  const { properties } = object;
  const names = properties.map((prop) => prop.key.value);
  if (!names.some((name) => name === ENGINE_V3 || name === PLUGIN_V3)) return;

  const items = properties.flatMap((prop) => {
    const source = text.slice(prop.start, prop.end);
    const name = prop.key.value;
    const replaced = replacements(name, engine);
    if (!replaced) return [[name, source]];
    // One can be there already, when v4 was installed next to v3.
    const added = replaced.filter((added) => !names.includes(added));
    const colon = text.slice(prop.key.end, prop.value.start);
    const value = text.slice(prop.value.start, prop.value.end);
    const lines = added.map((added) => {
      const range = prop.value.value;
      if (typeof range !== 'string') return [added, value];
      const newer = newRange(added, range, version);
      return newer && [added, JSON.stringify(newer)];
    });
    if (lines.includes(null)) return [[name, source]];
    return lines.map(([added, value]) => [added, `"${added}"${colon}${value}`]);
  });
  if (String(names) === String([...names].sort())) {
    items.sort(([a], [b]) => (a < b ? -1 : 1));
  }

  if (items.length === 0) {
    return { start: object.start, end: object.end, text: '{}' };
  }

  const [first, second] = properties;
  const { start } = first;
  const { end } = properties.at(-1);
  const separator = second
    ? text.slice(first.end, second.start)
    : `,${text.slice(object.start + 1, start) || ' '}`;
  return { start, end, text: items.map(([, item]) => item).join(separator) };
}

/** The packages for one of Tasty 3. Undefined for another package. */
function replacements(name, engine) {
  if (name === ENGINE_V3) return engine;
  return name === PLUGIN_V3 ? [PLUGIN] : undefined;
}

/** Whether a file has a catalog of a workspace. Bun has it in package.json. */
export function hasCatalog([path, text]) {
  return (
    /(^|\/)(pnpm-workspace\.yaml|\.yarnrc\.yml|package\.json)$/.test(path) &&
    /(^|[\s{])(["']?)catalogs?\2\s*:/.test(text)
  );
}

/** Puts a version in the place of `catalog:`, for a package.json. */
export function leaveCatalog(text) {
  return text.replace(
    /("@tenphi\/(?:eslint-plugin-)?tasty"\s*:\s*)"catalog:[^"]*"/g,
    '$1"^3.0.0"',
  );
}

/**
 * Puts the new packages into `pnpm-workspace.yaml` or `.yarnrc.yml`: into
 * their catalogs, and into the overrides of pnpm.
 *
 * An old entry of a catalog stays while something refers to it, such as the
 * override for one dependency: `ui>@tenphi/tasty: 'catalog:'`.
 *
 * @param {string[]} manifests Every package.json, with the changes.
 */
export function migrateCatalogs(text, allPackages, version, manifests) {
  const line =
    /^([ \t]+)(["']?)(@tenphi\/(?:eslint-plugin-)?tasty)\2(\s*:\s*)(["']?)([^\s"'#]+)\5([ \t]*(?:#.*?)?\r?)$/gm;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const write = (isNeeded) =>
    text.replace(line, (source, indent, quote, name, colon, ...rest) => {
      const [valueQuote, range, end, offset] = rest;
      const [section, catalog = 'default'] = keysAround(text, offset, indent);
      if (!/^(catalogs?|overrides)$/.test(section)) return source;
      const lines = replacements(name, allPackages).map((added) => {
        const newer = newRange(added, range, version);
        const key = added === TOOL ? added : `${quote}${added}${quote}`;
        return (
          newer && `${indent}${key}${colon}${valueQuote}${newer}${valueQuote}`
        );
      });
      if (lines.includes(null)) return source;
      return isNeeded(`${name} ${catalog}`)
        ? [...lines, source].join(eol)
        : lines.join(eol) + end;
    });

  const reference =
    /(@tenphi\/(?:eslint-plugin-)?tasty)[^\s"':]*["']?\s*:\s*["']?catalog:([\w-]*)/g;
  const needed = new Set(
    [write(() => false), ...manifests].flatMap((text) =>
      [...text.matchAll(reference)].map(
        ([, name, catalog]) => `${name} ${catalog || 'default'}`,
      ),
    ),
  );
  return write((entry) => needed.has(entry));
}

/** The keys that a line of YAML is in, from the outside: `catalogs`, `lint`. */
function keysAround(text, offset, indent) {
  const keys = [];
  let { length } = indent;
  for (const line of text.slice(0, offset).split('\n').reverse()) {
    const [, space, key] = /^([ \t]*)["']?([\w-]+)["']?\s*:/.exec(line) ?? [];
    if (space?.length < length) {
      keys.unshift(key);
      length = space.length;
    }
  }
  return keys;
}

/**
 * The range for a v4 package in the place of one of v3: `3.27.1` → `4.0.0`,
 * `^3.8.0` and `>=3` → `^4.0.0`. Null for a range that points to a copy of v3,
 * such as `link:../tasty`.
 */
function newRange(name, range, version) {
  if (/^(catalog|workspace):|^(latest|\*)$/.test(range)) return range;
  if (!/^[\s^~<>=v]*\d/.test(range)) return null;
  // The packages of a snapshot fit only each other.
  if (version.startsWith('0.0.0-')) return version;
  if (name === PLUGIN) return `^${version.split('.')[0]}.0.0`;
  return /^[=v]?\d+\.\d+\.\d+(-\S+)?$/.test(range) ? version : `^${version}`;
}
