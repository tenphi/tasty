/**
 * Two components with a function of one name, for the polyfill of functions. The
 * browser, both server renders and the compiler give each one its own.
 */
import type { TastyConfig } from '../config';

export const functionConfig = {
  polyfills: { functions: true },
  replaceTokens: { $grown: '$$grow(10px)' },
} satisfies Partial<TastyConfig>;

/** What can bring the call of a function, with a value that does. */
export const functionCalls: [title: string, value: string][] = [
  ['a value', '$$grow(10px)'],
  ['another function', '$$outer(10px)'],
  ['a token', '$grown'],
];

export const growing = (value: string, factor: number) => ({
  padding: value,
  animation: 'grow 1s',
  '@keyframes': { grow: { to: { padding: value } } },
  '@function': {
    $$outer: { args: ['$v'], result: '$$grow($v)' },
    $$grow: { args: ['$v'], result: `(${factor} * $v)` },
  },
});

/** The factors in the rule of the padding and in the keyframes of a component. */
export function factorsIn(css: string, className: string): string[] {
  const rules = className
    .split(' ')
    .map((name) => css.split(`.${name}.${name} {`)[1])
    .join('\n');
  const keyframes = css.split(
    `@keyframes ${/animation: ([\w-]+)/.exec(rules)?.[1]} {`,
  )[1];
  return [rules, keyframes].map(
    (part) => /padding: calc\((\d) \* 10px\)/.exec(part)?.[1] ?? '',
  );
}
