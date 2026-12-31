#!/usr/bin/env node
/**
 * The `tastyle` command line: picks the command and runs it. Each command is a
 * module in this folder that reads its options from `process.argv` when it is
 * imported, so the command's name comes out of `argv` first.
 *
 * The harness tools `tasty:styles`, `tasty:config` and `tasty:config-sync`
 * run these commands through harnesspm (`"bin": "tastyle"` in
 * harness/plugin.json).
 */

import { readFileSync } from 'node:fs';

const COMMANDS = {
  styles: 'print the CSS a styles object produces, with the app config loaded',
  config: 'list the names the app config defines, or the values of one kind',
  'config-sync': 'check that tasty.config lists the names configure() defines',
  migrate: 'move the code of an app or a library from Tasty 3 to Tasty 4',
};

const OVERVIEW = `Usage: tastyle <command> [options]
       tastyle --version

Commands:
${Object.entries(COMMANDS)
  .map(([name, summary]) => `  ${name.padEnd(13)}${summary}`)
  .join('\n')}

Run tastyle <command> --help for its options.`;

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
    `tastyle: unknown command "${name}". Commands: ${Object.keys(COMMANDS).join(', ')}. Run tastyle --help.`,
  );
  process.exit(2);
}

process.argv.splice(2, 1);
await import(new URL(`./${name}.mjs`, import.meta.url).href);

// The app's setup can leave a timer or a channel open, which would keep the
// process alive. The callback runs when all the output is written.
process.stdout.write('', () => process.exit());
