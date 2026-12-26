/**
 * Updates `tasty.config`, which the ESLint plugin reads, and the files that it
 * extends. An old `requires` stops the linter, so it is changed or reported.
 */
import { posix } from 'node:path';
import { hasCode, keyOf, textOf, unwrap } from './syntax.mjs';

export const LINT_CONFIG_NOTES = {
  requires:
    "requires in tasty.config is a range of @tastyle/eslint-plugin now, whose first version is 4.0.0. Another range stops the linter. Write '>=4.0.0'.",
  funcs: 'funcs in tasty.config is functions now, and there are both here.',
};

/** `extends` with a path: `./base.json`, or `@acme/lint/base.json`. */
const EXTENDS = /\bextends['"]?\s*:\s*(['"])(.+?)\1/;

/**
 * The paths of the configs: each `tasty.config`, the files that it extends, and
 * code that has the type of a config.
 *
 * @param {Map<string, string>} texts Path → text.
 * @param {Map<string, string>} folders The name of a package → its folder.
 */
export function findLintConfigs(texts, folders) {
  const configs = new Set(
    [...texts.keys()].filter(
      (path) =>
        /(^|\/)tasty\.config\.([cm]?[jt]s|json)$/.test(path) ||
        (hasCode(path) && /\bTastyValidationConfig\b/.test(texts.get(path))),
    ),
  );
  // It grows while it is read, because a base can extend another one.
  for (const path of configs) {
    const target = EXTENDS.exec(texts.get(path))?.[2];
    if (!target) continue;
    const name = [...folders.keys()].find((name) =>
      target.startsWith(`${name}/`),
    );
    const file = name
      ? posix.join(folders.get(name), target.slice(name.length))
      : posix.join(posix.dirname(path), target);
    const base = ['', '.ts', '.js', '.mjs', '.json']
      .map((extension) => file + extension)
      .find((candidate) => texts.has(candidate));
    if (base) configs.add(base);
  }
  return configs;
}

/** A range without an upper end, such as `*` or `>=1.20.0`. */
const OPEN_RANGE = /^\s*(\*|(>=?\s*[\d.]+\s*)+)$/;

/** A visitor for `walk()`, for the tree of a `tasty.config`. */
export function createLintConfigVisitor(text, { edits, notes }) {
  return function visit(node, parents) {
    if (node.type !== 'ObjectProperty') return;
    const key = keyOf(node);
    if (key === 'funcs') {
      const { start, end } = node.key;
      if (
        parents.at(-1).properties.some((prop) => keyOf(prop) === 'functions')
      ) {
        notes.push({ kind: 'funcs', start, node });
      } else {
        const quote = node.key.type === 'Identifier' ? '' : text[start];
        const name = `${quote}functions${quote}`;
        edits.push({
          start,
          end,
          text: node.shorthand ? `${name}: funcs` : name,
        });
      }
    } else if (key === 'requires') {
      const value = unwrap(node.value);
      const range = textOf(value);
      const { start, end } = value;
      if (range === null) notes.push({ kind: 'requires', start, node });
      else if (!range.split('||').some((part) => OPEN_RANGE.test(part))) {
        edits.push({ start: start + 1, end: end - 1, text: '>=4.0.0' });
      }
    }
  };
}
