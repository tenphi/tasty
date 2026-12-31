/**
 * `tastyle migrate` against both engines: code of Tasty 3 must give the same
 * CSS in the published 3.27.1 as in today's packages after the command.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { transformSync } from '@babel/core';
import * as v4 from '@tastyle/react';
import * as jsxRuntime from 'react/jsx-runtime';
import * as reactDom from 'react-dom/server';
import * as v3 from 'tasty-v3';
import v3Plugin from 'tasty-v3/babel-plugin';
import * as v3Server from 'tasty-v3/ssr';
import ts from 'typescript';

import v4Plugin from '../packages/compiler/src/zero/babel';
import * as v4Server from '../packages/react/src/ssr/index';
import { migrateSource } from '../packages/tastyle/bin/migrate/source.mjs';

const MODULES: Record<string, unknown> = {
  'react/jsx-runtime': jsxRuntime,
  'react-dom/server': reactDom,
  '@tenphi/tasty': v3,
  '@tenphi/tasty/ssr': v3Server,
  '@tastyle/react': v4,
  '@tastyle/react/ssr': v4Server,
};

const PROJECT = {
  inTasty: true,
  libraries: new Set<string>(),
  lintConfigs: new Set<string>(),
};

/** The state maps of an app, in the ways that code writes them. */
const APP = `
import { configure, mergeStyles, tasty, useGlobalStyles, type Styles } from '@tenphi/tasty';
import { createServerStyleCollector, runWithCollector } from '@tenphi/tasty/ssr';
import { renderToString } from 'react-dom/server';

configure({
  states: { '@phone': '@media(w < 600px)', '@calm': '@root(quiet | slow & !fast)' },
  recipes: { panel: { radius: { '': '2r', '@phone': '1r' }, order: { '': 1, '@phone': 2 } } },
  tokens: { '$pad': { '': '2x', '@phone': '1x' }, '$rim': { '': undefined, '@phone': '1x' } },
});

const ACTIVE = 'pressed, selected';
const GAPS = { "": '2x', 'size=small': '1x' };

const cardStyles: Styles = {
  recipe: 'panel',
  gap: GAPS,
  fill: { '': '#surface', hovered: '#surface+#dark.04', 'hovered & selected': '#purple' },
  // With a default below it, a state without a value has the default.
  padding: { '_': '1x', hovered: null, '@phone': '0' },
  margin: { '': 0, 'hovered | :focus & !disabled': '1x', [\`\${ACTIVE} & @phone\`]: '2x' },
  opacity: { '': 1, '@calm': 0.8 },
  // An undefined default replaces what is below it, and has no value.
  order: { '': undefined, hovered: 3 },
  zIndex: { '': 1, '@phone': 2 },
  inset: { _: 'auto', ['']: '0 auto', '@supports(position: sticky) & stuck': '1x' },
  Title: { color: { '': '#dark', ':hover': '#purple', '@own(focused)': '#text' } },
  '&::before': { content: '""', opacity: { '': 0, '@parent(hovered)': 1 } },
};

const Card = tasty({
  as: 'section',
  styles: cardStyles,
  variants: { default: {}, danger: { fill: { '': '#danger', hovered: '#danger.8' }, zIndex: { '': undefined, selected: 3 } } },
  elements: { Title: 'h2' },
  styleProps: ['width'],
});
const WideCard = tasty(Card, {
  styles: mergeStyles(
    { padding: cardStyles.padding, margin: { '': '1x', hovered: '2x' } },
    { padding: { _: '4x' }, margin: { hovered: '3x' } },
  ),
});
// In first styles, a null keeps out the value of the recipe next to it.
const Note = tasty({ styles: { recipe: 'panel', radius: null, Text: { recipe: 'panel', order: null } } });

function Page() {
  useGlobalStyles('body', { color: { '': '#dark', '@media(prefers-contrast: more)': '#black' } });
  return (
    <WideCard variant="danger" mods={{ hovered: true }} width={{ '': '20x', '@phone': '100%' }}>
      <Card styles={{ recipe: 'panel', radius: null, border: { _: '1bw', hovered: false }, zIndex: { '': undefined, hovered: 4 } }}><Card.Title>A</Card.Title></Card>
      <Note />
    </WideCard>
  );
}

export function renderPage() {
  const collector = createServerStyleCollector();
  const html = runWithCollector(collector, () => renderToString(<Page />));
  return { css: html + '\\n' + collector.getCSS(), names: collector.getRenderedClassNames() };
}
`;

