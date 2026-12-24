/**
 * Updates `tasty.config`, which the ESLint plugin reads, and the files of code
 * that it extends. An old `requires` stops the linter, so it is changed or
 * reported. In a JSON file that `tasty.config` extends, it is neither.
 */
import { hasCode, keyOf, textOf, unwrap } from './syntax.mjs';

export const LINT_CONFIG_NOTES = {
  requires:
    "requires in tasty.config is a range of @tastyle/eslint-plugin now, whose first version is 4.0.0. Another range stops the linter. Write '>=4.0.0'.",
  funcs: 'funcs in tasty.config is functions now, and there are both here.',
};

/** Whether the file is a `tasty.config`, or one that its `extends` can name. */
export function isLintConfig(text, path) {
  return (
    /(^|\/)tasty\.config\.([cm]?[jt]s|json)$/.test(path) ||
    (hasCode(path) && /\bTastyValidationConfig\b/.test(text))
  );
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
