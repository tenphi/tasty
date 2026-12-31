/**
 * `tastyle migrate`: moves the code of an app or a library from Tasty 3 to 4.
 *
 * It runs on code of Tasty 3 only. `_` is valid in both versions and means
 * different things, so a second run would turn every default into a floor.
 * That is why it refuses what looks like Tasty 4, and why it needs git.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, posix, relative, resolve } from 'node:path';
import { fail, messageOf, parseArgs } from './cli.mjs';
import { TOOL, V3_PACKAGE, V3_SETTING } from './migrate/entries.mjs';
import {
  hasCatalog,
  leaveCatalog,
  migrateCatalogs,
  migrateManifest,
  readNeeds,
} from './migrate/manifest.mjs';
import {
  isPublished,
  lineAt,
  readGroups,
  readPackages,
} from './migrate/packages.mjs';
import { openProject, ProjectError, readText } from './migrate/project.mjs';
import { formatReport } from './migrate/report.mjs';
import { hasCode } from './migrate/syntax.mjs';

const USAGE = `Usage: tastyle migrate [<folder>] [--dry-run] [--force]

Moves the code in a folder (default: the current one) from Tasty 3 to Tasty 4.
The folder is a whole package, or a repository with several. Run it before you
install Tasty 4, and on a UI library together with the apps that pass styles to
it.

It renames the state keys (_ to __, then '' to _) and the packages: in imports,
package.json, the catalogs of a workspace, tasty.config and the configs of other
tools. It adds parentheses to a state such as a | b & c, which has another order
now, and rewrites the styles that Tasty 4 reads in another way, so that the CSS
stays. Then it lists, with file and line, what it leaves to you. It reads the
files that git does not ignore, changes only the characters that have to change,
and does not install anything.

--dry-run      print the report and change nothing
--force        run although there are uncommitted changes, nothing is installed,
               the folder is a part of a package, or the code looks like Tasty 4
               already

Exits with 0 when it ran, also when it leaves places to you, with 2 when it
refused and changed nothing, and with 1 when it could not write a file.`;

const { values: options, positional } = parseArgs(process.argv.slice(2), {
  flags: ['dry-run', 'force'],
});
if (options.help) {
  console.log(USAGE);
  process.exit();
}
if (positional.length > 1) fail('it takes one folder');

const { version } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
);
const project = open(positional[0] ?? '.');
const { texts, unread } = readTexts();
const packages = readPackages(project);
const groups = readGroups(texts, packages);
if (!options.force) refuse();

const active = groups.filter(
  ({ inTasty, reasons }) => inTasty && (options.force || reasons.length === 0),
);
// A package that does not know Tasty can have a map for it too, or the lint
// config that another package extends.
const others = groups.flatMap(({ inTasty, files }) =>
  active.length > 0 && !inTasty ? [...files] : [],
);
const changed = rewrite();
if (!options['dry-run']) write();
console.log(formatReport(collect()));

function open(folder) {
  try {
    return openProject(resolve(folder));
  } catch (error) {
    if (error instanceof ProjectError) fail(error.message);
    throw error;
  }
}

function readTexts() {
  const texts = new Map();
  const unread = [];
  for (const path of project.paths) {
    const text = readText(join(project.root, path));
    if (text !== null) texts.set(path, text);
    else if (hasCode(path)) unread.push({ path, reason: 'not UTF-8' });
  }
  for (const path of project.large) {
    if (hasCode(path)) unread.push({ path, reason: 'more than 2 MB' });
  }
  return { texts, unread };
}

/** Stops here when a run would do harm, with every reason at once. */
function refuse() {
  const isVersion4 = ({ reasons }) => reasons.length > 0;
  const reasons = [];
  const outside = groups.find(
    ({ inTasty, owner }) =>
      inTasty &&
      packages.manifests.has(owner) &&
      !texts.has(posix.join(owner, 'package.json')),
  );
  if (outside) {
    const folder = relative('.', join(project.root, outside.owner)) || '.';
    reasons.push(
      `This is a part of a package, and its package.json has to change too. Run it on the whole package: tastyle migrate ${folder}`,
    );
  }
  if (
    groups.some(isVersion4) &&
    !groups.some((group) => group.inTasty && !isVersion4(group))
  ) {
    reasons.push(
      'This code looks like Tasty 4 already, where _ is the default. Another run would make a floor of it:',
      ...groups.flatMap(({ folder, reasons }) =>
        reasons.map((reason) => `  ${folder}: ${reason}`),
      ),
      "If only a part of it has moved, rename the '' that are left to _ by hand. The lint rule tasty/valid-state-key finds them. No rule finds a state such as 'a | b & c', which is '(a | b) & c' now.",
    );
  }
  if (packages.isUninstalled()) {
    reasons.push(
      [...packages.manifests.keys()].some((dir) => hasFile(dir, '.pnp.cjs'))
        ? "This project uses Yarn Plug'n'Play, and only Yarn can read its dependencies. Run it with yarn dlx tastyle migrate."
        : 'The dependencies are not installed, so it cannot tell which of them are built on Tasty. Install them first, still with Tasty 3.',
    );
  }
  const { uncommitted } = project;
  if (uncommitted.length > 0 && !options['dry-run']) {
    const names = uncommitted.slice(0, 5).join(', ');
    const rest =
      uncommitted.length > 5 ? ` and ${uncommitted.length - 5} more` : '';
    reasons.push(
      `There are uncommitted changes: ${names}${rest}. Commit them first, so that you can review and undo what this command changes.`,
    );
  }
  if (reasons.length > 0) {
    fail(
      `nothing was changed.\n${reasons.join('\n')}\nTo run it anyway, add --force.`,
    );
  }
}

