/**
 * The report of `tastyle migrate`: what a person has to do, one section for
 * each thing, and nothing about what needs no one.
 */
import { LEGACY_NOTES } from './legacy.mjs';
import { LINT_CONFIG_NOTES } from './lint-config.mjs';
import { OPERATOR_NOTES } from './operators.mjs';
import { STATE_KEY_NOTES } from './state-keys.mjs';
import { STYLE_NOTES } from './styles.mjs';

const NOTES = {
  ...STATE_KEY_NOTES,
  ...OPERATOR_NOTES,
  ...STYLE_NOTES,
  ...LEGACY_NOTES,
  ...LINT_CONFIG_NOTES,
};
/** On the web: with Tasty 3 installed, there is no other way to find it. */
const GUIDE =
  'https://github.com/tenphi/tasty/blob/main/packages/tastyle/docs/migration-v4.md';

/** @param {Record<string, any>} result What `migrate.mjs` found and did. */
export function formatReport(result) {
  const {
    isDryRun,
    files,
    hasNames,
    defaults,
    floors,
    unsure,
    mixed,
    styles,
    command,
  } = result;
  const fixed = result.notes.filter(({ isFixed }) => isFixed);
  const notes = result.notes.filter(({ isFixed }) => !isFixed);

  const { libraries, passed, harnessConfigs, published } = result;
  const stay =
    "If a package has no version for Tasty 4 yet, wait with this change, or keep '' and _ in the maps you pass to it, and import tasty() from @tenphi/tasty where it extends one of its components. Tasty 3 takes _ for the floor, so its components keep their own default, without a message.";
  const direct = `The maps that go straight to it, or spread one of its maps (${passed.length}):`;

  const sections = [
    section(
      'Upgrade these in the same change:',
      [
        ...libraries.map(
          ({ name, version }) =>
            `${name} ${version} is built on Tasty 3, and reads the styles you pass to it`,
        ),
        ...result.outdated.map(
          ({ name, version, needed }) =>
            `${name} ${version}: Tasty 4 needs ${needed} or later`,
        ),
      ].map(indent),
    ),
    libraries.length > 0 &&
      [passed.length > 0 ? `${stay} ${direct}` : stay]
        .concat(passed.map(formatPlace))
        .join('\n'),
    section(
      'harnesspm takes one harness of each name, and Tasty 3 and 4 both have tasty and tasty-lint. As long as a package brings Tasty 3, add "exclude": ["@tenphi/eslint-plugin-tasty", "@tenphi/tasty"] to:',
      harnessConfigs.map(indent),
    ),
    section(
      'For the users of these packages, this is a breaking change. Raise the major version, and the range of React in peerDependencies. If one publishes types, list @tastyle/core next to @tastyle/react, because TypeScript can write that name into them:',
      published.map(({ name, folder }) => indent(`${name} (${folder})`)),
    ),
    section(
      `Skipped, because ${result.skipped.length === 1 ? 'it looks' : 'they look'} like Tasty 4 already. For code of Tasty 3, run it on the folder with --force:`,
      result.skipped.map(({ folder, reasons }) =>
        indent(`${folder}: ${reasons.join(', ')}`),
      ),
    ),
    section(
      `Renamed from _ to __ (${floors.length}). A floor applies under every state. If one of these was written for Tasty 4, or is no state map, change it back:`,
      floors.map(formatPlace),
    ),
    section(
      `Renamed from '' to _ (${unsure.length}), though these may be no state maps. If your code looks one up by '', change it back:`,
      unsure.map(formatPlace),
    ),
    section(
      `Parentheses added (${mixed.length}), because & is read before |, a comma and ^ now, as in JavaScript. These states mean what they meant in Tasty 3. If one was written for the usual order, and was wrong until now, remove them:`,
      mixed.map(formatPlace),
    ),
    section(
      `Rewritten, so that the CSS stays (${fixed.length}), though it may not be what you meant:`,
      formatNotes(fixed),
    ),
    section(`Change by hand (${notes.length}):`, formatNotes(notes)),
    section(
      "Not read. If these are state keys, change them by hand: rename _ to __ first, then '' to _, and write '(a | b) & c' for 'a | b & c':",
      result.unread.map(
        ({ path, lines = [], reason }) =>
          formatLines({ path, lines }) + (reason ? `  (${reason})` : ''),
      ),
    ),
    section(
      'Repositories of their own. Run it there too:',
      result.repositories.map(indent),
    ),
    section(
      'Changed, but generated. Change what generates them too:',
      result.generated.map(indent),
    ),
    section(
      'Paths, commands and settings that still name Tasty 3. Its command line and its documentation are in the package tastyle now:',
      result.leftovers.map(formatLines),
    ),
    section(
      "Comments, strings and guides that show a state key of Tasty 3, or a function that is gone. '' is _ now, and _ is __:",
      result.samples.map(formatLines),
    ),
  ].filter(Boolean);

  if (files === 0 && sections.length === 0) {
    return 'Nothing to change: no package here uses Tasty 3, which is @tenphi/tasty.';
  }

  const guide = `This report can't show every change of Tasty 4, such as a state key that your code makes when it runs. Read the guide: ${GUIDE}`;
  if (files === 0) {
    return ['No file to change.', ...sections, guide].join('\n\n');
  }

  const changes = [
    `${count(defaults, 'default')} ('' to _)`,
    `${count(floors.length, 'floor')} (_ to __)`,
    mixed.length > 0 && `parentheses in ${count(mixed.length, 'state')}`,
    styles > 0 && count(styles, 'style'),
    hasNames && 'the names of the packages',
  ].filter(Boolean);
  const last = changes.pop();
  const summary = `${isDryRun ? 'Would change' : 'Changed'} ${count(files, 'file')}: ${changes.join(', ')}${changes.length > 1 ? ',' : ''} and ${last}.`;
  const next = isDryRun
    ? 'Next: run it without --dry-run.'
    : `Next: ${command}, then run your formatter, the type check, the linter with its fixes, and the tests. Class names in snapshots change.`;
  return [summary, ...sections, next, guide].join('\n\n');
}

function section(title, lines) {
  return lines.some(Boolean) ? [title, ...lines].join('\n') : '';
}

/** The notes by what they say, each text with its places. */
function formatNotes(notes) {
  return Object.keys(NOTES).flatMap((kind) => {
    const found = notes.filter((note) => note.kind === kind);
    return found.length > 0
      ? ['', `  ${NOTES[kind]}`, ...found.map(formatPlace)]
      : [];
  });
}

function formatPlace({ path, line, detail }) {
  return `    ${path}:${line}  ${detail}`;
}

function formatLines({ path, lines }) {
  return indent(lines.length > 0 ? `${path}:${lines.join(',')}` : path);
}

function indent(line) {
  return `  ${line}`;
}

function count(number, noun) {
  return `${number} ${noun}${number === 1 ? '' : 's'}`;
}