const STATIC = `
import { tastyStatic } from '@tenphi/tasty/static';

const button = tastyStatic({
  recipe: 'panel',
  opacity: null,
  padding: { _: '1x', wide: null, '@media(w < 600px)': '0' },
  fill: { '': '#surface', hovered: '#purple' },
  order: { '': 1, wide: 2 },
});
export const names = [button, tastyStatic(button, { padding: { _: '3x' }, fill: { '': '#dark' }, order: { '': undefined, open: 3 } })];
tastyStatic('body', { color: { '': '#dark', '@media(prefers-contrast: more)': '#black' } });
`;

/** The new code, of samples that leave nothing to change by hand. */
function migrate(code: string): string {
  const { text, notes } = migrateSource(code, 'app.tsx', PROJECT);
  expect(notes).toEqual([]);
  return text;
}

/** Styles that Tasty 4 reads in another way, and what the command writes. */
const REWRITES = [
  // The time after an easing was the delay, and the duration was the token.
  [
    `{ transition: 'opacity ease-in 0.2s' }`,
    `{ transition: 'opacity ($opacity-transition, $transition) ease-in 0.2s' }`,
  ],
  [
    `{ transition: { '': 'inset 1s, ##tone linear $time', open: '$$size ease 1s 2s' } }`,
    `{ transition: { _: 'inset 1s, ##tone ($tone-color-transition, $transition) linear $time', open: '$$size ($size-transition, $transition) ease 1s' } }`,
  ],
  [
    `{ transition: 'opacity Ease allow-discrete 1s' }`,
    `{ transition: 'opacity ($opacity-transition, $transition) Ease allow-discrete' }`,
  ],
  // A group for some sides had the defaults of Tasty.
  [
    `{ border: '2bw dashed #a, 1bw top' }`,
    `{ border: '2bw dashed #a, 1bw solid #border top' }`,
  ],
  [
    `{ inlineBorder: '2bw, #a start' }`,
    `{ inlineBorder: '2bw, 1bw #a start' }`,
  ],
  // Words and signs without a meaning.
  [`{ border: 'thin dashed' }`, `{ border: '1bw dashed' }`],
  [`{ radius: '1r / 2r' }`, `{ radius: '1r 2r' }`],
  [`{ outline: '2px auto #a' }`, `{ outline: '2px solid #a' }`],
  [`{ outline: 'thick #a' }`, `{ outline: '1ow #a' }`],
  [`{ scrollbar: 'styled' }`, `{ scrollbar: 'thin' }`],
  [`{ scrollbar: "tiny always" }`, `{ scrollbar: "always" }`],
  // A side without a size.
  [`{ scrollMargin: 'top, 2x left' }`, `{ scrollMargin: '0 top, 2x left' }`],
  // Values that say nothing.
  [`{ padding: '' }`, `{ padding: '0' }`],
  [`{ width: '' }`, `{ width: 'auto' }`],
  [`{ preset: '' }`, `{ preset: 'inherit' }`],
  [`{ outline: '' }`, `{ outline: '1ow' }`],
  [`{ fontStyle: false }`, `{ fontStyle: 'normal' }`],
  [`{ textOverflow: true }`, `{ textOverflow: 'initial' }`],
  // States without a value.
  [
    `{ opacity: { '': 1, hovered: null, open: undefined } }`,
    `{ opacity: { _: 1, hovered: false, open: false } }`,
  ],
  [
    `{ cursor: { hovered: 'pointer', disabled: null } }`,
    `{ cursor: { hovered: 'pointer', disabled: false } }`,
  ],
  [
    `{ listStyle: { '': 'disc', open: 'circle', 'open & big': undefined } }`,
    `{ listStyle: { _: 'disc', open: 'circle', 'open & big': false } }`,
  ],
  [`{ fill: { _: '#a', '': '#b' } }`, `{ fill: { _: '#a' } }`],
  [
    `{ color: { '': '#a', _: '#b', open: undefined } }`,
    `{ color: { _: '#a', __: '#b', open: false } }`,
  ],
  // A side or a limit had the other ones with it.
  [`{ paddingTop: '1x' }`, `{ padding: 0, paddingTop: '1x' }`],
  [
    `{ maxWidth: '40x', Icon: { scrollMarginLeft: '2x' } }`,
    `{ width: 'auto', maxWidth: '40x', Icon: { scrollMargin: 0, scrollMarginLeft: '2x' } }`,
  ],
  [
    `{ marginLeft: { '': '1x', open: 0 }, marginRight: '2x' }`,
    `{ margin: 0, marginLeft: { _: '1x', open: 0 }, marginRight: '2x' }`,
  ],
  [
    `{ width: { '': '9x', open: undefined }, maxWidth: '40x' }`,
    `{ width: { _: '9x', open: 'auto' }, maxWidth: '40x' }`,
  ],
  [
    `{ padding: { '': '1x', open: null }, paddingTop: '2x' }`,
    `{ padding: { _: '1x', open: 0 }, paddingTop: '2x' }`,
  ],
  // Selectors.
  [
    `{ Icon: { $: 'h1 .active, ::before, Body@', color: 'red' } }`,
    `{ Icon: { $: 'h1.active, *::before, Body @', color: 'red' } }`,
  ],
];

