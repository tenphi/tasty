/**
 * Reads the corpora: style objects and configurations written by real code, as
 * JSON. The README in their folder describes the format.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const FOLDER = fileURLToPath(
  new URL('../../tests/migrate-corpus/', import.meta.url),
);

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

/** A decoded value as JavaScript source. */
export function toSource(value) {
  if (Array.isArray(value)) return `[${value.map(toSource)}]`;
  if (typeof value === 'string') return JSON.stringify(value);
  if (value === null || typeof value !== 'object') return String(value);

  const properties = Object.entries(value).map(
    ([key, item]) => `${JSON.stringify(key)}:${toSource(item)}`,
  );
  return `{${properties}}`;
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * A copy of `value` whose state maps have other names for the reserved keys.
 * In the corpora, such a key also names a style or a state alias, by mistake.
 * There it stays.
 */
export function renameStateKeys(value, names) {
  if (Array.isArray(value)) {
    return value.map((item) => renameStateKeys(item, names));
  }
  if (!isObject(value)) return value;

  const isStateMap = !Object.values(value).some(isObject);
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      isStateMap && names.has(key) ? names.get(key) : key,
      key === 'states' ? item : renameStateKeys(item, names),
    ]),
  );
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
    configs: configs.map((config, index) => ({
      name: `${name} config #${index} ${JSON.stringify(config)}`,
      config: decode(config),
    })),
    items: styles.map((entry, index) => {
      const [selector, value] = Array.isArray(entry) ? entry : [null, entry];
      return {
        name: `${name} #${index} ${JSON.stringify(entry)}`,
        selector,
        styles: decode(value),
      };
    }),
  };
}

export function readCorpora(extraFiles = []) {
  const files = readdirSync(FOLDER)
    .filter((file) => file.endsWith('.json'))
    .map((file) => FOLDER + file);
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
