/**
 * The change that `tastyle migrate` makes, on the code of one link. It is large,
 * so the playground loads it only for a link from before Tasty 4.
 */
import { LEGACY_NOTES } from 'tastyle/bin/migrate/legacy.mjs';
import {
  OPERATOR_NOTES,
  readStateNames,
} from 'tastyle/bin/migrate/operators.mjs';
import { migrateSource } from 'tastyle/bin/migrate/source.mjs';
import { STATE_KEY_NOTES } from 'tastyle/bin/migrate/state-keys.mjs';
import { readElements, STYLE_NOTES } from 'tastyle/bin/migrate/styles.mjs';

const NOTES = {
  ...LEGACY_NOTES,
  ...OPERATOR_NOTES,
  ...STATE_KEY_NOTES,
  ...STYLE_NOTES,
};

/**
 * @param {string[]} sources The files of a project that import Tasty 3.
 * @returns {string[]} The new text of each, with what is left to do above it.
 */
export function migrateTasty3(sources) {
  const project = {
    inTasty: true,
    libraries: new Set(),
    lintConfigs: new Set(),
    states: readStateNames(sources),
    elements: readElements(sources),
  };
  const files = sources.map((source) =>
    migrateSource(source, 'App.tsx', project),
  );
  const keyNames = new Set(files.flatMap((file) => [...file.keyNames]));

  return files.map(({ text, notes, constants, error }, i) => {
    if (error) {
      const change = `its code has an error (${error.message}), so only the names of the packages were changed.`;
      return `${comment(change)}\n${text}`;
    }
    const left = [
      ...notes.filter(({ isFixed }) => !isFixed),
      ...constants.filter(({ name }) => keyNames.has(name)),
    ];
    if (left.length === 0) return text;
    const change =
      'its code was changed as `tastyle migrate` does. It leaves these places to you.';
    return `${comment(change, placesOf(left, sources[i]))}\n${text}`;
  });
}

/** What is left to do, each with its places in the old code. */
function placesOf(notes, source) {
  // Not Map.groupBy(): Safari has it only since 17.4.
  const texts = notes.map(({ kind, detail }) =>
    [NOTES[kind], detail].filter(Boolean).join(' '),
  );
  return [...new Set(texts)].map((text) => {
    const lines = notes
      .filter((_, i) => texts[i] === text)
      .map(({ start }) => `- ${source.slice(start).split('\n', 1)[0].trim()}`);
    return [text, ...new Set(lines)].join('\n');
  });
}

/** The comment above the code: what was changed, and what is left to do. */
function comment(change, places = []) {
  return [
    `This link is from before Tasty 4, and ${change} The guide is https://tasty.style/docs/upgrade.`,
    ...places,
  ]
    .join('\n\n')
    .split('\n')
    .flatMap((line) => line.match(/\S.{0,75}(?=\s|$)/g) ?? [line])
    .map((line) => `// ${line}`.trimEnd())
    .join('\n');
}