/** Styles that go over others: the first ones, and what the command writes. */
const EXTENSIONS = [
  // A null removes the state in both versions.
  [
    `{ order: { '': 5, open: 6 } }`,
    `{ order: { '': 1, open: null } }`,
    `{ order: { _: 1, open: null } }`,
  ],
  [
    `{ zIndex: { '': 1, open: 2 } }`,
    `{ zIndex: { open: undefined } }`,
    `{ zIndex: { open: false } }`,
  ],
  // An undefined default replaced what is below, and had no value.
  [
    `{ order: 5 }`,
    `{ order: { '': undefined, open: 6 } }`,
    `{ order: { _: false, open: 6 } }`,
  ],
  [
    `{ Icon: { $size: { '': '1x', open: '2x' } } }`,
    `{ Icon: { $size: { _: '4x', '': 1 > 2 ? '3x' : undefined, big: '6x' } } }`,
    `{ Icon: { $size: { __: '4x', _: 1 > 2 ? '3x' : false, big: '6x' } } }`,
  ],
  [
    `{ fill: '#a', backgroundColor: '#b' }`,
    `{ backgroundColor: { '': undefined, open: '#c' } }`,
    `{ backgroundColor: { _: null, open: '#c' } }`,
  ],
  // A map in a sub-element of a sub-element replaced the one below.
  [
    `{ Row: { Icon: { order: { '': 1, open: 2 }, color: 'red' } } }`,
    `{ Row: { Icon: { order: { hovered: 3 }, color: undefined } } }`,
    `{ Row: { Icon: { order: { _: false, hovered: 3 }, color: null } } }`,
  ],
  // Each selector of a pseudo-element has its own styles.
  [
    `{ '&::before': { color: 'red' } }`,
    `{ '&:hover::before': { color: 'blue' } }`,
    `{ HoverBefore: { $: '&:hover::before', color: 'blue' } }`,
  ],
  [
    `{ '&:nth-child(2)::before': { color: 'red' } }`,
    `{ '&:nth-child(3)::before': { color: 'blue' } }`,
    `{ NthChild3Before: { $: '&:nth-child(3)::before', color: 'blue' } }`,
  ],
];

