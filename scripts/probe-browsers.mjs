import playwright from 'playwright';

const name = process.argv[2];
const browser = await playwright[name].launch();
console.log('PROBE', name, browser.version());
const page = await browser.newPage();
await page.setContent('<!doctype html><html><head></head><body></body></html>');

const result = await page.evaluate(() => {
  const out = {};
  let n = 0;
  const DEF = (p) =>
    `@property ${p} { syntax: '<angle>'; inherits: true; initial-value: 10deg; }`;
  const INF = (p) =>
    `@property ${p} { syntax: '<angle>'; inherits: true; initial-value: 0deg; }`;
  const LAYER = (rule) => `@layer { ${rule} }`;
  const read = (p) => {
    const el = document.createElement('div');
    document.body.append(el);
    const value = getComputedStyle(el).getPropertyValue(p).trim();
    el.style.setProperty(p, 'nonsense');
    const invalid = getComputedStyle(el).getPropertyValue(p).trim();
    el.remove();
    return `${value || '(none)'} registered=${invalid !== 'nonsense'}`;
  };
  const ways = {
    style(rules) {
      const el = document.createElement('style');
      el.textContent = rules.join('\n');
      document.head.append(el);
      return () => el.remove();
    },
    insertRule(rules) {
      const el = document.createElement('style');
      document.head.append(el);
      for (const rule of rules)
        el.sheet.insertRule(rule, el.sheet.cssRules.length);
      return () => el.remove();
    },
    adopted(rules) {
      const sheet = new CSSStyleSheet();
      for (const rule of rules) sheet.insertRule(rule, sheet.cssRules.length);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      return () => {
        document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
          (s) => s !== sheet,
        );
      };
    },
    twoSheets(rules) {
      const undo = rules.map((rule) => ways.style([rule]));
      return () => undo.forEach((fn) => fn());
    },
  };
  const cases = {
    'definition only': (p) => [DEF(p)],
    'inferred only': (p) => [INF(p)],
    'inferred in layer only': (p) => [LAYER(INF(p))],
    'definition, inferred': (p) => [DEF(p), INF(p)],
    'definition, inferred in layer': (p) => [DEF(p), LAYER(INF(p))],
    'inferred in layer, definition': (p) => [LAYER(INF(p)), DEF(p)],
  };
  for (const [way, apply] of Object.entries(ways)) {
    for (const [label, rules] of Object.entries(cases)) {
      const p = `--p${n++}`;
      try {
        const undo = apply(rules(p));
        const value = read(p);
        undo();
        out[`${way}: ${label}`] = `${value}; after removal ${read(p)}`;
      } catch (error) {
        out[`${way}: ${label}`] = `ERROR ${error.message}`;
      }
    }
  }

  // How the rule reads back, and whether a layer changes the order of others.
  const undo = ways.style([LAYER(INF('--back'))]);
  const sheet = document.head.lastElementChild.sheet;
  out['reads back'] = [...sheet.cssRules]
    .map(
      (r) =>
        `${r.constructor.name}[${[...(r.cssRules ?? [])].map((c) => c.constructor.name + ' ' + c.name)}]`,
    )
    .join();
  undo();

  const el = document.createElement('div');
  el.className = 'box';
  document.body.append(el);
  const order = (extra) => {
    const off = ways.style([
      '@layer base, theme;',
      extra,
      '@layer theme { .box { width: 20px; } }',
      '@layer base { .box { width: 10px; } }',
    ]);
    const width = getComputedStyle(el).width;
    off();
    return width;
  };
  out['order of named layers'] =
    `${order('')} without, ${order(LAYER(INF('--o')))} with`;

  // The colors of a compound against real layers.
  el.style.backgroundColor =
    'color-mix(in srgb, rgb(20 40 60) 4%, rgb(250 240 230))';
  out['compound'] = getComputedStyle(el).backgroundColor;
  el.style.backgroundColor =
    'color-mix(in srgb, rgb(20 40 60) calc(var(--w) * 100%), rgb(250 240 230))';
  el.style.setProperty('--w', '.04');
  out['compound with a property'] = getComputedStyle(el).backgroundColor;
  el.style.backgroundColor =
    'color-mix(in srgb, #f00 10%, #0f0 20%, #00f 70%)';
  out['color-mix of three'] = getComputedStyle(el).backgroundColor;
  return out;
});

for (const [key, value] of Object.entries(result))
  console.log(`PROBE ${name} | ${key} | ${value}`);
await browser.close();
