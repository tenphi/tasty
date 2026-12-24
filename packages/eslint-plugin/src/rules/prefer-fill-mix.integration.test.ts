import { Linter } from 'eslint';
import { renderStyles } from '@tastyle/react';
import { describe, expect, it, vi } from 'vitest';
import plugin from '../index.js';
import { recommended } from '../configs.js';

/**
 * Tasty 3 painted both colors of a `fill`, and `fill` takes one now. So each fix
 * has to render the color that Tasty 3 painted, and pass the rest of the
 * recommended set.
 */
const linter = new Linter();
const config = [
  {
    files: ['**/*.js'],
    plugins: { tasty: plugin as never },
    rules: recommended as never,
  },
] as never;

function lintFixed(fill: string) {
  const code = `import { tasty } from '@tastyle/react';\ntasty({ styles: { fill: '${fill}' } });\n`;
  const { output } = linter.verifyAndFix(code, config, 'file.js');

  return {
    fixed: output.match(/fill: '([^']*)'/)?.[1],
    messages: linter.verify(output, config, 'file.js'),
  };
}

/** The declarations Tasty renders, with the spaces after commas restored. */
function render(fill: string): string {
  return renderStyles({ fill }).rules[0].declarations.replace(/,\s*/g, ', ');
}

describe('prefer-fill-mix fixes', () => {
  // The last column is what Tasty 3.27.1 rendered for the first one.
  it.each([
    [
      '#black 4%, #white',
      '#white+#black.04',
      'color-mix(in srgb, var(--black-color) 4%, var(--white-color))',
    ],
    [
      '#black 4.5%, #white.5',
      '#white.5+#black.045',
      'color-mix(in srgb, var(--black-color) 4.5%, color-mix(in oklab, var(--white-color) 50%, transparent))',
    ],
    [
      '#black 4%, #white+#black.1',
      '#white+#black.1+#black.04',
      'color-mix(in srgb, var(--black-color) 4%, color-mix(in srgb, var(--black-color) 10%, var(--white-color)))',
    ],
    [
      '#black ($hover * 100%), #white',
      '#white+#black.$hover',
      'color-mix(in srgb, var(--black-color) calc(var(--hover) * 100%), var(--white-color))',
    ],
    [
      '#black $hover-weight, #white',
      'color-mix(in srgb, #black $hover-weight, #white)',
      'color-mix(in srgb, var(--black-color) var(--hover-weight), var(--white-color))',
    ],
    [
      '#black, #white',
      'color-mix(in srgb, #black, #white)',
      'color-mix(in srgb, var(--black-color), var(--white-color))',
    ],
    [
      '#clear 10%, #white',
      'color-mix(in srgb, #clear 10%, #white)',
      'color-mix(in srgb, transparent 10%, var(--white-color))',
    ],
  ])('fixes %s to %s, the same CSS as in Tasty 3', (mix, expected, color) => {
    const { fixed, messages } = lintFixed(mix);

    expect(fixed).toBe(expected);
    expect(messages).toEqual([]);
    expect(render(expected)).toBe(`background-color: ${color};`);
  });

  // Tasty 3 painted the second color as a `background-image` layer. The last
  // column is the one color that a browser makes of the two layers: an opaque
  // color at alpha `a` over the base is a mix with weight `a` in sRGB.
  it.each([
    [
      '#white #black.04',
      '#white+#black.04',
      'color-mix(in srgb, var(--black-color) 4%, var(--white-color))',
    ],
    [
      '#white+#black.04 #black.1',
      '#white+#black.04+#black.1',
      'color-mix(in srgb, var(--black-color) 10%, color-mix(in srgb, var(--black-color) 4%, var(--white-color)))',
    ],
    [
      '#white.5 #black.$hover',
      '#white.5+#black.$hover',
      'color-mix(in srgb, var(--black-color) calc(var(--hover) * 100%), color-mix(in oklab, var(--white-color) 50%, transparent))',
    ],
    ['#white #clear', '#white', 'var(--white-color)'],
  ])('fixes %s to %s, the color of both layers', (layers, expected, color) => {
    const { fixed, messages } = lintFixed(layers);

    expect(fixed).toBe(expected);
    expect(messages).toEqual([]);
    expect(render(expected)).toBe(`background-color: ${color};`);
  });
});

describe('what the rule reports', () => {
  const messages = (fill: string) =>
    linter
      .verify(
        `import { tasty } from '@tastyle/react';\ntasty({ styles: { fill: '${fill}' } });\n`,
        [
          {
            files: ['**/*.js'],
            plugins: { tasty: plugin as never },
            rules: { 'tasty/prefer-fill-mix': 'error' },
          },
        ],
        'file.js',
      )
      .map(({ message }) => message);

  it.each([
    ['#a #b.04', true],
    ['#a #b #c', true],
    ['#a / #b', true],
    ['#a #b !important', true],
    ['#a transparent', true],
    ['currentColor #a', true],
    ['var(--a-color) red', true],
    ['($a, #b) (#a, 1x)', true],
    ['var(--a, #b) okhsl(200 50% 50%)', true],
    ['#a, #b', true],
    ['#a 4%, #b !important', true],
    ['#a, #b, #c', true],
    ['url(/a.png), #a', true],
    ['#a', false],
    ['#a+#b.04', false],
    ['#a !important', false],
    ['($a, #b)', false],
    ['(#a, #b)', false],
    ['$a', false],
    ['light-dark(#a, #b)', false],
    ['color-mix(in srgb, #a, #b)', false],
    ['transparent', false],
    ['inherit', false],
  ])('is what the engine ignores: %s', (fill, ignored) => {
    expect(renderStyles({ fill }).rules.length === 0).toBe(ignored);
    expect(messages(fill).length === 1).toBe(ignored);
  });

  // The engine keeps what it rendered, so these values are in no other test.
  it.each(['#x #y', '#x, #y, #z'])(
    'comes with the advice of the engine: %s',
    (fill) => {
      vi.stubEnv('NODE_ENV', 'development');
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {
        /* noop */
      });
      renderStyles({ fill });
      const [[warning]] = warn.mock.calls;
      warn.mockRestore();
      vi.unstubAllEnvs();

      const [, advice] = String(warning).split(
        'a background is one color. ',
      );
      expect(messages(fill)[0]).toContain(advice.replaceAll('"', "'"));
    },
  );
});
