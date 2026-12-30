/**
 * What the `tastyle` commands share: their common options, their errors, and
 * loading the app's setup the same way, from --setup or from the `setup`
 * field of the nearest tasty.config.
 */
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspect } from 'node:util';
import { resolveTasty } from './config-files.mjs';
import { findSetupCandidates, openSetup, SetupError } from './setup.mjs';
import { readLintConfig, readSetupConfig } from './tasty-config.mjs';

/** The Tasty this package depends on, used when the app has none. */
const OWN_TASTY = resolveTasty(dirname(fileURLToPath(import.meta.url)));

/** How every script describes --setup and where it runs. */
export const SETUP_HELP = `--setup        a module that configures Tasty, imported first: one that
               calls configure() when imported, or one that default-exports a
               configure() object, such as a tasty-zero.config.ts. A file path, or
               a path inside a package, such as @acme/ui/dist/setup.js. Repeat it
               for several modules. Loaded with jiti, from the project or
               @tastyle/eslint-plugin, so imports need no extensions;
               without jiti, Node needs them, and Node 22.18 or later for
               TypeScript.
               Without it, the modules that the \`setup\` field of the nearest
               tasty.config.ts names.`;

const warn = console.warn;
const log = console.log;

/**
 * How the caller runs `command`, for output that names another command: the
 * harness tool `tasty:<command>` under harnesspm, which sets
 * HARNESSPM_PROJECT_DIR, else `tastyle <command>`.
 */
export function commandName(command) {
  return process.env.HARNESSPM_PROJECT_DIR
    ? `tasty:${command}`
    : `tastyle ${command}`;
}

/** Prints the message and exits: 2 for a wrong call or setup, as --help says. */
export function fail(message, code = 2) {
  console.warn = warn;
  console.log = log;
  console.error(`tastyle: ${message}`);
  process.exit(code);
}

/** The message of anything thrown. */
export function messageOf(error) {
  return error instanceof Error ? error.message : String(error);
}

/** The stack of anything thrown, for errors no message explains. */
export function stackOf(error) {
  return (error instanceof Error && error.stack) || messageOf(error);
}

/**
 * Splits `argv` into options and positional arguments. `--setup` repeats,
 * `flags` take no value, `strings` take one. `-` is positional: stdin.
 */
export function parseArgs(argv, { flags = [], strings = [] } = {}) {
  const values = { setup: [] };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h') {
      values.help = true;
      continue;
    }
    if (arg === '-' || !arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const [key, inline] = arg.slice(2).split(/=(.*)/s);
    if (key === 'help' || flags.includes(key)) {
      values[key] = true;
    } else if (key === 'setup' || strings.includes(key)) {
      const value = inline ?? argv[++i];
      if (value === undefined) {
        fail(
          key === 'setup' ? '--setup needs a module' : `--${key} needs a value`,
        );
      }
      if (key === 'setup') values.setup.push(value);
      else values[key] = value;
    } else {
      fail(`unknown option --${key}`);
    }
  }
  return { values, positional };
}

/** A path as the person sees it: relative to the current folder. */
export function show(path) {
  return relative(process.cwd(), path) || '.';
}

/**
 * Loads the app's setup: the `setup` modules, or else the ones the `setup`
 * field of the project's tasty.config names (or, for a package without one,
 * of the nearest tasty.config above it). Returns what `load()` of
 * `openSetup()` does, plus `cwd`, `setupFrom` (the tasty.config file the
 * modules came from), `tastyConfig` (what `readLintConfig()` returns for this
 * folder, its warnings left to config-sync), `warnings`, and
 * `takeWarnings()`, which returns what Tasty has warned since the last call.
 *
 * Tasty warns through console.warn, also while a setup module is imported, so
 * that is collected from the start. A setup's console.log goes to stderr
 * meanwhile, so it cannot break --json output.
 */
