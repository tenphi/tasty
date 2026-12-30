/** Which sheets of a page have the CSS of the server, and what they hold. */

/** A `<link>` to extracted CSS, or a `<style>`. That one can have no CSS. */
const SERVER_CSS = 'link[data-tastyle-ssr],style[data-tastyle-ssr]:not(:empty)';

/** Whether the page has the CSS of the server, with the configured styles. */
export const hasServerStyles = (): boolean =>
  typeof document !== 'undefined' &&
  document.querySelector(SERVER_CSS) !== null;

function getServerSheets(root: Document): CSSStyleSheet[] {
  return Array.from(root.styleSheets).filter((sheet) =>
    (sheet.ownerNode as Element | null)?.matches?.(SERVER_CSS),
  );
}

/** A sheet from another origin throws. */
function canRead(sheet: CSSStyleSheet): boolean {
  try {
    return !!sheet.cssRules;
  } catch {
    return false;
  }
}

/**
 * The first one in the head, on a page where {@link replaceServerRules} can
 * change them. Elsewhere, such as without the list of what the server wrote,
 * what the browser writes has to come after the CSS of the server.
 */
export const getServerStyle = (root: Document | ShadowRoot): Element | null =>
  root === document &&
  window.__TASTY__ &&
  getServerSheets(document).every(canRead)
    ? document.head.querySelector(SERVER_CSS)
    : null;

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
  for (const sheet of getServerSheets(root).filter(canRead)) {
    const rank = readServerProperties(sheet).get(cssName);
    if (rank !== undefined && rank >= rankOf(kind)) return true;
  }
  return false;
}

/** What the server wrote for a place of a style function. */
export interface ServerPlace {
  css: string;
  /** Its `hashAtRule()` */
  name: string;
  /** The rules that the browser wrote instead */
  rules?: CSSRule[];
}

/** The browser doesn't keep the text of a rule as it was. */
function readRules(css: string): string[] {
  const sheet = new CSSStyleSheet();
  // jsdom has none.
  sheet.replaceSync?.(css);
  return Array.from(sheet.cssRules, (rule) => rule.cssText);
}

/**
 * The configured styles can have the same rules, and come first, so it takes
 * the last ones.
 */
function findServerRules(css: string): CSSRule[] {
  const texts = readRules(css);
  if (!texts.length) return [];

  for (const { cssRules } of getServerSheets(document)
    .filter(canRead)
    .reverse()) {
    for (let i = cssRules.length - texts.length; i >= 0; i--) {
      if (texts.every((text, n) => cssRules[i + n].cssText === text)) {
        return texts.map((_, n) => cssRules[i + n]);
      }
    }
  }
  return [];
}

/** Puts other rules in the same position. Returns whether it could. */
export function replaceServerRules(place: ServerPlace, css: string): boolean {
  const old = place.rules ?? findServerRules(place.css);
  const sheet = old[0]?.parentStyleSheet;
  // The tag can have left the page.
  if (!sheet?.ownerNode) return false;

  const index = Array.prototype.indexOf.call(sheet.cssRules, old[0]);
  const texts = readRules(css);
  // A rule without an effect keeps the position.
  if (!texts.length) texts.push(':not(*) {}');

  old.forEach(() => sheet.deleteRule(index));
  place.rules = texts.map(
    (text, n) => sheet.cssRules[sheet.insertRule(text, index + n)],
  );
  return true;
}
