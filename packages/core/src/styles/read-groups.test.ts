/**
 * What a style does with a part of its value that it doesn't read. The default
 * never stands in for a mistake, and every mistake has a warning.
 */
import { configure, resetConfig } from '../config';
import { renderStyles } from '../pipeline';
import { resetStyleWarnings } from '../utils/warnings';

import type { Styles } from './types';

let warn: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  // Drops the cached rules, so that a style warns in each test that has it.
  resetConfig();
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

/** The declarations of a styles object with one rule or none. */
function declarationsOf(styles: Styles): string {
  return renderStyles(styles, '.t')
    .map((rule) => rule.declarations)
    .join(' ');
}

describe('the default', () => {
  it.each<[Styles, string]>([
    [{ padding: 'top' }, 'padding: 8px 0 0 0;'],
    [{ margin: 'left right' }, 'margin: 0 8px;'],
    [{ inset: 'top' }, 'inset: 0 auto auto auto;'],
    [{ scrollMargin: 'top' }, 'scroll-margin: 8px 0 0 0;'],
    [{ scrollPadding: true }, 'scroll-padding: 8px;'],
    [{ blockPadding: 'start' }, 'padding-block: 8px 0;'],
    [{ inlineScrollMargin: 'end' }, 'scroll-margin-inline: 0 8px;'],
    [
      { inlineBorder: 'dashed' },
      'border-inline: 1px dashed var(--border-color);',
    ],
    [
      { radius: 'leaf' },
      'border-radius: var(--sharp-radius) 6px var(--sharp-radius) 6px;',
    ],
    [{ border: 'dashed' }, 'border: 1px dashed var(--border-color);'],
    [{ border: '#a' }, 'border: 1px solid var(--a-color);'],
    [{ outline: 'dotted' }, 'outline: 3px dotted var(--outline-color);'],
    [{ gap: true, display: 'flex' }, 'gap: 8px; display: flex;'],
    [{ width: 'min' }, 'width: auto; min-width: 8px; max-width: initial;'],
    [{ shadow: 'inset' }, 'box-shadow: inset var(--shadow);'],
  ])('is for a value of known words: %o', (styles, css) => {
    expect(declarationsOf(styles)).toBe(css);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('the name of a property', () => {
  it.each<[Styles, string, string]>([
    [{ fill: '##dark' }, '--dark-color', '#dark'],
    [{ fill: '$$size' }, '--size', '$size'],
    [{ fill: '--dark-color' }, '--dark-color', '#dark'],
    [{ backgroundColor: '##dark' }, '--dark-color', '#dark'],
    [{ color: '##dark' }, '--dark-color', '#dark'],
    [{ svgFill: '##dark' }, '--dark-color', '#dark'],
    [{ border: '##dark' }, '--dark-color', '#dark'],
    [{ border: '1bw ##dark' }, '--dark-color', '#dark'],
    [{ shadow: '0 0 1x ##dark' }, '--dark-color', '#dark'],
    [{ padding: '$$size' }, '--size', '$size'],
    [{ width: '$$size' }, '--size', '$size'],
    [{ gap: '1x $$size' }, '--size', '$size'],
    [{ caretColor: '##dark' }, '--dark-color', '#dark'],
    [{ borderColor: '#a ##dark' }, '--dark-color', '#dark'],
    [{ stroke: '$$paint' }, '--paint', '$paint'],
    [{ columnRuleColor: '#a, ##dark' }, '--dark-color', '#dark'],
  ])('is not its value: %o', (styles, name, token) => {
    const [[style, value]] = Object.entries(styles);
    declarationsOf(styles);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      `[Tasty] ${style}="${value}": "${name}" is the name of a property. For its value, write "${token}".`,
    );
  });

  it('is right where a property is named', () => {
    declarationsOf({
      transition: '$$size 1s, ##dark',
      willChange: '$$size',
      transitionProperty: '##dark',
      $other: '$$size',
      anchorName: '$$size',
    });
    declarationsOf({ width: '$$double(1x)', fill: '$$tint(#dark)' });
    declarationsOf({ width: '$size', fill: '#dark', color: '$size' });
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('a word that a style does not know', () => {
  it.each<[Styles, string]>([
    [{ padding: 'none' }, 'padding: none;'],
    [{ padding: 'NaNpx' }, 'padding: NaNpx;'],
    [{ margin: 'foo' }, 'margin: foo;'],
    [{ inset: 'foo' }, 'inset: foo;'],
    [{ left: 'foo' }, 'left: foo;'],
    [{ scrollMargin: 'none' }, 'scroll-margin: none;'],
    [{ scrollPadding: 'none' }, 'scroll-padding: none;'],
    [{ blockPadding: 'none' }, 'padding-block: none;'],
    [{ inlineBorder: 'foo' }, 'border-inline: foo;'],
    [{ radius: 'none' }, 'border-radius: none;'],
    [{ border: 'foo' }, 'border: foo;'],
    [{ borderTop: 'foo' }, 'border-top: foo;'],
    [{ outline: 'foo' }, 'outline: foo;'],
    [{ outlineOffset: 'foo' }, 'outline-offset: foo;'],
    [
      { width: 'contain' },
      'width: contain; min-width: initial; max-width: initial;',
    ],
    [{ minHeight: 'none' }, 'min-height: none;'],
    [{ gap: 'foo', display: 'grid' }, 'gap: foo; display: grid;'],
    [{ shadow: 'foo' }, 'box-shadow: foo;'],
    [{ textOverflow: 'foo' }, 'text-overflow: foo;'],
  ])('is the value when it is alone: %o', (styles, css) => {
    expect(declarationsOf(styles)).toBe(css);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(`this style doesn't know "`),
    );
  });

  it.each<Styles>([
    { fade: 'none' },
    { scrollbar: 'styled' },
    { padding: 'foo top' },
    { border: 'foo top' },
    { radius: 'foo bar' },
  ])('writes nothing where it cannot be the value: %o', (styles) => {
    expect(declarationsOf(styles)).toBe('');
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(`this style doesn't know "`),
    );
  });

  it.each<[Styles, string]>([
    [{ padding: '2x foo' }, 'padding: 16px;'],
    [{ padding: '2x longhand' }, 'padding: 16px;'],
    [{ padding: '2x top, foo right' }, 'padding: 16px 0 0 0;'],
    [{ radius: '2r foo' }, 'border-radius: 12px;'],
    [{ border: '1bw foo #a' }, 'border: 1px solid var(--a-color);'],
    [{ outline: 'foo #a' }, 'outline: 3px solid var(--a-color);'],
    [{ gap: '2x foo', display: 'flex' }, 'gap: 16px; display: flex;'],
    [{ blockMargin: '2x longhand' }, 'margin-block: 16px;'],
  ])('is ignored next to a value: %o', (styles, css) => {
    expect(declarationsOf(styles)).toBe(css);
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(`this style doesn't know "`),
    );
  });

  it('has a warning with the words of the style', () => {
    declarationsOf({ paddingTop: '1x', padding: 'foo' });
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      '[Tasty] padding="foo": this style doesn\'t know "foo". ' +
        'Its words are "top", "right", "bottom", "left".',
    );
  });

  it.each([
    'inherit',
    'initial',
    'unset',
    'revert',
    'revert-layer',
    'revert-rule',
  ])('is not `%s`', (keyword) => {
    expect(declarationsOf({ padding: keyword })).toBe(`padding: ${keyword};`);
    expect(declarationsOf({ radius: `${keyword} top` })).toBe(
      `border-top-left-radius: ${keyword}; border-top-right-radius: ${keyword};`,
    );
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('a part that a style does not read', () => {
  it.each<[Styles, string, string]>([
    // A comma.
    [{ radius: '1r, 0 top' }, 'border-radius: 6px;', 'reads no comma'],
    [
      { width: '50%, 20x' },
      'width: 50%; min-width: initial; max-width: initial;',
      'reads no comma',
    ],
    // A limit next to a value.
    [{ width: '100% max 20x' }, '', '`minWidth` or `maxWidth`'],
    [{ width: 'min 10x, max 20x' }, '', '`minWidth` or `maxWidth`'],
    [{ blockSize: '1x min 2x' }, '', '`minBlockSize` or `maxBlockSize`'],
    [{ gap: '1x, 2x', display: 'flex' }, 'gap: 8px; display: flex;', 'comma'],
    [{ padding: '1,5x' }, 'padding: 40px;', 'needs a direction'],
    [{ blockPadding: '1,5x' }, 'padding-block: 40px;', '"2x start"'],
    [{ fade: '3x, 1x' }, '', 'with a comma, each group needs a direction'],
    [{ fade: '2x, 0 top' }, '', 'with a comma, each group needs a direction'],
    // A slash.
    [{ padding: '1x / 2x' }, 'padding: 8px 16px;', 'reads no slash'],
    [{ outline: '1ow #a / 1x / 2x' }, '', 'reads one slash'],
    [{ radius: '1r/2r' }, 'border-radius: 1r/2r;', 'spaces around the slash'],
    [{ outline: '1ow/1x #a' }, '', 'spaces around the slash'],
    [{ outline: '/ 1x' }, '', 'a value is missing next to the slash'],
    [{ outline: '1ow /' }, '', 'a value is missing next to the slash'],
    [{ place: 'start / center' }, '', 'reads no slash'],
    [{ place: 'start/center' }, '', 'reads no slash'],
    [{ preset: 'h1/strong' }, '', 'write spaces around the slash'],
    [{ radius: '1r / 2r / 3r' }, 'border-radius: 6px / 12px;', 'one slash'],
    [{ radius: '1r / 2r top' }, 'border-radius: 6px 6px 0 0;', 'only between'],
    [{ radius: 'round / 2r' }, 'border-radius: 9999rem;', 'only between'],
    [{ radius: 'inherit / 2r' }, '', 'only between'],
    [{ radius: '1r / 2r foo' }, 'border-radius: 6px / 12px;', 'know "foo"'],
    [{ outline: '1ow / #a' }, '', 'only the offset goes after the slash'],
    [{ outline: '1ow / auto' }, '', 'only the offset goes after the slash'],
    [{ borderTop: '1bw / solid' }, '', 'reads no slash'],
    // Math without parentheses.
    [{ padding: '(1x + 2x) / 2' }, '', 'Put the whole math in parentheses'],
    [{ width: '100% / 3' }, '', 'Put the whole math in parentheses'],
    [{ radius: '(1r + 2px) / 2' }, '', 'Put the whole math in parentheses'],
    [
      { width: '10x - 2x' },
      'width: auto; min-width: 80px; max-width: 16px;',
      'write math in parentheses',
    ],
    [{ padding: '2*(1x)' }, '', 'write math in parentheses'],
    [{ width: '2*(1x + 2x)' }, '', 'write math in parentheses'],
    [{ width: '2*(1x+2x)' }, '', 'write math in parentheses'],
    [{ gap: '-1*calc(1x-2px)' }, '', 'write math in parentheses'],
    [{ padding: '2*var(--space-1-x)' }, '', 'write math in parentheses'],
    [{ padding: 'var(--a)+1x' }, '', 'write math in parentheses'],
    // A word that has a better form.
    [{ width: 'none' }, '', 'Write "auto": only `maxWidth` takes "none"'],
    [{ minHeight: 'none' }, '', 'only `maxHeight` takes "none"'],
    [{ padding: 'none' }, '', 'Write "0", or false for no value.'],
    [{ gap: '1x top' }, '', 'between rows, then between columns: "2x 1x"'],
    [{ justify: 'between' }, '', 'justify="between": write "space-between".'],
    [{ place: 'center evenly' }, '', 'write "space-evenly"'],
    [{ hide: '@mobile' }, '', 'Write a state as a key'],
    [{ hide: 'false' }, '', 'hide="false": write false without quotes.'],
    [{ fill: 'surface' }, '', 'A color token has a "#": "#surface".'],
    [{ color: 'surface' }, '', 'A color token has a "#": "#surface".'],
    [{ svgFill: 'surface' }, '', 'A color token has a "#": "#surface".'],
    [{ color: 'none' }, '', 'Write "transparent", or false for no value.'],
    [{ content: 'Hello' }, '', `content: '"Hello"'`],
    [{ content: '-' }, '', `content: '"-"'`],
    [{ image: 'url(a.png) center' }, '', 'takes only images'],
    [{ image: 'linear-gradient(#a, #b) center' }, '', 'takes only images'],
    [{ image: '#a' }, '', 'takes only images'],
    [{ image: 'url(a.png) url("b.png")' }, '', 'takes only images'],
    [{ image: 'url(a.png) rgb(1 2 3)' }, '', 'takes only images'],
    // A value too many.
    [{ padding: '1x 2x 3x 4x 5x' }, 'padding: 8px 16px 24px 32px;', 'most 4'],
    [{ radius: '1r 2r 3r 4r 5r' }, 'border-radius: 6px 12px 18px 24px;', '4'],
    [
      { radius: '2r round' },
      'border-radius: 9999rem;',
      'write "round" without',
    ],
    [{ borderTop: '1bw 2bw' }, '', 'one width, one line style and one color'],
    [{ border: '0 0 1bw 0' }, '', 'write its name: "1bw bottom"'],
    [{ border: '1bw solid dashed' }, '', 'one width, one line style'],
    [{ outline: '1ow / 1x 2x' }, '', 'outline="1ow / 1x 2x": only the offset'],
    [{ outline: 'auto dashed' }, 'outline: auto;', 'one line style'],
    [{ outline: '2px Hidden #a' }, '', 'CSS has no "hidden" outline'],
    [
      { radius: '1r / 1r 2r 3r 4r 5r' },
      'border-radius: 6px / 6px 12px 18px 24px;',
      'at most 4 values',
    ],
    [{ inset: '1x dock' }, 'inset: 8px;', '"dock" needs a side'],
    [{ scrollbar: 'thin 2x' }, '', 'its width is "thin"'],
    [{ scrollbar: 'none 2x' }, '', '"none" hides the scrollbar'],
    [{ scrollbar: 'thin auto' }, '', 'its width is "thin"'],
    [{ textOverflow: 'ellipsis 3' }, '', 'such as "ellipsis / 3"'],
    [{ textOverflow: 3 }, '', 'such as "ellipsis / 3"'],
    [{ textOverflow: '"—" / 3' }, '', 'only "ellipsis" and "clip" take'],
    [{ textOverflow: 'ellipsis / 2.5' }, '', 'is a whole number'],
    [{ textOverflow: 'ellipsis / foo' }, '', 'only the number of lines goes'],
    [{ textOverflow: 'clip ellipsis' }, '', 'takes one word'],
    [{ shadow: '2x' }, '', 'needs two offsets'],
    [{ shadow: 0 as never }, '', 'needs two offsets'],
    [{ place: 'start end center' }, '', 'at most 2 values'],
    [{ placeItems: 'start end center' }, '', 'at most 2 values'],
    [{ placeContent: '$a / $b' }, '', 'placeContent="$a / $b": this style'],
    [{ align: 'start end' }, '', 'takes one value. For both axes, write'],
    [{ alignItems: 'safe center end' }, '', 'takes one value'],
    [{ justify: 'center, start' }, '', 'reads no comma'],
    [{ alignContent: 'start / end' }, '', 'reads no slash'],
    [{ justifyContent: 'between' }, '', 'write "space-between"'],
    [{ outline: 'hidden' }, '', 'only a border can be "hidden"'],
    [{ outline: '1ow hidden #a' }, '', 'only a border can be "hidden"'],
    [{ gridColumns: '1fr / 2fr' }, '', 'reads no slash'],
    [{ gridColumns: '1fr/2fr' }, '', 'reads no slash'],
    [{ gridRows: '1fr, 2fr' }, '', 'reads no comma'],
    [{ preset: 'h1 strong' }, '', 'such as "h1 / strong italic"'],
    [{ preset: 'h1, h2' }, '', 'one name'],
    [{ preset: 'h1 / foo' }, '', 'one name'],
    [{ preset: 'h1 / strong / italic' }, '', 'one name'],
    [{ preset: 'bold / italic' }, '', 'one name'],
    [{ radius: '1r 2r top' }, 'border-radius: 6px 6px 0 0;', 'at most 1 value'],
    [
      { width: '1x 2x 3x 4x' },
      'width: 8px; min-width: initial; max-width: initial;',
      'at most 3 values',
    ],
    [
      { gap: 'normal 1x 2x', display: 'grid' },
      'gap: normal 8px; display: grid;',
      'at most 2 values',
    ],
    [{ fontSize: '14px / 20px' }, 'font-size: 14px;', 'takes one value'],
    [{ fontSize: '14px/20px' }, '', 'takes one value'],
    [{ fontSize: '14px 20px' }, '', 'takes one value'],
    [{ fontWeight: '700 italic' }, '', 'takes one value'],
    [{ fontWeight: 'bold italic' }, '', 'takes one value'],
    [{ fontStyle: 'italic bold' }, '', 'takes one value'],
    [{ fontStyle: 'oblique italic' }, '', 'takes one value'],
    [{ lineHeight: '1.5, 2' }, '', 'takes one value'],
    [{ letterSpacing: '1px 2px' }, '', 'takes one value'],
    // A property that Tasty defines with a type.
    [{ $transition: '300ms ease-out' }, '', 'takes one <time>'],
    [{ $gap: 'auto' }, '', 'takes one <length>'],
    [{ $gap: '1x, 2x' }, '', 'takes one <length>'],
    [{ $gap: '5' }, '', 'takes one <length>'],
    [{ $radius: '50%' }, '', 'takes one <length>'],
    [{ '$bold-font-weight': 'bold' }, '', 'takes one <number>'],
    // `!important` as a part of the value.
    [{ padding: '1x!important' }, '', 'write it without "!important"'],
    [{ padding: '1x !important' }, '', 'write it without "!important"'],
    [{ place: 'center !important' }, '', 'write it without "!important"'],
    [{ fontSize: '14px !important' }, '', 'write it without "!important"'],
    [{ transition: 'fill .2s !important' }, '', 'write it without'],
    // A number that is no length.
    [{ padding: '16' }, 'padding: 16;', 'a number needs a unit'],
    [{ fontSize: '10' }, 'font-size: 10;', 'a number needs a unit'],
    [{ letterSpacing: '1' }, '', 'a number needs a unit'],
    [{ font: 'bold 14px/1.5 Arial' }, '', 'takes names of fonts'],
    [{ font: 'Source Sans 3, serif' }, '', 'Quote a name with a number'],
    [{ fontFamily: 'Press Start 2P' }, '', 'takes names of fonts'],
    [{ '$font-sans': 'Exo 2, serif' }, '', '$font-sans="Exo 2, serif": this'],
    [{ '$h9-font-family': 'Exo 2' }, '', 'takes names of fonts'],
    [{ border: '1 solid' }, '', 'a number needs a unit'],
    [{ width: '1x 20' }, '', 'a number needs a unit'],
    [{ outline: '1ow / 2' }, '', 'a number needs a unit'],
    // A keyword.
    [{ padding: 'auto' }, 'padding: auto;', `this style doesn't take "auto"`],
    [{ maxWidth: 'auto' }, 'max-width: auto;', `doesn't take "auto"`],
    [{ width: '1x auto' }, '', 'the maximum can\'t be "auto"'],
    [{ margin: 'max-content' }, '', `doesn't take "max-content"`],
    [{ margin: 'auto 0 stretch' }, '', `doesn't take "stretch"`],
    [
      { padding: '-webkit-fill-available' },
      'padding: -webkit-fill-available;',
      `doesn't take "-webkit-fill-available"`,
    ],
    [{ margin: '0 -moz-available' }, '', `doesn't take "-moz-available"`],
    [{ shadow: '0 0 1x #a, inherit' }, '', 'can only be the whole value'],
    [{ shadow: 'none, 0 0 1x #a' }, '', '"none" can only be the whole value'],
    [{ shadow: 'none #a' }, '', '"none" can only be the whole value'],
    [{ fade: 'inherit top' }, '', 'can only be the whole value'],
    [{ border: 'inherit dashed' }, 'border: inherit;', 'be the whole line'],
    [{ outline: 'inherit #a' }, 'outline: inherit;', 'be the whole line'],
    // A color.
    [{ padding: '#a' }, '', 'takes no color'],
    [{ padding: '2x #a' }, 'padding: 16px;', 'takes no color'],
    [{ scrollbar: 'thin #a #b #c' }, '', 'at most 2 colors'],
  ])('has a warning: %o', (styles, css, text) => {
    const declarations = declarationsOf(styles);

    if (css) expect(declarations).toBe(css);
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(text));
  });

  it.each<Styles>([
    { padding: '(1x + 2x) / 2' },
    { width: '100% / 3' },
    { radius: '(1r + 2px) / 2' },
    { padding: '#a' },
  ])('leaves no CSS where nothing is left: %o', (styles) => {
    expect(declarationsOf(styles)).toBe('');
  });

  it.each<Styles>([
    { padding: '1x, 2x top' },
    { inset: '2x 4x bottom dock' },
    { fade: '3x top, 1x bottom' },
    { border: '1bw solid #a, 2bw left' },
    { border: '$w $s $c' },
    { border: 'thick dashed #a' },
    { outline: '1ow dashed #a / 1x' },
    { outline: '2px auto #a / 1x' },
    { radius: '1r 2r 3r 4r / 4r 3r 2r 1r' },
    { radius: '1r 2r leaf' },
    { radius: 'round top' },
    { width: '1x 2x 3x' },
    { width: 'fixed 10x' },
    { width: 'max-content' },
    { width: '(100% / 3)' },
    { maxWidth: 'none' },
    { shadow: 'inset 0 1x 2x #a, 0 1x 2x 3x #b' },
    { shadow: 'none' },
    { scrollbar: 'auto stable #a #b' },
    { scrollbar: 'thin $thumb-color $track-color' },
    { gap: 'normal', display: 'grid' },
    { gap: 'normal 1x', display: 'grid' },
    { padding: 16 },
    { padding: '0' },
    { margin: 'auto' },
    { inset: 'auto 0' },
    { width: 'auto' },
    { width: '1x auto 2x' },
    { width: '-webkit-fill-available' },
    { minWidth: '-moz-available' },
    { padding: '-webkit-calc(1px + 2px)' },
    { maxHeight: 'min-content' },
    { shadow: '0 1x 2x 3x $ring' },
    { shadow: 'inherit' },
    { borderTop: 'thin solid $c' },
    { place: 'start end' },
    { place: 'safe center last baseline' },
    { align: 'safe center', justifyItems: 'legacy left' },
    { alignItems: 'Last Baseline', justify: '($justify, center)' },
    { align: true, justifyContent: 'center !important' },
    { border: 'hidden' },
    { gridColumns: '[a] minmax(0, 1fr) [b] repeat(2, 1fr)', gridRows: 3 },
    { gridTemplate: 'auto / 1fr' },
    { fontStyle: 'oblique 10deg', fontWeight: 'bold !important' },
    { fontStyle: 'oblique $angle', lineHeight: 'normal' },
    { fontSize: 'clamp(1rem, 2vw, 3rem)', lineHeight: '(1em * 1.5)' },
    { $transition: '.2s', $gap: '1em', $radius: '(1x + 2px)' },
    { $transition: '$slow', $gap: 'inherit', $radius: '0' },
    { $gap: '1x !important', $size: '1x auto', $other: '300ms ease-out' },
    { preset: 'h1 / Strong italic' },
    { preset: 'bold italic' },
    { preset: '2xl' },
    { preset: 'inherit / tight' },
    { textOverflow: 'ellipsis / 3' },
    { textOverflow: 'ellipsis / $lines' },
    { textOverflow: '"…"' },
    { gridArea: '1 / 2 / 3 / 4' },
    { translate: '1x, 2x' },
    { justify: 'space-between', align: '$between' },
    { hide: true },
    { fill: 'Canvas', color: 'currentColor' },
    { fill: 'none' },
    { svgFill: 'none' },
    { svgFill: 'context-stroke' },
    { svgFill: 'url(#a) none' },
    { content: 'none' },
    { content: 'open-quote' },
    { content: 'attr(title)' },
    { content: '$text' },
    { content: "'a' / 'b'" },
    { content: 'inherit' },
    { image: 'none' },
    { image: '$image' },
    { image: 'url("a (1) b.png"), linear-gradient(#a, #b)' },
    { fontSize: '1x', letterSpacing: '0', lineHeight: '1.5' },
    { font: '"Source Sans 3", Font2, serif' },
    { font: '$font-sans', fontFamily: '($font-sans, Arial)' },
    { '$font-mono': '"Exo 2", serif', '$gap-font-size': '2x' },
    { font: String.raw`Exo\ 2, Bob\'s` },
  ])('has none in a right value: %o', (styles) => {
    declarationsOf(styles);
    expect(warn).not.toHaveBeenCalled();
  });

  it('has none for the result of a function', () => {
    configure({
      polyfills: { functions: true },
      functions: { $$glow: { args: ['$color'], result: '0 0 1x $color' } },
    });

    expect(declarationsOf({ shadow: '$$glow(red), $$glow(blue)' })).toBe(
      'box-shadow: 0 0 8px red,0 0 8px blue;',
    );
    expect(warn).not.toHaveBeenCalled();
  });

  describe('with a unit that is a custom property', () => {
    beforeEach(() => configure({ units: { x: 'var(--gap)' } }));

    it.each<[Styles, string, string]>([
      [
        { shadow: '0 1x 2x 1x 1x' },
        'box-shadow: 0 var(--gap) calc(2 * var(--gap)) var(--gap);',
        'at most 4 values',
      ],
      [{ shadow: '1x' }, '', 'needs two offsets'],
      [{ border: '1x 1x' }, '', 'one width, one line style and one color'],
    ])('has a warning: %o', (styles, css, text) => {
      const declarations = declarationsOf(styles);

      if (css) expect(declarations).toBe(css);
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining(text),
      );
    });

    it('still takes a color that only the browser knows', () => {
      expect(declarationsOf({ shadow: '0 1x 2x 1x $ring' })).toBe(
        'box-shadow: 0 var(--gap) calc(2 * var(--gap)) var(--gap) var(--ring);',
      );
      expect(warn).not.toHaveBeenCalled();
    });
  });

  it.each<Styles>([
    { fontFamily: "Bob's Font" },
    { font: "Bob's Font" },
    { display: 'flex"' },
    { textTransform: 'uppercase"' },
    { whiteSpace: 'nowrap /* a' },
    { content: '"→' },
    { textOverflow: '"…' },
    { gridAreas: '"a b' },
    { gridColumns: '[full-start 1fr' },
    { image: 'url("a.png)' },
    { shadow: "it's" },
    { $quote: "it's" },
    { '#quote': "it's" },
  ])('leaves out a value that takes the next style with it: %o', (styles) => {
    expect(declarationsOf({ ...styles, opacity: '1' })).toBe('opacity: 1;');
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/ is ignored: a .+ is (missing|not closed)/),
    );
  });

  it('has no warning in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    declarationsOf({ padding: 'none', radius: '1r, 2r' });
    expect(warn).not.toHaveBeenCalled();
  });
});
