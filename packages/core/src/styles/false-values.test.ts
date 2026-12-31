/**
 * `false`, an empty string and only spaces are no value: a style with one, alone
 * or under a state, writes no declaration. A handler that reads one of them as a
 * value writes its default instead, such as `padding: 8px`, and only under a
 * state map does anyone notice.
 *
 * Every built-in style name is swept, so a new handler is held to the rule too.
 */
import { resetConfig } from '../config';
import { renderStyles } from '../pipeline';
import { formatKeyframesCSS } from '../ssr/format-keyframes';
import { resetStyleWarnings } from '../utils/warnings';

import { STYLE_HANDLER_MAP } from './index';

const STYLE_NAMES = [
  ...Object.keys(STYLE_HANDLER_MAP),
  ...['cursor', 'content', 'gridTemplateColumns', '$size', '#accent'],
];
const DISPLAYS = { gap: 'flex', flow: 'flex' } as Record<string, string>;

describe.each([
  ['false', false],
  ['an empty string', ''],
  ['only spaces', ' \n '],
] as const)('%s writes nothing', (_, value) => {
  it.each(STYLE_NAMES)('%s', (name) => {
    expect(renderStyles({ [name]: value }, '.x')).toEqual([]);
  });

  it.each(STYLE_NAMES)('%s in a state map', (name) => {
    const rules = renderStyles({ [name]: { _: value, hovered: '2x' } }, '.x');

    expect(rules.map((rule) => rule.selector).join(' ')).not.toContain(
      ':not([data-hovered])',
    );
  });

  it.each(STYLE_NAMES)('%s in keyframes', (name) => {
    expect(formatKeyframesCSS('k', { from: { [name]: value } })).toBe(
      '@keyframes k { from {  } }',
    );
  });

  it('leaves out only its own part of a preset', () => {
    const css = renderStyles({ preset: 'h1', fontStyle: value }, '.x')[0];

    expect(css.declarations).toContain('font-weight: var(--h1-font-weight');
    expect(css.declarations).not.toMatch(/(^| )font-style:/);
  });
});

describe('`true`', () => {
  it.each([
    [{ textOverflow: true }, 'text-overflow: ellipsis; white-space: nowrap;'],
    [{ fontStyle: true }, 'font-style: italic;'],
    [{ scrollMargin: true }, 'scroll-margin: 8px;'],
    [{ borderTop: true }, 'border-top: 1px solid var(--border-color);'],
  ])('is the default: %o', (styles, css) => {
    const [rule] = renderStyles(styles, '.x');

    expect(rule.declarations.replace(/ ?overflow: hidden;/, '')).toBe(css);
  });

  it.each([
    ...['display', 'overflow', 'image', 'fontSize', 'lineHeight'],
    ...['letterSpacing', 'textTransform', 'fontWeight', 'fontFamily'],
    ...['whiteSpace', 'background', 'transition', 'fill', 'flow', 'cursor'],
  ])('writes nothing without a default: %s', (name) => {
    const styles = {
      [name]: true,
      ...(name in DISPLAYS && { display: 'flex' }),
    };

    expect(
      renderStyles(styles as never, '.x')
        .map((rule) => rule.declarations)
        .join(' '),
    ).not.toMatch(/true/);
  });
});

describe('a value of the wrong kind', () => {
  it.each(STYLE_NAMES)('is no error: %s', (name) => {
    vi.stubEnv('NODE_ENV', 'development');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    for (const value of [1, 0.2, -3, true, [], ['1x', 2], [{}]] as never[]) {
      renderStyles({ [name]: value }, '.x');
      renderStyles({ [name]: { _: value, hovered: '1x' } }, '.x');
    }

    warn.mockRestore();
    vi.unstubAllEnvs();
  });
});

describe('an empty `content`', () => {
  it.each([{ content: '' }, { content: { _: '""', hovered: '' } }])(
    'has a warning with the right form: %o',
    (styles) => {
      // The rules are cached, so nothing would read the value again.
      resetConfig();
      resetStyleWarnings();
      vi.stubEnv('NODE_ENV', 'development');
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {
        /* noop */
      });

      renderStyles(styles, '.x');

      expect(warn).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining(`write content: '""'`),
      );
      warn.mockRestore();
      vi.unstubAllEnvs();
    },
  );
});
