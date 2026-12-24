// @ts-check
import eslint from '@eslint/js';
import { createJiti } from 'jiti';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

// The Tasty plugin from its source, so a change to a rule applies here without
// building the plugin first.
const tasty = await createJiti(import.meta.url).import(
  './packages/eslint-plugin/src/index.ts',
  { default: true },
);

// `@tastyle/<package>/src/*` exists only in this repository: it lets the tests
// of one package reach the source of another.
const sourceOfAnotherPackage = {
  group: ['@tastyle/*/src/**'],
  message:
    'Only tests and benchmarks can import the source of another package.',
};

// The root has Vue for the tests of core, so an import of it works anywhere.
const vue = {
  regex: '^vue(/|$)',
  message: 'Only the tests of core import Vue. Nothing published does.',
};

export default tseslint.config(
  eslint.configs.recommended,
  tseslint.configs.recommended,
  tseslint.configs.stylistic,
  prettier,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs' },
  },
  {
    files: ['packages/*/src/**/*.{ts,tsx}'],
    ignores: ['**/*.{test,bench}.{ts,tsx}', 'packages/*/src/test/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [sourceOfAnotherPackage, vue] },
      ],
    },
  },
  {
    // These packages work without React.
    files: ['packages/{core,compiler,astro}/src/**/*.{ts,tsx}'],
    ignores: [
      '**/*.{test,bench}.{ts,tsx}',
      'packages/*/src/test/**',
      'packages/astro/src/fixtures/**',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            sourceOfAnotherPackage,
            vue,
            {
              // A `group` of `react` would also match `@tastyle/react`.
              regex: '^react(-dom)?(/|$)',
              message:
                'Only `@tastyle/react` can import React, types included.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.test.ts', '**/*.test.tsx'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  // Dogfood the Tasty ESLint plugin on the repo's own style objects, so the
  // rules stay exercised.
  //
  // Scope note: the plugin recognizes `styles` objects, objects typed as `Styles`
  // and `styles={...}` JSX props. It knows `tasty()` by the package it comes from,
  // and many tests here import it by a path, so coverage is partial.
  {
    files: ['**/*.{ts,tsx}'],
    ...tasty.configs.recommended,
  },
  {
    // This repo *implements and tests* the parser, so its sources necessarily
    // contain exactly the inputs these rules exist to reject. Each rule below is
    // off for a structural reason, not because the finding was inconvenient.
    files: ['**/*.{ts,tsx}'],
    rules: {
      // Tests use arbitrary token names (`#purple`, `#surface`) to exercise token
      // machinery; tasty.config.ts deliberately declares no app tokens.
      'tasty/valid-color-token': 'off',
      'tasty/no-raw-color-values': 'off',
      // Parser and pipeline tests feed deliberately invalid values and units to
      // assert the errors and fallbacks.
      'tasty/valid-value': 'off',
      'tasty/valid-custom-unit': 'off',
      // State-map tests deliberately omit or misorder `_` and `__` to assert
      // the warnings and autocorrection.
      'tasty/require-default-state': 'off',
      'tasty/valid-default-state-order': 'off',
      // The plugin does not know every pseudo-class the parser supports
      // (`:-webkit-autofill`, `:-moz-placeholder`), which tests cover by name.
      'tasty/valid-state-key': 'off',
      // Longhand and unit-conversion handlers can only be tested by using the
      // longhand property and raw pixel values directly.
      'tasty/prefer-shorthand-property': 'off',
      'tasty/consistent-token-usage': 'off',
      // Cannot see through the `as` casts these tests use for sub-element values.
      'tasty/valid-sub-element': 'off',
      // Tests and benchmarks build style objects from parameters (`it.each`,
      // loops over values) to exercise many inputs through one code path.
      'tasty/no-runtime-styles-mutation': 'off',
      // `mergeStyles()` is implemented here, and tests spread style objects to
      // assert where shallow replacement and `mergeStyles()` differ.
      'tasty/no-style-spread': 'off',
      // The parser still supports state conditions inside `$` selectors and
      // the `:not()` spelling of negation, and the pipeline tests cover both.
      'tasty/no-state-in-selector': 'off',
      'tasty/prefer-state-negation': 'off',
    },
  },
  {
    files: ['**/*.test.ts', '**/*.test.tsx'],
    rules: {
      // Tests pass `styles`, `style`, and `className` to Tasty components to
      // assert how instance overrides, inline styles, and class merging behave.
      'tasty/no-styles-prop': 'off',
      'tasty/no-style-prop': 'off',
      'tasty/no-classname-prop': 'off',
      // Pseudo-element tests write states a pseudo-element cannot have, to
      // assert that Tasty drops them with a warning and keeps the default.
      'tasty/no-ignored-pseudo-element-state': 'off',
    },
  },
  {
    // The command line: Node scripts that print their answer.
    files: ['packages/tastyle/bin/**/*.mjs'],
    languageOptions: {
      globals: { console: 'readonly', process: 'readonly', URL: 'readonly' },
    },
    rules: {
      'no-console': 'off',
    },
  },
  {
    // The type fixtures declare values only for the compiler to check.
    ignores: ['**/dist/**', '**/type-tests/**'],
  },
);
