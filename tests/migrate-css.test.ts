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

/** The state maps of an app, in the ways that code writes them. */
const APP = `
import { configure, mergeStyles, tasty, useGlobalStyles, type Styles } from '@tenphi/tasty';
import { createServerStyleCollector, runWithCollector } from '@tenphi/tasty/ssr';
import { renderToString } from 'react-dom/server';

configure({
  states: { '@phone': '@media(w < 600px)', '@calm': '@root(quiet | slow & !fast)' },
  recipes: { panel: { radius: { '': '2r', '@phone': '1r' } } },
  tokens: { '$pad': { '': '2x', '@phone': '1x' } },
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
  inset: { _: 'auto', ['']: '0 auto', '@supports(position: sticky) & stuck': '1x' },
  Title: { color: { '': '#dark', ':hover': '#purple', '@own(focused)': '#text' } },
  '&::before': { content: '""', opacity: { '': 0, '@parent(hovered)': 1 } },
};

const Card = tasty({
  as: 'section',
  styles: cardStyles,
  variants: { default: {}, danger: { fill: { '': '#danger', hovered: '#danger.8' } } },
  elements: { Title: 'h2' },
  styleProps: ['width'],
});
const WideCard = tasty(Card, {
  styles: mergeStyles(
    { padding: cardStyles.padding, margin: { '': '1x', hovered: '2x' } },
    { padding: { _: '4x' }, margin: { hovered: '3x' } },
  ),
});

function Page() {
  useGlobalStyles('body', { color: { '': '#dark', '@media(prefers-contrast: more)': '#black' } });
  return (
    <WideCard variant="danger" mods={{ hovered: true }} width={{ '': '20x', '@phone': '100%' }}>
      <Card styles={{ border: { _: '1bw', hovered: false } }}><Card.Title>A</Card.Title></Card>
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
  padding: { _: '1x', wide: null, '@media(w < 600px)': '0' },
  fill: { '': '#surface', hovered: '#purple' },
});
export const names = [button, tastyStatic(button, { padding: { _: '3x' }, fill: { '': '#dark' } })];
tastyStatic('body', { color: { '': '#dark', '@media(prefers-contrast: more)': '#black' } });
`;

/** The new code, of samples that leave nothing to change by hand. */
function migrate(code: string): string {
  const { text, notes } = migrateSource(code, 'app.tsx', {
    inTasty: true,
    libraries: new Set<string>(),
    lintConfigs: new Set<string>(),
  });
  expect(notes).toEqual([]);
  return text;
}

/** The new names of the packages, with the old state keys. */
function renamePackages(code: string): string {
  return code
    .replace('@tenphi/tasty/static', '@tastyle/compiler/static')
    .replaceAll('@tenphi/tasty', '@tastyle/react');
}

/**
 * What has to stay the same. The name of a class does not: it is a hash of the
 * styles with their keys. The built-in properties differ in v4 on purpose.
 */
function rulesOf({ css, names }: { css: string; names: string[] }): string {
  const rules = css.replace(/^(@layer \{ )?(@property|\/\*).*\n+/gm, '');
  return [...new Set(names)].reduce(
    (text, name, index) => text.replaceAll(name, `class-${index}`),
    rules,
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
      plugins: [[plugin, { output }]],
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

  it('keeps what a state with several operators means', () => {
    const wrong: string[] = [];
    let changed = 0;
    for (const key of randomStates(500)) {
      const code = `tasty({ styles: { fill: { '${key}': 'red' } } });`;
      const { text } = migrateSource(code, 'app.tsx', {
        inTasty: true,
        libraries: new Set<string>(),
        lintConfigs: new Set<string>(),
      });
      const newKey = /'(.*)': 'red'/.exec(text)![1];
      const before = v3.renderStyles({ fill: { [key]: 'red' } }, '.t');
      const after = v4.renderStyles({ fill: { [newKey]: 'red' } }, '.t');
      if (JSON.stringify(after) !== JSON.stringify(before)) wrong.push(key);
      if (newKey !== key) changed++;
    }
    expect(wrong).toEqual([]);
    expect(changed).toBeGreaterThan(150);
  });
});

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
  let seed = 1;
  const pick = <T>(items: readonly T[]): T => {
    seed = (seed * 48271) % 2147483647;
    return items[seed % items.length];
  };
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
