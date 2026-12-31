import { glaze } from '@tenphi/glaze';
import {
  configure,
  extractStylesForSelector,
  mergeStyles,
} from '@tastyle/compiler/zero';
import { brandBlue, brandRed, ink, surface } from '../../app/brand.mjs';
import { field, tint, replacement, focus } from './order.mjs';

configure({ units: { bw: 'var(--border-width)', ow: 'var(--outline-width)' } });

const primary = glaze(brandBlue.hue, brandBlue.saturation);
primary.colors({
  surface,
  text: { ...ink, base: 'surface', contrast: 'AAA' },
  blue: { base: 'surface', tone: 42, contrast: ['AA', 'AAA'] },
});
const danger = primary.extend(brandRed);
const theme = glaze.palette({ primary, danger }, { primary: 'primary' }).tasty({
  modes: { highContrast: true },
  states: { dark: '@root(theme=dark)', highContrast: '@root(contrast=more)' },
});

export function sheet(rules) {
  return Object.entries(rules)
    .map(([selector, styles]) => extractStylesForSelector(selector, styles).css)
    .join('\n');
}

const common = sheet({
  '*': { boxSizing: 'border-box' },
  body: {
    ...theme,
    '$border-width': '1px',
    '$outline-width': '3px',
    '#danger': '#danger-blue',
    '#focus': '#text',
    margin: '0',
    padding: '2x',
    display: 'grid',
    gap: '2x',
    color: '#text',
    fill: '#surface',
    fontFamily: 'system-ui, sans-serif',
    lineHeight: '1.5',
  },
  '.row': {
    display: 'flex',
    flow: 'row wrap',
    gap: '1x 2x',
    alignItems: 'center',
  },
  label: {
    display: 'flex',
    alignItems: 'center',
    gap: '1x',
    cursor: 'pointer',
  },
  'input[type=checkbox]': {
    margin: '0',
    width: '2x',
    height: '2x',
    accentColor: '#blue',
  },
  ':focus-visible': { outline: '1ow #blue / 1ow' },
  summary: { cursor: 'pointer', color: '#blue', fontWeight: '600' },
  pre: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: '14px' },
  '[hidden]': { display: 'none' },
});

export function preview(html, styles, javascript) {
  return { html, css: common + '\n' + sheet(styles), javascript };
}

function showRules(styles) {
  const keys = Object.keys(styles.fill);
  const css = sheet({ '.order': styles });
  return `<strong>Branches kept</strong> · ${keys.map((key) => (key === '_' ? 'default' : key)).join(' → ')}
    <pre>${css.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</pre>`;
}

function checkout(challenge) {
  const inherited = mergeStyles(field, tint);
  const alternative = mergeStyles(inherited, challenge ? focus : replacement);
  return preview(
    `<div class="row">
      <label><input id="edit" type="checkbox"> ${challenge ? 'Change focus' : 'Add the default (_)'}</label>
      <label><input id="hover" type="checkbox" checked> Hold hover</label>
      <label><input id="stock" type="checkbox" ${challenge ? '' : 'checked'}> Sold out</label>
      <label><input id="lock" type="checkbox"> Disabled</label>
    </div>
    <div class="order" data-hovered ${challenge ? '' : 'data-invalid'}>
      <label for="flavor">Flavor</label>
      <input id="flavor" aria-describedby="hint" value="Black cherry" />
      <output id="hint">${challenge ? 'Available today' : 'Sold out'}</output>
    </div>
    <details><summary>Inspect the winning map and CSS</summary>
      <div id="before">${showRules(inherited)}</div>
      <div id="after" hidden>${showRules(alternative)}</div>
    </details>`,
    {
      '.order': {
        ...inherited,
        display: 'grid',
        gap: '1x',
        padding: '2x',
        radius: '2r',
        border: '#text.4',
        outline: { _: 'none', 'focus-within': '1ow #blue / 1ow' },
      },
      '.order.changed': alternative,
      '#flavor': {
        width: '100%',
        minWidth: '0',
        fontSize: '1.25rem',
        fontWeight: '650',
        fontFamily: 'inherit',
        padding: '1x',
        border: '#text',
        radius: '1r',
        fill: '#surface',
        color: '#text',
      },
      output: { fontWeight: '600' },
    },
    `const order = document.querySelector('.order');
    const get = id => document.getElementById(id);
    function refresh() {
      const changed = get('edit').checked;
      const invalid = get('stock').checked;
      const disabled = get('lock').checked;
      order.classList.toggle('changed', changed);
      order.toggleAttribute('data-invalid', invalid);
      order.toggleAttribute('data-disabled', disabled);
      order.toggleAttribute('data-hovered', get('hover').checked || order.matches(':hover'));
      get('flavor').disabled = disabled;
      get('flavor').setAttribute('aria-invalid', String(invalid));
      get('hint').value = disabled ? 'Orders closed' : invalid ? 'Sold out' : 'Available today';
      get('before').hidden = changed;
      get('after').hidden = !changed;
    }
    document.addEventListener('change', refresh);
    order.addEventListener('pointerenter', refresh);
    order.addEventListener('pointerleave', refresh);
    order.addEventListener('focusin', () => order.toggleAttribute('data-focus-within', true));
    order.addEventListener('focusout', () => order.removeAttribute('data-focus-within'));
    refresh();`,
  );
}

export const scoop = checkout(false);
export const keyboard = checkout(true);
