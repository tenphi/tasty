/**
 * What v4 renders in another way than 3.27.1 on purpose, as changes to the
 * code of one side. With them, both sides render the same.
 *
 * Each entry is `[from, to]`: every `from` in the built code of the side
 * becomes `to`, both plain text. The entries apply in order. A comment says why
 * v4 differs.
 */

/** Gives 3.27.1 what v4 does in another way. */
export const publishedChanges = [
  // Generated names differ, so that 3.27.1 and v4 can be on one page: another
  // hash, which also tells `2rem` from `40em`, more digits for the names of
  // `tastyStatic()`, and other letters in the names with a counter.
  ['let hash = 5381;', 'let hash = 2166136261;'],
  [
    'hash = (hash << 5) + hash + str.charCodeAt(i) | 0;',
    'hash = Math.imul(hash ^ str.charCodeAt(i), 16777619);',
  ],
  ['.digest("hex").slice(0, 6)', '.digest("hex").slice(0, 8)'],
  ['return `${prefix}k${suffix}`;', 'return `${prefix}kf${suffix}`;'],
  ['return `${prefix}c${suffix}`;', 'return `${prefix}cs${suffix}`;'],

  // Classes of `tastyStatic()` keep `@starting-style`: without it, the start of
  // a transition overrides the style itself. tenphi/tasty#596.
  [
    '.join(", ")} { ${rule.declarations} }`;',
    '.join(", ")} { ${rule.startingStyle ? `@starting-style { ${rule.declarations} }` : rule.declarations} }`;',
  ],

  // The page of a server render works as it should, so there is no warning.
  [
    'warnOnce("ssr-globals-skip", "[Tasty] SSR styles detected — skipping client-side global CSS injection to avoid duplicates.");',
    '',
  ],
  // Each color that can't be read has its own warning, not only the first ten.
  ['const MAX_COLOR_WARNINGS = 10;', 'const MAX_COLOR_WARNINGS = Infinity;'],
  // The prefix was there twice.
  ['warn("[Tasty] batchInjection', 'warn("batchInjection'],
  // A browser has to reject a selector for another browser.
  [
    'if (process.env.NODE_ENV !== "production") console.warn("[Tasty] Browser rejected CSS rule:", singleRule',
    'if (!/:-(moz|webkit|ms)-/.test(sel)) console.warn("[Tasty] Browser rejected CSS rule:", singleRule',
  ],
  [
    'if (!(fullRule.startsWith("@property ")',
    'if (!/:-(moz|webkit|ms)-/.test(rule.selector) && !(fullRule.startsWith("@property ")',
  ],
];

/** Takes from the current build what 3.27.1 can't have. */
export const currentChanges = [];