/** The same, where Tasty 4 has another text for the same line, time or sides. */
const OTHER_TEXTS = [
  [
    `{ borderTop: '1bw #a' }`,
    'border-top: 1px var(--a-color);',
    `{ borderTop: '1bw #a none' }`,
    'border-top: 1px none var(--a-color);',
  ],
  [
    `{ borderLeft: '1bw solid' }`,
    'border-left: 1px solid;',
    `{ borderLeft: '1bw solid currentColor' }`,
    'border-left: 1px solid currentcolor;',
  ],
  [
    `{ borderLeft: 'solid #a' }`,
    'border-left: solid var(--a-color);',
    `{ borderLeft: 'medium solid #a' }`,
    'border-left: medium solid var(--a-color);',
  ],
  [
    `{ transition: 'opacity allow-discrete' }`,
    'transition: opacity allow-discrete;',
    `{ transition: 'opacity 0s allow-discrete' }`,
    'transition: opacity 0s allow-discrete;',
  ],
  [
    `{ scrollMargin: 'longhand' }`,
    'scroll-margin-top: 0; scroll-margin-right: 0; scroll-margin-bottom: 0; scroll-margin-left: 0;',
    `{ scrollMargin: '0' }`,
    'scroll-margin: 0;',
  ],
  [
    `{ padding: '2x top longhand' }`,
    'padding-top: 16px; padding-right: 0; padding-bottom: 0; padding-left: 0;',
    `{ padding: '2x top' }`,
    'padding: 16px 0 0 0;',
  ],
];

function migrateStyles(styles: string): string {
  const { text } = migrateSource(codeOf(styles), 'app.tsx', PROJECT);
  return text;
}

function codeOf(styles: string, name = '@tenphi/tasty'): string {
  return `import { tasty } from '${name}';\ntasty({ styles: ${styles} });`;
}

