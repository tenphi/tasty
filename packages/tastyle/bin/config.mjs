/**
 * `tastyle config`, the harness tool tasty:config: lists what the app's Tasty
 * config defines (tokens, presets, recipes, state aliases, units and functions),
 * with the app's setup loaded.
 */
import {
  commandName,
  describeSetup,
  fail,
  loadProject,
  parseArgs,
  SETUP_HELP,
  setupEntries,
  show,
} from './cli.mjs';
import { InspectError, overview, recipes, states, tokens } from './inspect.mjs';

const USAGE = `Usage: tastyle config [tokens|recipes|states] [<name>] [--search <text>] [--setup <module>]... [--json]

Lists the names the app's Tasty config defines, so styles use only real ones:
color and value tokens, typography presets, recipes, state aliases, units and
functions. Without a section, every name, by kind.

tokens [<name>]   each #color and $token: its value, the CSS custom property
                  it becomes, and where it comes from. <name> shows one token,
                  with its # or $. --search <text> keeps the names that contain
                  the text: --search '#' lists the colors.
recipes [<name>]  each recipe and its styles
states            state aliases with their conditions, every unit with its
                  value, the presets and the functions
${SETUP_HELP}
--json         print the result as JSON

Run it from the package whose styles you write. An unknown <name> exits with 1
and lists the known names.`;

const SECTIONS = ['tokens', 'recipes', 'states'];

const { values: options, positional } = parseArgs(process.argv.slice(2), {
  flags: ['json'],
  strings: ['search'],
});
const [section, name, ...extra] = positional;
if (
  options.help ||
  extra.length > 0 ||
  (section !== undefined && !SECTIONS.includes(section)) ||
  (section === 'states' && name !== undefined)
) {
  console.log(USAGE);
  process.exit(options.help ? 0 : 2);
}
if (options.search !== undefined && section !== 'tokens') {
  fail(
    `--search works with tokens: ${commandName('config')} tokens --search <text>`,
  );
}

const ctx = await loadProject(options.setup);

let data;
try {
  data =
    section === 'tokens'
      ? tokens(ctx, { name, search: options.search })
      : section === 'recipes'
        ? recipes(ctx, { name })
        : section === 'states'
          ? states(ctx)
          : overview(ctx);
} catch (error) {
  if (error instanceof InspectError) fail(error.message, error.exitCode);
  throw error;
}
const warnings = [...ctx.warnings, ...ctx.takeWarnings()];

if (options.json) {
  console.log(
    JSON.stringify(
      {
        tasty: { version: ctx.version, path: show(ctx.root) },
        setup: setupEntries(ctx.loaded),
        ...(ctx.setupFrom ? { setupFrom: ctx.setupFrom } : {}),
        ...(section ? { [section]: data } : data),
        warnings,
      },
      null,
      2,
    ),
  );
} else {
  const out = [describeSetup(ctx), ''];
  if (section === 'tokens') out.push(...tokenLines(data));
  else if (section === 'recipes') out.push(...recipeLines(data));
  else if (section === 'states') out.push(...stateLines(data));
  else out.push(...overviewLines(data));
  if (warnings.length > 0) {
    out.push('', 'Warnings:', ...warnings.map((w) => `- ${w}`));
  }
  console.log(out.join('\n'));
}

function overviewLines(names) {
  const always = [
    ['Colors', names.colorTokens],
    ['Value tokens', names.valueTokens],
    ['Presets', names.presets],
    ['Recipes', names.recipes],
    ['States', names.states],
    ['Custom units', names.customUnits],
  ];
  const whenAny = [
    ['Functions', names.functions],
    ['CSS functions', names.cssFunctions],
    ['Keyframes', names.keyframes],
    ['Font faces', names.fontFaces],
    ['Counter styles', names.counterStyles],
    ['Global styles', names.globalStyles],
    ['Base style props', names.baseStyleProps],
  ];
  return [
    ...always.map(([label, list]) => `${label}: ${listOf(list)}`),
    ...whenAny
      .filter(([, list]) => list === null || list.length > 0)
      .map(([label, list]) => `${label}: ${listOf(list)}`),
    `Built-in tokens: ${listOf(names.builtInTokens)}`,
    ...(names.namePrefix === 't' ? [] : [`Class prefix: ${names.namePrefix}`]),
    '',
    `Values: ${commandName('config')} tokens|recipes|states [<name>]`,
  ];
}

function tokenLines(entries) {
  if (entries.length === 0) return ['No tokens match.'];
  return entries.map((entry) => {
    const where = entry.replacedAtParseTime
      ? `replaced at parse time, ${entry.source}`
      : `${entry.cssVar}, ${entry.source}`;
    return `${entry.name}: ${valueOf(entry.value)} (${where})`;
  });
}

function recipeLines(all) {
  const entries = Object.entries(all);
  if (entries.length === 0) return ['This project defines no recipes.'];
  return entries.flatMap(([recipe, styles]) => [
    `${recipe}:`,
    ...Object.entries(styles).map(
      ([style, value]) => `  ${style}: ${valueOf(value)}`,
    ),
  ]);
}

function stateLines(data) {
  const entries = (map) =>
    Object.entries(map).map(([key, value]) => `  ${key}: ${valueOf(value)}`);
  return [
    'States:',
    ...(Object.keys(data.states).length > 0
      ? entries(data.states)
      : ['  none']),
    'Units:',
    ...entries(data.units),
    `Presets: ${listOf(data.presets)}`,
    `Functions: ${listOf(data.functions)}`,
    `CSS functions: ${listOf(data.cssFunctions)}`,
  ];
}

/** Names, or null when this copy of Tasty cannot list them. */
function listOf(names) {
  if (names === null) return 'unknown for this version of Tasty';
  return names.length > 0 ? names.join(', ') : 'none';
}

function valueOf(value) {
  if (value === undefined) return '(value unknown)';
  return typeof value === 'string' ? value : JSON.stringify(value);
}
