/**
 * The packages of a repository, and what each of them and the code in it say
 * about the version of Tasty they use.
 */
import { existsSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { resolvePackageDir } from '../config-files.mjs';
import { V3_PACKAGE } from './entries.mjs';
import { findLintConfigs } from './lint-config.mjs';
import { readVersions } from './manifest.mjs';
import { readStateNames } from './operators.mjs';
import { readText } from './project.mjs';
import { migrateSource } from './source.mjs';
import { readElements } from './styles.mjs';
import { hasCode } from './syntax.mjs';

/** The engine and the ESLint plugin, of both versions. */
const OWN_PACKAGE = /^@tenphi\/(eslint-plugin-)?tasty$|^@tastyle\//;

/** The oldest versions that work with Tasty 4. */
export const NEEDED = {
  '@tenphi/glaze': '3.6',
  '@types/react': '19.0',
  eslint: '9.0',
  next: '15.1',
  react: '19.0',
};

/**
 * The packages around the files of a project, by their folder. A folder is
 * written as git does, with `/` on Windows too: join it with `posix`.
 *
 * @param {{ root: string, paths: string[] }} project
 */
export function readPackages({ root, paths }) {
  /** Folder → its package.json, as text and parsed. */
  const manifests = new Map();
  // Those above the folder count too, such as the root of a monorepo.
  const folders = new Set(paths.map((path) => dirname(path)));
  for (const folder of folders) {
    if (folder !== '.') folders.add(dirname(folder));
  }
  for (const folder of folders) {
    const file = join(root, folder, 'package.json');
    if (!existsSync(file)) continue;
    const text = readText(file) ?? '';
    manifests.set(folder, { text, json: parseManifest(text) });
  }
  const byName = new Map(
    [...manifests.values()].map(({ json }) => [json?.name, json]),
  );
  const found = new Map();

  /** The package.json of a dependency: in this repository, or installed. */
  function readDependency(name, folder) {
    if (byName.has(name)) return byName.get(name);
    const dir = resolvePackageDir(name, join(root, folder));
    if (!dir) return undefined;
    if (!found.has(dir)) {
      const file = join(dir, 'package.json');
      found.set(dir, parseManifest(existsSync(file) ? readText(file) : null));
    }
    return found.get(dir);
  }

  /** The folders around a file that have a package.json, the nearest first. */
  function around(path) {
    const result = [];
    for (let dir = dirname(path); ; dir = dirname(dir)) {
      if (manifests.has(dir)) result.push(dir);
      if (dir === '.') return result;
    }
  }

  /** The dependencies of a package that are built on Tasty themselves. */
  function librariesOf(folder) {
    return Object.keys(dependenciesOf(manifests.get(folder)?.json)).flatMap(
      (name) => {
        if (OWN_PACKAGE.test(name)) return [];
        const json = readDependency(name, folder);
        const own = Object.keys({
          ...json?.dependencies,
          ...json?.peerDependencies,
        });
        const isV3 = own.includes('@tenphi/tasty');
        return isV3 || own.some((dep) => dep.startsWith('@tastyle/'))
          ? [{ name, version: json.version, isV3, isHere: byName.has(name) }]
          : [];
      },
    );
  }

  /** The dependencies of a package that are too old for Tasty 4. */
  function outdatedOf(folder) {
    const ranges = dependenciesOf(manifests.get(folder)?.json);
    return Object.entries(NEEDED).flatMap(([name, needed]) => {
      if (!ranges[name]) return [];
      const version = readDependency(name, folder)?.version;
      return version && isOlder(version, needed)
        ? [{ name, version, needed }]
        : [];
    });
  }

  /**
   * Whether the packages have dependencies and none is installed. Which of them
   * are built on Tasty is not known then.
   */
  function isUninstalled() {
    const outside = [...manifests].flatMap(([folder, { json }]) =>
      Object.keys(dependenciesOf(json))
        .filter((name) => !OWN_PACKAGE.test(name) && !byName.has(name))
        .map((name) => ({ name, folder })),
    );
    return (
      outside.length > 0 &&
      !outside.some(({ name, folder }) => readDependency(name, folder))
    );
  }

  return { manifests, around, librariesOf, outdatedOf, isUninstalled };
}

function parseManifest(text) {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return undefined;
  }
}

function dependenciesOf(json) {
  return {
    ...json?.peerDependencies,
    ...json?.devDependencies,
    ...json?.dependencies,
  };
}

/** Not `main`: npm writes it for an app too. */
const PUBLISHED_FIELDS = [
  'exports',
  'files',
  'module',
  'peerDependencies',
  'publishConfig',
  'types',
  'typings',
];

/** Whether a package with Tasty has users of its own. */
export function isPublished(json) {
  const isListed = [json?.dependencies, json?.peerDependencies].some(
    (list) => list?.['@tenphi/tasty'],
  );
  return (
    isListed &&
    !json.private &&
    Boolean(json.name && json.version) &&
    PUBLISHED_FIELDS.some((field) => field in json)
  );
}