/** The CSS of the source of styles, without the forms that mean the same. */
function cssOf(
  { renderStyles, mergeStyles }: typeof v3 | typeof v4,
  ...sources: string[]
) {
  const styles = (mergeStyles as typeof v4.mergeStyles)(
    ...sources.map((source) => new Function(`return ${source}`)() as v4.Styles),
  );
  return (renderStyles(styles, '.t') as v4.StyleResult[]).map(
    ({ selector, declarations }) => {
      const element = selector
        .replace(/\s*([>+~])\s*/g, ' $1 ')
        .replace(/\*(?=[:.[])/g, '');
      return `${element} { ${declarations.replace(/\b0px\b/g, '0')} }`;
    },
  );
}

/** The new names of the packages, with the old state keys. */
function renamePackages(code: string): string {
  return code
    .replace('@tenphi/tasty/static', '@tastyle/compiler/static')
    .replaceAll('@tenphi/tasty', '@tastyle/react');
}

/**
 * What has to stay the same. The name of a class does not: it is a hash of the
 * styles with their keys. The built-in properties differ in v4 on purpose, and
 * so do the spaces and line breaks around a rule of `tastyStatic()`.
 */
function rulesOf({ css, names }: { css: string; names: string[] }): string {
  const rules = css.replace(/^(@layer [\w.]+ \{ )?(@property|\/\*).*\n+/gm, '');
  return [...new Set(names)].reduce(
    (text, name, index) => text.replaceAll(name, `class-${index}`),
    rules.replace(/\s+/g, ' ').trim(),
  );
}

function renderApp(code: string): string {
  const { outputText } = ts.transpileModule(code, {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const app = {} as { renderPage: () => { css: string; names: string[] } };
  new Function('require', 'exports', outputText)(
    (name: string) => MODULES[name],
    app,
  );
  return rulesOf(app.renderPage());
}

function extractStyles(code: string, plugin: unknown): string {
  const folder = mkdtempSync(join(tmpdir(), 'tasty-migrate-css-'));
  const output = join(folder, 'styles.css');
  try {
    const result = transformSync(code, {
      babelrc: false,
      configFile: false,
      filename: join(folder, 'app.js'),
      plugins: [
        [
          plugin,
          {
            output,
            config: { recipes: { panel: { opacity: 0.8, zIndex: 2 } } },
          },
        ],
      ],
    });
    return rulesOf({
      css: readFileSync(output, 'utf8'),
      names: result!.code!.match(/\bts[\da-f]{6,}/g)!,
    });
  } finally {
    rmSync(folder, { recursive: true });
  }
}

// Each test also renders the old keys with v4. The floors in the samples turn
// into defaults then, which shows that a missed key makes a difference.
describe('tastyle migrate and the CSS', () => {
  it('renders an app as before', () => {
    const before = renderApp(APP);
    expect(renderApp(migrate(APP))).toBe(before);
    v4.resetConfig();
    expect(renderApp(renamePackages(APP))).not.toBe(before);
  });

  it('extracts static styles as before', () => {
    const before = extractStyles(STATIC, v3Plugin);
    expect(extractStyles(migrate(STATIC), v4Plugin)).toBe(before);
    expect(extractStyles(renamePackages(STATIC), v4Plugin)).not.toBe(before);
  });

  it.each(REWRITES)('rewrites %s', (before, after) => {
    expect(migrateStyles(before)).toBe(codeOf(after, '@tastyle/react'));
    const css = cssOf(v3, before);
    expect(cssOf(v4, after)).toEqual(css);
    // The new name of the default alone changes the CSS.
    expect(cssOf(v4, before.replace("'': ", '_: '))).not.toEqual(css);
  });

  it.each(EXTENSIONS)('extends %s with %s', (base, before, after) => {
    const code = (styles: string[], name?: string) =>
      `${codeOf(styles[0], name)}\ntasty(Base, { styles: ${styles[1]} });`;
    const { text } = migrateSource(code([base, before]), 'app.tsx', PROJECT);
    const [newBase] = /(?<=styles: ).*(?= \}\);)/.exec(text)!;
    expect(text).toBe(code([newBase, after], '@tastyle/react'));
    expect(cssOf(v4, newBase, after)).toEqual(cssOf(v3, base, before));
  });

  it.each(OTHER_TEXTS)('rewrites %s', (before, oldCss, after, css) => {
    expect(cssOf(v3, before)).toEqual([`.t { ${oldCss} }`]);
    expect(migrateStyles(before)).toBe(codeOf(after, '@tastyle/react'));
    expect(cssOf(v4, after)).toEqual([`.t { ${css} }`]);
  });

  it('shows an element with hide: false as before', () => {
    const styles = `{ display: 'grid', hide: { _: true, shown: false } }`;
    expect(cssOf(v3, styles)).toEqual([
      '.t { display: none; }',
      '.t:where([data-shown]) { display: grid; }',
    ]);
    expect(migrateStyles(styles)).toBe(codeOf(styles, '@tastyle/react'));
    expect(cssOf(v4, styles)).toEqual([
      '.t:where(:not([data-shown])) { display: none; }',
      '.t:where([data-shown]) { display: grid; }',
    ]);
  });

  it('keeps what the selector of a sub-element means', () => {
    const wrong: string[] = [];
    let changed = 0;
    for (const affix of randomSelectors(500)) {
      const code = (affix: string) => `{ Own: { $: '${affix}', order: 1 } }`;
      const newAffix = /\$: '(.*)', order/.exec(migrateStyles(code(affix)))![1];
      const before = cssOf(v3, code(affix)).join();
      if (cssOf(v4, code(newAffix)).join() !== before) wrong.push(affix);
      if (newAffix !== affix) changed++;
    }
    expect(wrong).toEqual([]);
    expect(changed).toBeGreaterThan(150);
  });

  it('keeps what a state with several operators means', () => {
    const wrong: string[] = [];
    let changed = 0;
    for (const key of randomStates(500)) {
      const code = `tasty({ styles: { fill: { '${key}': 'red' } } });`;
      const { text } = migrateSource(code, 'app.tsx', PROJECT);
      const newKey = /'(.*)': 'red'/.exec(text)![1];
      const before = v3.renderStyles({ fill: { [key]: 'red' } }, '.t');
      const after = v4.renderStyles({ fill: { [newKey]: 'red' } }, '.t');
      if (JSON.stringify(after) !== JSON.stringify(before)) wrong.push(key);
      if (newKey !== key) changed++;
    }
    expect(wrong).toEqual([]);
    expect(changed).toBeGreaterThan(150);
    // Takes 1 or 2 seconds, and more on a busy machine.
  }, 20_000);
});

/** Always the same choices, in the same order. */
function createPick() {
  let seed = 1;
  return <T>(items: readonly T[]): T => {
    seed = (seed * 48271) % 2147483647;
    return items[seed % items.length];
  };
}

const ELEMENTS = ['h1', 'a', '*', 'Body', 'Item'];
const CONDITIONS = ['.is-on', '[data-a="b c"]', ':hover', ':not(.x .y)'];

/** Selectors of sub-elements, with and without spaces between their parts. */
function* randomSelectors(count: number): Generator<string> {
  const pick = createPick();
  while (count-- > 0) {
    let text = pick(['', '', '> ', '>', `&${pick(CONDITIONS)}`]);
    for (let left = pick([1, 2, 3]); left > 0; left--) {
      const isElement = pick([true, false]);
      if (/[^> ]$/.test(text)) {
        text += pick(isElement ? [' ', ' > ', '~'] : ['', ' ', ' > ', '+']);
      }
      text += pick(isElement ? ELEMENTS : CONDITIONS);
    }
    yield text + pick(['', '', '', '::before', ' ::before', '@', ' @', '>@']);
  }
}

const SIGNS = [' & ', ' & ', '&', ' | ', '|', ', '];

const ELEMENT_STATES = [
  'open',
  'hovered',
  'size=big',
  ':focus',
  '.is-on',
  '[data-a="b | c & d"]',
  ':is(.x, .y)',
];

/** States of all kinds and operators, always the same ones. */
function* randomStates(count: number): Generator<string> {
  const pick = createPick();
  const join = (count: number, signs: string[], term: () => string): string => {
    let text = '';
    for (let left = count; left > 0; left--) {
      text += pick(['', '', '', '!']) + term();
      if (left > 1) text += pick(signs);
    }
    return text;
  };
  const state = (depth: number): string =>
    join(pick([1, 2, 2, 3, 3, 4]), [...SIGNS, ' ^ '], () => term(depth));
  // `@own()`, `@root()` and `@parent()` hold only states of an element. These
  // leave nothing to simplify: only Tasty 4 does it in `!@own(open & !open)`.
  const innerState = (): string => {
    const left = [...ELEMENT_STATES];
    return join(pick([1, 2, 2, 3]), SIGNS, () => {
      const found = pick(left);
      left.splice(left.indexOf(found), 1);
      return found;
    });
  };
  const term = (depth: number): string => {
    const kind = depth > 0 ? pick(['', '', '', '(', '@own(', '@root(']) : '';
    if (kind)
      return `${kind}${kind === '(' ? state(depth - 1) : innerState()})`;
    if (depth > 0 && pick([1, 2, 3, 4, 5, 6]) === 1) {
      return `@parent(${innerState()}${pick(['', ', >'])})`;
    }
    return pick([...ELEMENT_STATES, '@media(w < 600px)']);
  };
  while (count-- > 0) yield state(2);
}
