/**
 * Reads the corpora: style objects and configurations written by real code, as
 * JSON. The README describes the format.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const FOLDER = fileURLToPath(new URL('corpus/', import.meta.url));

/** How the corpora write the values that JSON does not have. */
const SPECIAL_VALUES = new Map([
  ['<undefined>', undefined],
  ['<NaN>', NaN],
  ['<Infinity>', Infinity],
]);

function decode(value) {
  if (SPECIAL_VALUES.has(value)) return SPECIAL_VALUES.get(value);
  if (Array.isArray(value)) return value.map(decode);
  if (value === null || typeof value !== 'object') return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, decode(item)]),
  );
}

/** The styles object as JavaScript source, for `tastyStatic()`. */
function toSource(styles) {
  return JSON.stringify(styles).replace(/"<(undefined|NaN|Infinity)>"/g, '$1');
}

export function readCorpus(file) {
  const name = basename(file, '.json');
  const {
    configure = [],
    styles,
    configs = [],
  } = JSON.parse(readFileSync(file, 'utf8'));
  if (!styles?.length) throw new Error(`${file} has no "styles".`);

  return {
    name,
    configure: decode(configure),
    configs: decode(configs),
    items: styles.map((entry, index) => {
      const [selector, value] = Array.isArray(entry) ? entry : [null, entry];
      return {
        name: `${name} #${index} ${JSON.stringify(entry)}`,
        selector,
        styles: decode(value),
        source: toSource(value),
      };
    }),
  };
}

export function readCorpora(extraFiles = []) {
  const files = readdirSync(FOLDER).map((file) => FOLDER + file);
  return [...files, ...extraFiles].map(readCorpus);
}

/** Splits a corpus into parts that can run at the same time. */
export function splitCorpus(corpus, size) {
  const parts = [];
  for (let start = 0; start < corpus.items.length; start += size) {
    const items = corpus.items.slice(start, start + size);
    parts.push({
      ...corpus,
      name: `${corpus.name} #${start}-${start + items.length - 1}`,
      items,
    });
  }
  return parts;
}