/** The new text of every file that changes. */
function rewrite() {
  const changed = new Map();
  const mustListCore = needsCore();

  const byOwner = Map.groupBy(active, ({ owner }) => owner);
  const needs = new Map(
    [...byOwner].map(([owner, groups]) => {
      const files = groups.flatMap(({ files }) => [...files]);
      return [owner, readNeeds(files, mustListCore)];
    }),
  );
  const allPackages = [
    ...new Set(
      [...needs.values()].flatMap(({ packages, usesTool }) =>
        usesTool ? [...packages, TOOL] : packages,
      ),
    ),
  ].sort();

  // A catalog outside of the folder does not get the new packages.
  const isInCatalog = [...texts].some(hasCatalog);

  for (const { folder, files } of active) {
    for (const [path, file] of files) {
      const text = texts.get(path);
      let newText = file.text;
      if (basename(path) === 'package.json') {
        const own = needs.get(folder) ?? { packages: allPackages };
        try {
          newText = migrateManifest(
            isInCatalog ? text : leaveCatalog(text),
            own,
            allPackages,
            version,
          );
        } catch ({ message }) {
          unread.push({ path, reason: message });
          continue;
        }
      }
      if (newText !== text) changed.set(path, newText);
    }
  }
  for (const [path, { text }] of others) {
    if (text !== texts.get(path)) changed.set(path, text);
  }

  // The catalogs come last: an entry stays when a package.json still needs it.
  const manifests = [...texts.keys()]
    .filter((path) => basename(path) === 'package.json')
    .map((path) => changed.get(path) ?? texts.get(path));
  for (const path of active.flatMap(({ files }) => [...files.keys()])) {
    if (!/^(pnpm-workspace\.yaml|\.yarnrc\.yml)$/.test(basename(path)))
      continue;
    const text = texts.get(path);
    const newText = migrateCatalogs(text, allPackages, version, manifests);
    if (newText !== text) changed.set(path, newText);
  }
  return changed;
}

/**
 * Whether TypeScript finds `@tastyle/core` only when the project lists it: it
 * looks next to the link of pnpm to `@tastyle/react`, and not behind it.
 */
function needsCore() {
  return (
    packageManager() === 'pnpm' &&
    [...texts].some(
      ([path, text]) =>
        /(^|\/)[^/]*tsconfig[^/]*\.json$/.test(path) &&
        /"preserveSymlinks"\s*:\s*true/.test(text),
    )
  );
}

function write() {
  for (const [path, text] of changed) {
    try {
      writeFileSync(join(project.root, path), text);
    } catch (error) {
      fail(
        `${messageOf(error)}\nSome files are changed already. Undo that with git checkout, and run it again.`,
        1,
      );
    }
  }
}

