import { renderStyles } from '../pipeline';
import type { Styles } from '../styles/types';
import { resetStyleWarnings } from '../utils/warnings';

import { colorStyle } from './color';
import {
  backgroundColorStyle,
  fillStyle,
  imageStyle,
  svgFillStyle,
} from './fill';

/** The CSS of a styles object: declarations by selector, without the class. */
function cssOf(styles: Styles) {
  return renderStyles(styles, '.t').map(
    (rule) => `${rule.selector.replace('.t', '')} ${rule.declarations}`,
  );
}

describe('a compound color', () => {
  it('fills one background color', () => {
    expect(fillStyle({ fill: '#surface+#dark.04' })).toEqual({
      'background-color':
        'color-mix(in srgb, var(--dark-color) 4%, var(--surface-color))',
    });
  });
});

describe('a malformed compound', () => {
  it('leaves no declaration rather than the raw input', () => {
    expect(fillStyle({ fill: '#surface+1x' })).toBe(null);
    expect(colorStyle({ color: '#surface+1x' })).toBe(null);
    expect(svgFillStyle({ svgFill: '#surface+1x' })).toBe(null);
  });
});

describe('`none`', () => {
  it.each(['none', 'None', 'none /* flat */'])(
    'is a transparent fill, as in `background`: %s',
    (fill) => {
      expect(cssOf({ fill })).toEqual([' background-color: transparent;']);
    },
  );
});

describe('the plain CSS names', () => {
  it('win over `fill` and `image`', () => {
    expect(cssOf({ fill: '#a', backgroundColor: '#b' })).toEqual([
      ' background-color: var(--b-color);',
    ]);
    expect(cssOf({ image: 'url(a)', backgroundImage: 'url(b)' })).toEqual([
      ' background-image: url(b);',
    ]);
    expect(cssOf({ fill: '#a', image: 'url(a)', background: '#b' })).toEqual([
      ' background: var(--b-color);',
    ]);
  });

  it('win only in the states where they have a value', () => {
    expect(cssOf({ fill: '#a', backgroundColor: { hovered: '#b' } })).toEqual([
      ':where(:not([data-hovered])) background-color: var(--a-color);',
      ':where([data-hovered]) background-color: var(--b-color);',
    ]);
  });

  it('keep the longhands next to `background`', () => {
    expect(
      cssOf({ background: 'url(a)', backgroundSize: 'cover', fill: '#a' }),
    ).toEqual([' background: url(a); background-size: cover;']);
  });

  it('win over `background` in either order', () => {
    const size = { backgroundSize: 'cover' };
    const background = { background: 'url(b)' };
    const css = [' background: url(b); background-size: cover;'];

    expect(cssOf({ ...background, ...size })).toEqual(css);
    expect(cssOf({ ...size, ...background })).toEqual(css);
  });

  it('are not colors that `fill` reads', () => {
    expect(
      cssOf({ backgroundColor: '$base', backgroundClip: '$clip' }),
    ).toEqual([
      ' background-color: var(--base); background-clip: var(--clip);',
    ]);
  });

  it('take the color away with `false`', () => {
    expect(cssOf({ fill: '#a', backgroundColor: false })).toEqual([]);
    expect(cssOf({ image: 'url(a)', backgroundImage: false })).toEqual([]);
    expect(
      cssOf({ fill: '#a', backgroundColor: { _: '#b', hovered: false } }),
    ).toEqual([
      ':where(:not([data-hovered])) background-color: var(--b-color);',
    ]);
  });

  it('keep their floor where a state is `false`', () => {
    expect(
      cssOf({ fill: '#a', backgroundColor: { __: '#b', hovered: false } }),
    ).toEqual([' background-color: var(--b-color);']);
  });
});

describe('`image`', () => {
  it('is a layer over the fill', () => {
    expect(cssOf({ fill: '#surface', image: 'url(a)' })).toEqual([
      ' background-color: var(--surface-color); background-image: url(a);',
    ]);
  });

  it('resolves tokens', () => {
    expect(imageStyle({ image: 'linear-gradient(#a, $b)' })).toEqual({
      'background-image': 'linear-gradient(var(--a-color), var(--b))',
    });
  });
});

