/**
 * Where the packages of Tasty 3 went. Every entry of `@tenphi/tasty` is
 * listed, so a path that is not one, such as a file in `dist/`, stays as it is
 * and the report names it.
 */

/** The ESLint plugin shares only its major version with the engine. */
export const PLUGIN = '@tastyle/eslint-plugin';
/** The command line, the documentation and the harness. */
export const TOOL = 'tastyle';

const ENTRIES = {
  '@tenphi/tasty': '@tastyle/react',
  '@tenphi/tasty/core': '@tastyle/core',
  '@tenphi/tasty/static': '@tastyle/compiler/static',
  '@tenphi/tasty/static/inject': '@tastyle/compiler/static/inject',
  '@tenphi/tasty/babel-plugin': '@tastyle/compiler/babel-plugin',
  '@tenphi/tasty/zero': '@tastyle/compiler/zero',
  '@tenphi/tasty/zero/next': '@tastyle/compiler/zero/next',
  '@tenphi/tasty/ssr': '@tastyle/react/ssr',
  '@tenphi/tasty/ssr/client': '@tastyle/react/ssr/client',
  '@tenphi/tasty/ssr/next': '@tastyle/react/ssr/next',
  '@tenphi/tasty/ssr/next-config': '@tastyle/compiler/ssr/next-config',
  '@tenphi/tasty/ssr/astro': '@tastyle/astro',
  '@tenphi/tasty/ssr/astro-client': '@tastyle/astro/client',
  '@tenphi/tasty/ssr/astro-middleware': '@tastyle/astro/middleware',
  '@tenphi/tasty/ssr/astro-middleware-static':
    '@tastyle/astro/middleware-static',
  '@tenphi/tasty/ssr/astro-middleware-extract':
    '@tastyle/astro/middleware-extract',
  '@tenphi/tasty/ssr/astro-middleware-extract-static':
    '@tastyle/astro/middleware-extract-static',
  '@tenphi/tasty/tasty.config': '@tastyle/react/tasty.config',
  '@tenphi/eslint-plugin-tasty': PLUGIN,
};

/** The v4 entry for one of v3, or undefined when v3 has no such entry. */
export function renameEntry(specifier) {
  return Object.hasOwn(ENTRIES, specifier) ? ENTRIES[specifier] : undefined;
}

/** `@scope/name/path` → `@scope/name`, `name/path` → `name`. */
export function packageOf(specifier) {
  return specifier
    .split('/')
    .slice(0, specifier.startsWith('@') ? 2 : 1)
    .join('/');
}

/** Whether a specifier is one of Tasty itself, of either version. */
export function isTasty(specifier) {
  return /^(@tenphi\/tasty|@tastyle\/(?!eslint-plugin)[\w-]+)(\/|$)/.test(
    specifier,
  );
}

/** Any mention of the packages of Tasty 3, also in a pattern: `^@tenphi\/tasty`. */
export const V3_PACKAGE = /@tenphi\\?\/(eslint-plugin-)?tasty(?![\w-])/;

/** `npx tasty config`, and not a sentence about tasty styles. */
const COMMAND =
  /(\b(npx|pnpm|yarn|bunx|exec|dlx) |["'`]|&& )tasty (styles|config)/;

/** What is in the package `tastyle` now: the command line and the documentation. */
export const V3_TOOL = new RegExp(
  `${COMMAND.source}|@tenphi/tasty/(docs|bin)\\b`,
);

/**
 * What has to change with them: `(@tenphi)/`, `'@tenphi/*'`,
 * `startsWith('@tenphi/')`, the command, and names in the page or the
 * environment, such as those a browser test looks for.
 */
export const V3_SETTING = new RegExp(
  `${COMMAND.source}|${/@tenphi([)|]|\\?\/(?![\w-]))|data-tasty-ssr|--tasty-second-fill-color|TASTY_NEXT_SHARED_CSS_HREF/.source}`,
);

const ENTRY_STRING =
  /(['"`])(@tenphi\/(?:eslint-plugin-)?tasty(?:\/[\w./-]+)?)\1/g;

const ESLINT_CONFIG = /(^|\/)(eslint\.config\.|\.eslintrc)/;
const OXLINT_CONFIG = /(^|\/)(oxlint\.config\.|\.oxlintrc)/;
/** The plugin without a name of its own, as in `jsPlugins: ['…']`. */
const UNNAMED_PLUGIN =
  /(?<!(specifier['"]?\s*:|from)\s*)(['"])@tenphi\/eslint-plugin-tasty\2/;
const HARNESS_CONFIG = /(^|\/)harnesspm(\.local)?\.json$/;

/**
 * The entries a file names as whole strings. That covers imports, `require`,
 * `vi.mock`, `declare module`, `extends`, and the configs of tools.
 */
export function* findEntries(text, path) {
  const isOxlint = OXLINT_CONFIG.test(path);
  // Oxlint takes the prefix of the rules from the package, `@tastyle/<rule>`.
  const isPrefix = isOxlint && UNNAMED_PLUGIN.test(text);
  for (const match of text.matchAll(ENTRY_STRING)) {
    const [, quote, name] = match;
    let entry = renameEntry(name);
    if (name === '@tenphi/tasty') {
      // There it is the prefix of the lint rules, or a name that a rule checks.
      if (isOxlint || ESLINT_CONFIG.test(path)) continue;
      // The harness of Tasty is in the package with the command line.
      if (HARNESS_CONFIG.test(path)) entry = TOOL;
    } else if (!entry && isPrefix) {
      entry = name.replace(/^@tenphi\/tasty(?=\/)/, '@tastyle');
    }
    if (entry) {
      const start = match.index + 1;
      yield { start, end: start + name.length, entry, quote };
    }
  }
}
