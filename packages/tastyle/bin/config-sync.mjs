/**
 * `tastyle config-sync`, the harness tool tasty:config-sync: checks that
 * tasty.config lists the names the app's configure() defines, for the ESLint
 * plugin and the editor. Exits with 1 when they drift, so CI can run it.
 */
import {
  describeSetup,
  fail,
  loadProject,
  parseArgs,
  SETUP_HELP,
  setupEntries,
  show,
  stackOf,
} from './cli.mjs';
import { InspectError, sync } from './inspect.mjs';

const USAGE = `Usage: tastyle config-sync [--setup <module>]... [--json]

Checks that tasty.config.ts lists the names the app's configure() defines. The
ESLint plugin and the editor check styles against tasty.config.ts, so a name
missing from it is flagged in valid styles, and a listed name that nothing
defines passes lint with no value at runtime.

It compares tokens, states, presets, recipes, units and functions with the
lists lint reads: every tasty.config from this folder up to the package root,
following extends, over the one @tastyle/core ships. As lint does, it checks
tokens, units and functions also when the config leaves them out, and skips
states, presets and recipes when they are empty or left out. A list turned off
with false is not checked.

${SETUP_HELP}
--json         print the result as JSON

Exits with 0 when the names match, 1 when they drift, and 2 when it cannot
compare them: no tasty.config, or no setup that configures Tasty.`;

const LABELS = {
  missingFromTastyConfig: 'missing from tasty.config',
  notDefinedAtRuntime: 'not defined at runtime',
};

const { values: options, positional } = parseArgs(process.argv.slice(2), {
  flags: ['json'],
});
if (options.help || positional.length > 0) {
  console.log(USAGE);
  process.exit(options.help ? 0 : 2);
}

const ctx = await loadProject(options.setup);

let report;
try {
  report = sync(ctx);
} catch (error) {
  if (error instanceof InspectError) fail(error.message, error.exitCode);
  // Exit with 2, not Node's 1, which means drift here.
  fail(`cannot compare: ${stackOf(error)}`);
}
// What lint ignores in tasty.config matters here, and only here.
const warnings = [
  ...(ctx.tastyConfig?.warnings ?? []),
  ...ctx.warnings,
  ...ctx.takeWarnings(),
];

if (options.json) {
  console.log(
    JSON.stringify(
      {
        tasty: { version: ctx.version, path: show(ctx.root) },
        setup: setupEntries(ctx.loaded),
        ...(ctx.setupFrom ? { setupFrom: ctx.setupFrom } : {}),
        ...report,
        warnings,
      },
      null,
      2,
    ),
  );
} else {
  const file = report.alsoRead
    ? `${report.file} (with ${report.alsoRead.join(', ')})`
    : report.file;
  const out = [describeSetup(ctx), `Checked ${file}`, ''];
  for (const [list, result] of Object.entries(report.lists)) {
    if (result.checked === false) {
      out.push(`${list}: not checked, ${result.reason}`);
      continue;
    }
    const problems = Object.entries(LABELS)
      .filter(([key]) => result[key].length > 0)
      .map(([key, label]) => `${label}: ${result[key].join(', ')}`);
    out.push(
      `${list}: ${problems.length > 0 ? problems.join('; ') : 'in sync'}`,
    );
  }
  out.push(
    '',
    report.inSync
      ? 'In sync.'
      : `Out of sync. Add the missing names to ${report.file}, and remove the ones nothing defines from the file that lists them.`,
  );
  if (warnings.length > 0) {
    out.push('', 'Warnings:', ...warnings.map((w) => `- ${w}`));
  }
  console.log(out.join('\n'));
}

// Not process.exit(): stdout can still be writing, as to a pipe on macOS.
process.exitCode = report.inSync ? 0 : 1;
