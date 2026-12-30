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

  return files.map(({ text, notes, constants }, i) => {
    const left = [
      ...notes.filter(({ isFixed }) => !isFixed),
      ...constants.filter(({ name }) => keyNames.has(name)),
    ];
    return left.length > 0 ? `${comment(sources[i], left)}\n${text}` : text;
  });
}

/** The places by what to do there, as a comment. */
function comment(source, notes) {
  const places = Map.groupBy(notes, ({ kind, detail }) =>
    [NOTES[kind], detail].filter(Boolean).join(' '),
  );
  const paragraphs = [...places].map(([text, notes]) => {
    const lines = notes.map(
      ({ start }) => `- ${source.slice(start).split('\n', 1)[0].trim()}`,
    );
    return [text, ...new Set(lines)].join('\n');
  });

  return [
    'This link is from before Tasty 4, so its code was changed as `tastyle migrate` does. It leaves these places to you. The guide is https://tasty.style/docs/upgrade.',
    ...paragraphs,
  ]
    .join('\n\n')
    .split('\n')
    .flatMap((line) => line.match(/\S.{0,75}(?=\s|$)/g) ?? [line])
    .map((line) => `// ${line}`.trimEnd())
    .join('\n');
}
