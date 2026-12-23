#!/usr/bin/env node
/**
 * The `tasty` command line: picks the command and runs it. Each command is a
 * module in this folder that reads its options from `process.argv` when it is
 * imported, so the command's name comes out of `argv` first.
 *
 * The harness tools `tasty:styles`, `tasty:config` and `tasty:config-sync`
 * run these commands through harnesspm (`"bin": "tasty"` in harness/plugin.json).
 */

import { readFileSync } from 'node:fs';

const COMMANDS = {
  styles: 'print the CSS a styles object produces, with the app config loaded',
  config: 'list the names the app config defines, or the values of one kind',
  'config-sync': 'check that tasty.config lists the names configure() defines',
};

const OVERVIEW = `Usage: tasty <command> [options]
       tasty --version

Commands:
${Object.entries(COMMANDS)
  .map(([name, summary]) => `  ${name.padEnd(13)}${summary}`)
  .join('\n')}

Run tasty <command> --help for its options. Run it as
npx @tenphi/tasty <command> or pnpm exec tasty <command>: where @tenphi/tasty
is not installed, npx tasty installs another package.`;

const name = process.argv[2];
if (name === undefined || name === '--help' || name === '-h') {
  console.log(OVERVIEW);
  process.exit(0);
}
if (name === '--version' || name === '-v') {
  const pkg = new URL('../package.json', import.meta.url);
  console.log(JSON.parse(readFileSync(pkg, 'utf8')).version);
  process.exit(0);
}
if (!Object.hasOwn(COMMANDS, name)) {
  console.error(
    `tasty: unknown command "${name}". Commands: ${Object.keys(COMMANDS).join(', ')}. Run tasty --help.`,
  );
  process.exit(2);
}

process.argv.splice(2, 1);
await import(new URL(`./${name}.mjs`, import.meta.url).href);