export async function loadProject(setup) {
  if (!OWN_TASTY) fail('cannot find @tastyle/core. Install it.');
  if (!existsSync(join(OWN_TASTY, 'dist/index.js'))) {
    fail(
      `cannot find the Tasty build in ${OWN_TASTY}. In the Tasty repository, run \`pnpm build\` first.`,
    );
  }
  const cwd = process.cwd();
  const projectDir = process.env.HARNESSPM_PROJECT_DIR || cwd;

  // Tasty warns only in development, and the warnings are part of the answer.
  process.env.NODE_ENV = 'development';
  let collected = [];
  // A warning can have an object after its text, such as a state map.
  const toText = (arg) =>
    typeof arg === 'object' && !(arg instanceof Error)
      ? inspect(arg, { breakLength: Infinity })
      : String(arg);
  console.warn = (...args) => collected.push(args.map(toText).join(' '));
  const takeWarnings = () => {
    const taken = collected;
    collected = [];
    return [...new Set(taken.map((w) => w.trim().replace(/\s*\n\s*/g, ' ')))];
  };

  const warnings = [];
  let session;
  let tastyConfig;
  let setupFrom;
  let loaded;
  console.log = (...args) => console.error(...args);
  try {
    // Before tasty.config is read: it may import the app's setup itself.
    session = await openSetup({ cwd, projectDir, ownRoot: OWN_TASTY });
    tastyConfig = await readLintConfig(cwd);
    // A package with no tasty.config of its own takes `setup` from the
    // nearest one above it, such as a monorepo's root config.
    const setupConfig = tastyConfig ?? (await readSetupConfig(cwd));

    if (setup.length === 0 && setupConfig) {
      warnings.push(...setupConfig.setupWarnings);
      if (setupConfig.error) {
        warnings.push(
          `Could not read the setup field of ${show(setupConfig.file)}: ${setupConfig.error}`,
        );
      } else if (setupConfig.config.setup) {
        // Shown, and named in warnings, as paths from the current folder.
        setup = setupConfig.config.setup.map((spec) =>
          isAbsolute(spec) ? asRelativePath(spec) : spec,
        );
        setupFrom = show(setupConfig.config.setupFile);
      }
    }
    loaded = await session.load(setup);
  } catch (error) {
    if (error instanceof SetupError) fail(error.message);
    // Exit with 2, not Node's 1: config-sync reports drift with 1.
    fail(`cannot load the project: ${stackOf(error)}`);
  } finally {
    console.log = log;
  }

  if (loaded.loaded.length === 0) {
    const candidates = findSetupCandidates(
      cwd.startsWith(projectDir) ? cwd : projectDir,
    );
    warnings.push(
      candidates.length > 0
        ? `No --setup: these are Tasty's defaults, not the app's config. These files configure Tasty: ${candidates.join(', ')}. Run again with --setup <file>, or name it in the setup field of tasty.config.ts.`
        : "No --setup: these are Tasty's defaults. No file in this project calls configure() from a @tastyle package. If the app configures Tasty elsewhere, such as in a UI library, pass that module with --setup.",
    );
  }
  warnings.push(...loaded.warnings, ...takeWarnings());

  return { ...loaded, cwd, setupFrom, tastyConfig, warnings, takeWarnings };
}

/** The first line of every script's text output: which Tasty, which setup. */
export function describeSetup({ version, root, isOwn, loaded, setupFrom }) {
  const setupText =
    loaded.length > 0
      ? `setup ${loaded.map((l) => l.module).join(', ')}${setupFrom ? ` (from ${setupFrom})` : ''}`
      : 'no setup, Tasty defaults';
  const from = isOwn ? '' : ` (${show(root)})`;
  return `Tasty ${version}${from}, ${setupText}`;
}

/** The setup modules for --json: what each did, without absolute paths. */
export function setupEntries(loaded) {
  return loaded.map(({ file: _file, ...entry }) => entry);
}

/** `./src/setup.ts` for a file under the current folder, `../x` above it. */
function asRelativePath(file) {
  const path = relative(process.cwd(), file).split(sep).join('/');
  return path.startsWith('../') ? path : `./${path}`;
}