/** What the report says. */
function collect() {
  const files = active.flatMap((group) => [...group.files]);
  const placesOf = (files, list, test = () => true) =>
    files.flatMap(([path, file]) =>
      file[list].filter(test).map((item) => placeOf(path, item)),
    );
  const unique = (items) => [
    ...new Map(items.map((item) => [item.name, item])).values(),
  ];

  const errorIn = (path) => {
    const { error } = files.find(([other]) => other === path)[1];
    const line = error && lineAt(texts.get(path), error.start);
    return error && `line ${line}: ${error.message}`;
  };
  const keyNames = new Set(files.flatMap(([, file]) => [...file.keyNames]));
  const recipes = new Map(files.flatMap(([, file]) => [...file.recipes]));
  const libraries = unique(active.flatMap((group) => group.libraries)).filter(
    ({ isV3, isHere }) => isV3 && !isHere,
  );
  const isPassed = ({ library }) =>
    libraries.some(({ name }) => name === library);

  return {
    isDryRun: Boolean(options['dry-run']),
    files: changed.size,
    hasNames: [...changed.keys()].some((path) =>
      V3_PACKAGE.test(texts.get(path)),
    ),
    defaults: placesOf(files, 'keys', ({ key }) => key === '').length,
    floors: placesOf(files, 'keys', ({ key }) => key === '_'),
    unsure: placesOf(
      files,
      'keys',
      ({ key, isUnsure }) => key === '' && isUnsure,
    ),
    mixed: placesOf(files, 'mixed'),
    notes: [
      ...placesOf([...files, ...others], 'notes'),
      ...placesOf(files, 'constants', ({ name }) => keyNames.has(name)),
      ...placesOf(files, 'recipeLists', ({ lists }) =>
        lists.some((list) => extendsEarlier(list, recipes)),
      ),
    ],
    styles: files.reduce((sum, [, file]) => sum + file.styles, 0),
    libraries,
    passed: placesOf(files, 'keys', isPassed),
    harnessConfigs:
      libraries.length > 0
        ? [...texts.keys()].filter(
            (path) => basename(path) === 'harnesspm.json',
          )
        : [],
    published: active
      .map(({ folder }) => ({
        folder,
        json: packages.manifests.get(folder)?.json,
      }))
      .filter(({ json }) => isPublished(json))
      .map(({ folder, json }) => ({ folder, name: json.name })),
    outdated: unique(
      active.flatMap(({ folder }) => packages.outdatedOf(folder)),
    ),
    skipped: groups.filter((group) => !active.includes(group) && group.inTasty),
    unread: [
      ...unread,
      ...files.flatMap(([path, { failure }]) =>
        failure
          ? [{ path, reason: `skipped by an error: ${messageOf(failure)}` }]
          : [],
      ),
      ...linesOf(files, linesIn('unread')).map((item) => ({
        ...item,
        reason: errorIn(item.path),
      })),
    ],
    repositories: project.repositories,
    generated: [...changed.keys()].filter((path) =>
      /@generated|DO NOT EDIT/i.test(texts.get(path).slice(0, 1000)),
    ),
    leftovers: linesOf(files, (path) => {
      const lines = (changed.get(path) ?? texts.get(path)).split('\n');
      return lines.flatMap((line, i) =>
        V3_PACKAGE.test(line) || V3_SETTING.test(line) ? [i + 1] : [],
      );
    }),
    samples: linesOf(files, linesIn('samples')),
    command: `${packageManager()} install`,
  };
}

/**
 * Where something is, with its code as it was, in one line. For a key of a map,
 * that is the name of the map and then the key: `padding: { _: '1x', …`.
 */
function placeOf(path, { start, kind, isFixed, detail, node, object }) {
  const text = texts.get(path);
  const endOfLine = `${text}\n`.indexOf('\n', node.end);
  let code = text.slice(node.start, endOfLine);
  if (object) {
    const isFirst = text.slice(object.start + 1, start).trim() === '';
    const name = text.slice(node.start, object.start);
    code = `${name}{ ${isFirst ? '' : '… '}${text.slice(start, endOfLine)}`;
  }
  return {
    path,
    line: lineAt(text, start),
    kind,
    isFixed,
    detail: detail ? inOneLine(detail) : inOneLine(code).slice(0, 80),
  };
}

function inOneLine(text) {
  return text.replace(/\s+/g, ' ').trim();
}

/** Whether a recipe extends a state map of one that comes before it. */
function extendsEarlier(names, recipes) {
  return names.some((name, i) =>
    recipes
      .get(name)
      ?.extended.some((style) =>
        names
          .slice(0, i)
          .some((other) => recipes.get(other)?.styles.includes(style)),
      ),
  );
}

/** The files with the lines that `read` finds in them. */
function linesOf(files, read) {
  return files.flatMap(([path, file]) => {
    const lines = [...new Set(read(path, file))];
    return lines.length > 0 ? [{ path, lines }] : [];
  });
}

/** Reads the lines of a list of offsets, for `linesOf()`. */
function linesIn(list) {
  return (path, file) =>
    file[list].map((start) => lineAt(texts.get(path), start));
}

function hasFile(folder, name) {
  return existsSync(join(project.root, folder, name));
}

/**
 * By the lock file of the packages that changed, which can be in a folder of
 * the repository. An example in a monorepo can have its own, deeper one.
 */
function packageManager() {
  const names = {
    'pnpm-lock.yaml': 'pnpm',
    'yarn.lock': 'yarn',
    'bun.lock': 'bun',
    'bun.lockb': 'bun',
    'package-lock.json': 'npm',
  };
  const lockIn = (folder) =>
    Object.keys(names).find((file) => hasFile(folder, file));
  const depth = (folder) => (folder === '.' ? 0 : folder.split('/').length);

  const [folder] = active
    .flatMap(({ folder }) => {
      const around = packages.around(posix.join(folder, 'package.json'));
      return around.find(lockIn) ?? [];
    })
    .sort((a, b) => depth(a) - depth(b));
  return folder === undefined ? 'npm' : names[lockIn(folder)];
}
