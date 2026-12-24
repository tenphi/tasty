/**
 * What the corpora can't hold: style functions, configurations with functions
 * in them, component options, and `tastyStatic()` across files.
 */
import { createElement } from 'react';

/** Each one gets the API of the build that it configures. */
export const configurations = {
  defaults: () => ({}),

  everything: ({ okhslPlugin, okhstPlugin }) => ({
    namePrefix: 'app-',
    plugins: [okhslPlugin(), okhstPlugin()],
    units: { q: (amount) => `calc(${amount} * 3px)`, u: '7px' },
    functions: {
      toDouble: (groups) =>
        `calc(${groups[0]?.output ?? groups[0]?.input ?? '1px'} * 2)`,
    },
    handlers: {
      fill: ({ fill }) =>
        fill && { 'background-color': String(fill), '--filled': '1' },
      glow: ({ glow }) => glow && { 'box-shadow': `0 0 ${glow} red` },
    },
    propHandlers: {
      tone: ({ tone, ...props }) => ({ ...props, fill: `#${tone}` }),
    },
    baseStyleProps: ['shadow'],
    states: { '@narrow': '@media(w < 500px)' },
    presets: { t9: { fontSize: '99px', lineHeight: '1.1', fontWeight: 300 } },
    replaceTokens: { $big: '9x' },
    keyframes: { fade: { from: { opacity: 0 }, to: { opacity: 1 } } },
    properties: { $turn: { syntax: '<angle>', initialValue: '0deg' } },
    fontFaces: { Inter: { src: 'url(/inter.woff2)', fontWeight: '400' } },
    counterStyles: {
      dash: { system: 'cyclic', symbols: '"-"', suffix: '" "' },
    },
    globalStyles: { body: { margin: 0, fill: '#surface' } },
  }),

  functionsPolyfill: () => ({
    polyfills: { functions: true },
    autoPropertyTypes: false,
  }),

  batched: () => ({ batchInjection: true }),
};

/** A page that uses the whole component API and every style function. */
export function createPage(tasty) {
  const Card = tasty.tasty({
    as: 'section',
    styles: {
      padding: '2q',
      glow: '3px',
      fill: { '': 'okhsl(200 50% 50%)', '@narrow': '#purple' },
      border: true,
      width: 'toDouble(2x)',
      preset: 't9',
      gap: '$big',
      animation: 'fade 1s',
      $turn: '10deg',
      '@keyframes': {
        blink: { '0%': { fill: '#dark' }, '100%': { fill: '#light' } },
      },
      '@function': {
        $$negative: { args: ['$value'], result: '(-1 * $value)' },
      },
      margin: '$$negative(10px) top',
      '@properties': { $size: { syntax: '<length>', initialValue: '1px' } },
      Icon: {
        animation: 'blink 2s',
        color: {
          '': '#text',
          'hovered & !@parent(disabled)': '#purple.5',
        },
      },
    },
    variants: {
      default: {},
      danger: {
        color: '#danger',
        border: { '': '1bw #danger', ':hover': '2bw #danger' },
      },
    },
    styleProps: ['width', 'fill'],
    modProps: { isOpen: Boolean, size: ['small', 'large'] },
    tokenProps: { progress: '$progress' },
    elements: { Icon: 'i', Title: { as: 'h3' } },
  });

  const QuietCard = tasty.tasty(Card, {
    styles: { padding: '1x', Icon: { color: '#dark' } },
    variants: { quiet: { opacity: '.5' } },
  });

  function StyleFunctions({ gap }) {
    const { className } = tasty.useStyles({
      gap,
      color: { '': '#text', '@media(w < 600px)': '#purple' },
    });

    tasty.useGlobalStyles('.article h1, .article h2::before', {
      preset: 'h1',
      color: { '': '#text', ':hover': '#purple' },
    });
    tasty.useGlobalStyles('.replaced', { margin: gap }, { id: 'replaced' });
    tasty.useRawCSS('.raw { color: red; }');
    tasty.useRawCSS(() => '.raw-factory { color: blue; }', ['key']);
    tasty.useProperty('$spin', { syntax: '<angle>', initialValue: '0deg' });
    tasty.useFontFace('Mono', { src: 'url(/mono.woff2)' });
    tasty.useFunction('$$half', {
      args: ['$value'],
      result: 'calc(var(--value) / 2)',
    });

    const names = [
      tasty.useKeyframes(
        { from: { opacity: 0 }, to: { opacity: 1, transform: 'scale(2)' } },
        { name: 'pop' },
      ),
      tasty.useKeyframes({ from: { width: '1x' }, to: { width: '2x' } }),
      // With equal deps, the second factory does not run.
      ...['1x', '2x'].map((height) =>
        tasty.useKeyframes(() => ({ to: { height } }), ['key'], {
          name: 'grow',
        }),
      ),
      tasty.useCounterStyle(
        { system: 'cyclic', symbols: '"*"' },
        { name: 'star' },
      ),
      tasty.useCounterStyle({ system: 'cyclic', symbols: '"-"' }),
    ];

    return createElement('p', { className }, names.join(' '));
  }

  /** `updated` gives every part of the page another value. */
  return function Page({ updated = false }) {
    return createElement(
      'main',
      null,
      createElement(StyleFunctions, { gap: updated ? '2x' : '1x' }),
      createElement(
        Card,
        {
          variant: updated ? 'default' : 'danger',
          isOpen: !updated,
          size: updated ? 'small' : 'large',
          progress: updated ? '4x' : '3x',
          width: updated ? '6x' : '5x',
        },
        createElement(Card.Icon),
        createElement(Card.Title),
      ),
      createElement(Card, {
        fill: '#purple.2',
        tokens: { '#accent': updated ? '#danger' : '#purple' },
        style: { top: 1 },
      }),
      createElement(QuietCard, {
        variant: 'quiet',
        // Props that only the `everything` configuration knows.
        tone: 'purple',
        shadow: updated ? '2x' : '1x',
        styles: { margin: updated ? '1x' : 'auto' },
        mods: { hovered: !updated },
      }),
      updated ? null : createElement(Card),
    );
  };
}

export const staticConfig = {
  recipes: { card: { radius: '1r' } },
  keyframes: { fade: { from: { opacity: 0 } } },
  tokens: { $gap: '8px' },
  globalStyles: { html: { color: '#text' } },
};

/** Two modules, the second one with bases from the first. */
export const createStaticModules = (staticImport) => ({
  'base.js': `
    import { tastyStatic } from '${staticImport}';
    export const base = tastyStatic({
      padding: '2x',
      border: true,
      color: { '': '#text', hovered: '#purple' },
      Icon: { width: '3x' },
    });
  `,
  'page.js': `
    import { tastyStatic } from '${staticImport}';
    import { base } from './base.js';
    tastyStatic('body, .article::before', {
      margin: 0,
      fill: { '': '#surface', '@media(prefers-color-scheme: dark)': '#dark' },
    });
    export const card = tastyStatic(base, {
      color: '#danger',
      Icon: { width: '4x' },
    });
    export const fadingCard = tastyStatic(card, {
      recipe: 'card',
      animation: 'fade 1s',
    });
    export const spinner = tastyStatic({
      animation: 'spin 2s',
      '@keyframes': { spin: { to: { rotate: '360deg' } } },
      '@font-face': { Icons: { src: 'url(icons.woff2)' } },
    });
  `,
});
