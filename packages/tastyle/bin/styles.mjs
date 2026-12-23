/**
 * `tastyle styles`, the harness tool tasty:styles: prints the CSS Tasty
 * generates for a styles object, with the app's configuration loaded first, and
 * reports problems found during rendering.
 */
import { readFileSync } from 'node:fs';
import {
  commandName,
  describeSetup,
  fail,
  loadProject,
  messageOf,
  parseArgs,
  SETUP_HELP,
  setupEntries,
  show,
} from './cli.mjs';
import {
  configSummary,
  describeUnits,
  findIssues,
  formatCss,
  renderCss,
} from './render.mjs';

const USAGE = `Usage: tastyle styles '<styles JSON>'|- [--setup <module>]... [--json]

Prints the CSS Tasty generates for a styles object, as tasty() and useStyles()
render it: recipes resolved, one class per style chunk, and every state as a
selector or an at-rule. To see what a state key becomes, put it in a state map.

<styles JSON>  the styles object as JSON, such as '{"fill":"#surface","padding":"2x"}'.
               Use - to read it from stdin.
${SETUP_HELP}
--json         print the result as JSON

Run it from the package whose styles you check. Package paths in --setup resolve
from there, and the CSS comes from the copy of @tenphi/tasty that the setup
modules configure, which in a monorepo can differ from package to package.

When the loaded config defines tokens, the tool warns about unknown #color
and $token references that still need a value in the generated CSS.

With no setup, the CSS uses Tasty's defaults (x = 8px, r = 6px, ...) and none
of the app's units, presets, recipes or state aliases. To list what the app
defines, run ${commandName('config')}.`;

const { values: options, positional } = parseArgs(process.argv.slice(2), {
  flags: ['json'],
});
if (options.help || positional.length !== 1) {
  console.log(USAGE);
  process.exit(options.help ? 0 : 2);
}

const source = positional[0] === '-' ? readFileSync(0, 'utf8') : positional[0];
let styles;
try {
  styles = JSON.parse(source);
} catch (error) {
  fail(
    `the styles must be JSON, with keys and strings in double quotes: ${messageOf(error)}`,
  );
}
if (!styles || typeof styles !== 'object' || Array.isArray(styles)) {
  fail('the styles must be a JSON object');
}

const ctx = await loadProject(options.setup);
const { t, version, root, loaded, setupFrom } = ctx;
const config = configSummary(t);
const warnings = [...ctx.warnings];

let rendered;
try {
  rendered = renderCss(t, styles);
} catch (error) {
  fail(`Tasty could not render these styles: ${messageOf(error)}`);
}
warnings.push(...findIssues(t, styles, rendered.css), ...ctx.takeWarnings());

if (options.json) {
  console.log(
    JSON.stringify(
      {
        tasty: { version, path: show(root) },
        setup: setupEntries(loaded),
        ...(setupFrom ? { setupFrom } : {}),
        config,
        classNames: rendered.classNames,
        css: rendered.css,
        warnings,
      },
      null,
      2,
    ),
  );
} else {
  console.log(render());
}

function render() {
  const out = [describeSetup(ctx)];
  const parts = [`units ${describeUnits(config.units)}`];
  if (config.states.length > 0) parts.push(`states ${list(config.states)}`);
  if (config.recipes.length > 0) parts.push(`recipes ${list(config.recipes)}`);
  out.push(`Config: ${parts.join('; ')}`);
  if (rendered.classNames.length > 0) {
    out.push(
      `Classes: ${rendered.classNames.join(' ')} (one per style chunk, doubled in selectors as at runtime)`,
    );
  }
  out.push('', rendered.css ? formatCss(rendered.css) : '(no CSS)');
  if (warnings.length > 0) {
    out.push('', 'Warnings:', ...warnings.map((w) => `- ${w}`));
  }
  return out.join('\n');
}

function list(names) {
  return names.length <= 8
    ? names.join(', ')
    : `${names.slice(0, 8).join(', ')} and ${names.length - 8} more`;
}
