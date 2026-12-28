import { RuleTester } from '@typescript-eslint/rule-tester';
import rule from './valid-radius-shape.js';

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2024,
    sourceType: 'module',
  },
});

const wrap = (radius: string) => `
        import { tasty } from '@tastyle/react';
        tasty({ styles: { radius: '${radius}' } });
      `;

/** A word that Tasty doesn't know, and the shape that is meant, if it's clear. */
const unknown = (
  word: string,
  suggestion?: string,
  advice = 'Its words are "top", "right", "bottom", "left", "top-left", "top-right", "bottom-right", "bottom-left", "leaf", "backleaf", "round", "ellipse".',
) => ({
  code: wrap(word),
  errors: [
    {
      messageId: 'tastyWarning' as const,
      data: {
        warning: `radius="${word}": this style doesn't know "${word}". ${advice}`,
      },
      suggestions: suggestion
        ? [
            {
              messageId: 'replaceWithShape' as const,
              data: { shape: word, suggestion },
              output: wrap(suggestion),
            },
          ]
        : [],
    },
  ],
});

tester.run('valid-radius-shape', rule, {
  valid: [
    wrap('round'),
    wrap('Round'),
    wrap('leaf'),
    wrap('inherit'),
    wrap('1r'),
    wrap('4px 8px'),
    // A direction or more words: `valid-directional-modifier` and
    // `valid-value` report those.
    wrap('1r rount'),
    // Not styles.
    `const obj = { radius: 'rount' };`,
  ],
  invalid: [
    unknown('rount', 'round'),
    unknown('xyz'),
    unknown('none', undefined, 'Write "0", or false for no value.'),
  ],
});
