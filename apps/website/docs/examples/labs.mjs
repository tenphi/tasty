import { preview } from './preview.mjs';

const panel = { padding: '2x', radius: '2r', border: '#text.4' };

// #region cart
const drawer = {
  containerType: 'inline-size',
  containerName: 'cart',
  width: { '': '100%', narrow: 'min(100%, 280px)' },
};
const summary = {
  '@roomy': '@(cart, w >= 360px)',
  display: 'flex',
  flow: { '': 'column', '@roomy': 'row' },
  gap: { '': '1x', '@roomy': '2x' },
  justifyContent: 'space-between',
};
// #endregion cart
export const cart = preview(
  `<label><input id="narrow" type="checkbox"> Put the cart in a drawer</label>
   <div class="drawer"><div class="summary">
     <strong>Honeycomb × 2</strong><span>Pickup · 15:30</span><strong>€6</strong>
   </div></div><output></output>`,
  {
    '.drawer': drawer,
    '.summary': { ...summary, ...panel, fill: '#blue.08' },
  },
  `const drawer = document.querySelector('.drawer');
   document.querySelector('#narrow').onchange = e => drawer.toggleAttribute('data-narrow', e.target.checked);
   new ResizeObserver(([entry]) => {
     document.querySelector('output').value = 'Cart width · ' + entry.contentRect.width + ' px';
   }).observe(drawer);`,
);

// #region wrap
const gift = {
  display: 'flex',
  gap: '1x',
  border: {
    _: '#text',
    '@supports($, :has(*)) & :has(:checked)': '#blue',
  },
};
// #endregion wrap
export const wrap = preview(
  '<label><input type="checkbox"> Wrap this order as a gift</label>',
  { label: { ...panel, ...gift, '$border-width': '2px' } },
);

// #region arrival
const arrival = {
  opacity: { '': '1', '@starting': '0' },
  translate: { '': '0', '@starting': '0 1x' },
  transition: {
    '': 'opacity 400ms, translate 400ms',
    '@media(prefers-reduced-motion: reduce)': 'none',
  },
};
// #endregion arrival
export const notice = preview(
  `<button type="button">Send to the kitchen</button>
    <div role="status"><div class="notice">Ticket 42 · Received</div></div>`,
  {
    button: {
      ...panel,
      font: true,
      color: '#text',
      fill: '#blue.12',
      cursor: 'pointer',
    },
    '.notice': { ...panel, ...arrival, border: '#blue' },
  },
  `let ticket = 42;
   document.querySelector('button').onclick = () => {
     const item = document.createElement('div');
     item.className = 'notice';
     item.textContent = 'Ticket ' + (++ticket) + ' · Received';
     document.querySelector('[role=status]').replaceChildren(item);
   };`,
);

// #region shop
const shop = {
  '#accent': { '': '#blue', cherry: '#danger' },
};
const price = {
  color: '#accent',
  border: '#accent',
  fill: { '': '#surface', invalid: '#danger.16' },
};
// #endregion shop
export const brands = preview(
  `<div class="row"><label><input type="checkbox" id="brand"> Cherry branch</label>
    <label><input type="checkbox" id="stock" checked> Sold out</label></div>
    <article><strong>Two scoops · €6</strong>
      <div class="price" data-invalid>Sold out</div>
    </article>`,
  {
    article: { ...shop, display: 'grid', gap: '1x', color: '#accent' },
    '.price': { ...panel, ...price, fontWeight: '600' },
  },
  `document.addEventListener('change', () => {
    const sold = document.querySelector('#stock').checked;
    document.querySelector('article').toggleAttribute('data-cherry', document.querySelector('#brand').checked);
    const price = document.querySelector('.price');
    price.toggleAttribute('data-invalid', sold);
    price.textContent = sold ? 'Sold out' : 'Available today';
  });`,
);

// #region invoice
const cell = { padding: { '': '2x 1x', compact: '1x' } };
const row = {
  fill: { '': '#surface', overdue: '#danger.16' },
  inlineBorder: { '': 'none', overdue: '#danger start' },
};
// #endregion invoice
export const ledger = preview(
  `<div class="row"><label><input id="density" type="checkbox"> Compact</label>
    <label><input id="direction" type="checkbox"> Right to left</label></div>
    <table><caption>Outstanding invoices</caption>
      <thead><tr><th>Invoice</th><th>Status</th><th>Total</th></tr></thead>
      <tbody>
        <tr><th scope="row">1041</th><td>Due today</td><td>€62</td></tr>
        <tr data-overdue><th scope="row">1042</th><td>Overdue</td><td>€85</td></tr>
        <tr><th scope="row">1043</th><td>Due Friday</td><td>€12</td></tr>
      </tbody>
    </table>`,
  {
    table: { width: '100%', borderCollapse: 'collapse', textAlign: 'start' },
    caption: { textAlign: 'start', color: '#blue', fontWeight: '600' },
    th: { ...cell, textAlign: 'start' },
    td: cell,
    'tbody tr': row,
  },
  `document.addEventListener('change', () => {
    document.querySelector('table').dir = document.querySelector('#direction').checked ? 'rtl' : 'ltr';
    document.querySelectorAll('td,th').forEach(cell => cell.toggleAttribute('data-compact', document.querySelector('#density').checked));
  });`,
);
