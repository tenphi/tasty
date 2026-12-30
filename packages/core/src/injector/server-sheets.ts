/** Which sheets of a page have the CSS of the server, and what they hold. */

/** On a `<style>`, and on a `<link>` to extracted CSS. */
const SERVER_CSS = '[data-tastyle-ssr]';

/** Whether the page has the CSS of the server, with the configured styles. */
export const hasServerStyles = (): boolean =>
  typeof document !== 'undefined' &&
  document.querySelector(SERVER_CSS) !== null;

/**
 * The first one in the head, on a page with the list of what the server wrote.
 * Without the list, {@link replaceServerRules} isn't called, and what the
 * browser writes has to come after the CSS of the server.
 */
export const getServerStyle = (root: Document | ShadowRoot): Element | null =>
  root === document && window.__TASTY__
    ? document.head.querySelector(SERVER_CSS)
    : null;

function getServerSheets(root: Document): CSSStyleSheet[] {
  return Array.from(root.styleSheets).filter((sheet) =>
    (sheet.ownerNode as Element | null)?.matches?.(SERVER_CSS),
  );
}

/**
 * Which `@property` rule replaces which: a definition any type, and `*` any
 * other type. The kinds are those of `injectedProperties`.
 */
const rankOf = (kind: string) =>
  kind === 'definition' ? 2 : kind === '*' ? 1 : 0;

interface ServerProperties {
  /** How many rules the sheet had. The browser can still be loading it. */
  size: number;
  /** The highest rank for each property */
  ranks: Map<string, number>;
}

/** Each sheet is read once, because every new property asks for it. */
const serverProperties = new WeakMap<CSSStyleSheet, ServerProperties>();

function readServerProperties(sheet: CSSStyleSheet): ServerProperties['ranks'] {
  const { cssRules } = sheet;
  const known = serverProperties.get(sheet);
  if (known?.size === cssRules.length) return known.ranks;

  const ranks: ServerProperties['ranks'] = new Map();
  for (const rule of cssRules) {
    const layer = (rule as Partial<CSSLayerBlockRule>).cssRules;
    // The collector writes them before the other rules.
    if (!('inherits' in (layer?.[0] ?? rule))) break;

    for (const property of (layer ?? [rule]) as Iterable<CSSPropertyRule>) {
      const { name, syntax } = property;
      const rank = rankOf(layer ? syntax : 'definition');
      ranks.set(name, Math.max(rank, ranks.get(name) ?? 0));
    }
  }
  serverProperties.set(sheet, { size: cssRules.length, ranks });
  return ranks;
}

/**
 * Whether the CSS of the server has a rule for a property that the new one
 * wouldn't replace. The browser can't know it otherwise: it doesn't read the
 * styles of a hydrated class, and a part of the page can have no component in
 * the browser.
 */
export function hasServerProperty(
  root: Document,
  cssName: string,
  kind: string,
): boolean {
  for (const sheet of getServerSheets(root)) {
    try {
      const rank = readServerProperties(sheet).get(cssName);
      if (rank !== undefined && rank >= rankOf(kind)) return true;
    } catch {
      // The sheet comes from another origin.
    }
  }
  return false;
}

/** What a style function wrote on the server, and the browser can replace. */
export interface ServerPlace {
  serverCSS: string;
  /** Its `hashAtRule()` */
  name: string;
  /** What is there now */
  css: string;
  /** The sheet that the browser wrote `css` into */
  sheet?: CSSStyleSheet;
}

/** The browser doesn't keep the text of a rule as it was. */
function readRules(css: string): string[] {
  const sheet = new CSSStyleSheet();
  // jsdom has none.
  sheet.replaceSync?.(css);
  return Array.from(sheet.cssRules, (rule) => rule.cssText);
}

/**
 * Puts other rules in the place of those that the server wrote for this CSS.
 * The configured styles can have the same ones, and come first, so it takes the
 * last. Returns the sheet that has them.
 */
export function replaceServerRules(
  old: string,
  css: string,
  sheets = getServerSheets(document).reverse(),
): CSSStyleSheet | undefined {
  const before = readRules(old);
  if (!before.length) return undefined;

  for (const sheet of sheets) {
    try {
      const { cssRules } = sheet;
      for (let i = cssRules.length - before.length; i >= 0; i--) {
        if (before.every((text, n) => cssRules[i + n].cssText === text)) {
          before.forEach(() => sheet.deleteRule(i));
          readRules(css).forEach((text, n) => sheet.insertRule(text, i + n));
          return sheet;
        }
      }
    } catch {
      // The sheet comes from another origin.
    }
  }
  return undefined;
}