describe('what is not one color', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    // A warning is given once, so each test starts from a clean slate.
    resetStyleWarnings();
    vi.stubEnv('NODE_ENV', 'development');
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {
      /* noop */
    });
  });

  afterEach(() => {
    warn.mockRestore();
    vi.unstubAllEnvs();
  });

  it.each([
    '#surface #dark.04',
    '#surface #clear',
    'red rgb(0 0 0 / .1)',
    'red + #dark.04',
  ])('give no CSS with a space between them, and a warning: %s', (fill) => {
    expect(fillStyle({ fill })).toBeNull();
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      `[Tasty] fill="${fill}" is ignored: a background is one color. To ` +
        'paint the second color over the first, join them with a plus and ' +
        'give the second an opacity: "#surface+#dark.04".',
    );
  });

  it.each([
    '#dark 4%, #surface',
    '#dark $hover-weight, #surface',
    '#surface+#dark.04, #accent 10%',
    '#a, #b, #c',
  ])('give no CSS with a comma between them, and a warning: %s', (fill) => {
    expect(fillStyle({ fill })).toBeNull();
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      `[Tasty] fill="${fill}" is ignored: a background is one color. Write ` +
        '"#dark 4%, #surface" as "#surface+#dark.04", and any other mix as ' +
        '"color-mix(in srgb, #dark $weight, #surface)".',
    );
  });

  it.each(['#surface #dark.04', '#dark 4%, #surface'])(
    'give no CSS in `backgroundColor` either, and a warning: %s',
    (backgroundColor) => {
      expect(backgroundColorStyle({ backgroundColor })).toBeNull();
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining(
          `backgroundColor="${backgroundColor}" is ignored: a background is one color.`,
        ),
      );
    },
  );

  it.each([
    'url(a.png)',
    'url(a.png) (#a, #b)',
    'URL(a.png) #a',
    'url(a.png), #a',
    'linear-gradient(#a, #b)',
    'repeating-conic-gradient(#a, #b)',
    'image-set("a.png" 1x)',
    '-webkit-image-set("a.png" 1x)',
    'cross-fade(url(a.png), url(b.png), 50%)',
  ])('an image gives no CSS, and a warning: %s', (value) => {
    const warning =
      'is ignored: a background is one color. Write an image in the ' +
      '`image` style.';

    expect(fillStyle({ fill: value })).toBeNull();
    expect(warn).toHaveBeenLastCalledWith(`[Tasty] fill="${value}" ${warning}`);
    expect(backgroundColorStyle({ backgroundColor: value })).toBeNull();
    expect(warn).toHaveBeenLastCalledWith(
      `[Tasty] backgroundColor="${value}" ${warning}`,
    );
  });

  it.each(['$$brand-gradient(#a)', '$$gradient(#a)'])(
    'a custom function can give a color, whatever its name: %s',
    (value) => {
      const color = value.replace('$$', '--').replace('#a', 'var(--a-color)');

      expect(fillStyle({ fill: value })).toEqual({ 'background-color': color });
      expect(backgroundColorStyle({ backgroundColor: value })).toEqual({
        'background-color': color,
      });
      expect(warn).not.toHaveBeenCalled();
    },
  );

  it('leave the other states and the image', () => {
    expect(
      cssOf({
        fill: { _: '#surface', hovered: '#surface #dark.04' },
        image: 'url(a)',
      }),
    ).toEqual([
      ':where(:not([data-hovered])) background-color: var(--surface-color);',
      ' background-image: url(a);',
    ]);
  });

  it('are fine as one compound color or in `color-mix()`', () => {
    for (const color of [
      '#surface+#dark.04',
      'color-mix(in srgb, #dark $weight, #surface)',
    ]) {
      expect(fillStyle({ fill: color })).not.toBeNull();
      expect(backgroundColorStyle({ backgroundColor: color })).not.toBeNull();
    }

    expect(warn).not.toHaveBeenCalled();
  });

  it('warns about an array', () => {
    expect(fillStyle({ fill: ['red', 'blue'] as never })).toBeNull();
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      '[Tasty] [red,blue]: a style takes one value, not an array.',
    );
  });

  it('give no warning outside development', () => {
    vi.stubEnv('NODE_ENV', 'production');
    fillStyle({ fill: '#surface #dark.04' });
    fillStyle({ fill: '#dark 4%, #surface' });

    expect(warn).not.toHaveBeenCalled();
  });
});