function isOlder(version, than) {
  const [major, minor] = version.split('.').map(Number);
  const [neededMajor, neededMinor] = than.split('.').map(Number);
  return major < neededMajor || (major === neededMajor && minor < neededMinor);
}

/**
 * The files of each package, migrated, with what they say about Tasty.
 *
 * @param {Map<string, string>} texts Path → text.
 * @param {ReturnType<typeof readPackages>} packages
 */
export function readGroups(texts, packages) {
  const byFolder = new Map();
  for (const path of texts.keys()) {
    const [folder = '.'] = packages.around(path);
    if (!byFolder.has(folder)) byFolder.set(folder, []);
    byFolder.get(folder).push(path);
  }
  // With --force. Then any package can have a library that is built on Tasty.
  const isUninstalled = packages.isUninstalled();
  const lintConfigs = findLintConfigs(
    texts,
    new Map(
      [...packages.manifests].flatMap(([folder, { json }]) =>
        json?.name ? [[json.name, folder]] : [],
      ),
    ),
  );

  const code = [...texts].flatMap(([path, text]) =>
    hasCode(path) ? [text] : [],
  );
  const states = readStateNames(code);
  const elements = readElements(code);

  const groups = [...byFolder].map(([folder, paths]) => {
    const around = packages.around(posix.join(folder, 'package.json'));
    const libraries = around.flatMap(packages.librariesOf);
    const listed = around.map((dir) => ({
      dir,
      ...readVersions(packages.manifests.get(dir).text),
    }));
    // A package with a name lists what it needs, and a `{ "type": "module" }` in
    // a folder does not.
    const isNamed = ({ dir }) => packages.manifests.get(dir).json?.name;
    const own = listed.slice(0, listed.findIndex(isNamed) + 1 || undefined);
    const inTasty =
      isUninstalled ||
      libraries.length > 0 ||
      own.some(({ v3, v4 }) => v3 || v4) ||
      paths.some((path) => V3_PACKAGE.test(texts.get(path)));
    const names = new Set(libraries.map(({ name }) => name));
    const files = new Map(
      paths.map((path) => [
        path,
        readFile(texts.get(path), path, {
          inTasty,
          libraries: names,
          lintConfigs,
          states,
          elements,
        }),
      ]),
    );
    // Code can belong to a package that leaves Tasty to the one above it.
    const owner = listed.find(({ v3 }) => v3)?.dir ?? folder;
    const version = listed.find(({ v3, v4 }) => v3 || v4);
    return { folder, owner, files, inTasty, libraries, version };
  });

  const hasDefault = groups.some(({ files }) =>
    keysOf(files).some(({ key, isUnsure }) => key === '' && !isUnsure),
  );
  return groups.map((group) => ({
    ...group,
    reasons: reasonsForVersion4(group, texts, hasDefault),
  }));
}

/**
 * What `migrateSource()` gives, or a file without changes and the `failure`: an
 * odd line in one file must not keep all others from being changed.
 */
function readFile(text, path, project) {
  try {
    return migrateSource(text, path, project);
  } catch (error) {
    return { ...migrateSource('', path, project), text, failure: error };
  }
}

/**
 * Why a package looks as if it uses Tasty 4 already.
 *
 * @param {boolean} hasDefault Whether a map in any of the packages has a `''`.
 */
function reasonsForVersion4({ files, libraries, version }, texts, hasDefault) {
  const reasons = [];
  if (version?.v4 && !version.v3) {
    reasons.push('package.json lists the @tastyle packages');
  } else if (
    !version?.v3 &&
    libraries.length > 0 &&
    libraries.every(({ isV3 }) => !isV3)
  ) {
    reasons.push(`${libraries[0].name} is built on Tasty 4`);
  }
  const imported = [...files].find(([, { v4Import }]) => v4Import !== -1);
  if (imported) {
    const [path, { v4Import: start }] = imported;
    reasons.push(`${placeOf(texts, { path, start })} imports Tasty 4`);
  }
  const keys = keysOf(files);
  const floor = keys.find(({ key }) => key === '__');
  if (floor) reasons.push(`${placeOf(texts, floor)} has the state key __`);
  const lone = keys.find(({ isLone }) => isLone);
  if (lone && !hasDefault) {
    reasons.push(
      `${placeOf(texts, lone)} has the state key _, and no file has ''`,
    );
  }
  return reasons;
}

/** The state keys of a package, each with the path of its file. */
function keysOf(files) {
  return [...files].flatMap(([path, { keys }]) =>
    keys.map((key) => ({ ...key, path })),
  );
}

function placeOf(texts, { path, start }) {
  return `${path}:${lineAt(texts.get(path), start)}`;
}

/** The number of the line at an offset. */
export function lineAt(text, offset) {
  return text.slice(0, offset).split('\n').length;
}
