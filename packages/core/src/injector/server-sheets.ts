/** Which sheets of a page have the CSS of the server, and what they hold. */

import { hashAtRule } from '../utils/hash';
import { splitImports } from '../utils/raw-css';

import { registerServerStyle } from './global-state';
import type { RootRegistry } from './types';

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
 * the raw CSS of the browser has to come after the one of the server to win
 * over it. What a stream sends later is in the body, after all of the head.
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

/**
 * What the server wrote for a place of a style function, such as a selector.
 * It stays on the page after `destroy()`.
 */
export interface ServerPlace {
  css: string;
  /** Its `hashAtRule()` in the list of the server */
  name: string;
  /** Its rules on the page, once the browser has looked for them */
  rules?: CSSRule[];
}

/** What {@link SheetManager} has for the functions below. */
interface Page {
  /** By the key of the place */
  serverPlaces: Map<string, ServerPlace>;
  getRegistry(root: Document | ShadowRoot): RootRegistry;
}

/**
 * Read what the server wrote since the last call. Streaming adds to it, so
 * this runs before each new class and at-rule.
 */
export function syncServerStyles(page: Page, registry: RootRegistry): void {
  // The CSS of the server is in the page, where a shadow root doesn't see it.
  if (
    typeof window === 'undefined' ||
    registry !== page.getRegistry(document)
  ) {
    return;
  }

  const names = window.__TASTY__ ?? [];
  while (registry.serverNamesRead < names.length) {
    registerServerStyle(registry, names[registry.serverNamesRead++]);
  }

  // React moves the `<style>` tags of Server Components to the head, where
  // they stay, and lists every `href` in an attribute. The ones next to an
  // element, which a page with a nonce has, leave with it, so they don't count.
  if (!registry.rscStylesScanned) {
    registry.rscStylesScanned = true;
    for (const { dataset } of document.querySelectorAll<HTMLElement>(
      'style[data-precedence="tasty"][data-href]',
    )) {
      for (const name of dataset.href!.split(' ')) {
        registerServerStyle(registry, name);
      }
    }
  }
}

/** The `<style>` can have left the page, as after a navigation in Astro. */
const getSheet = ({ rules }: ServerPlace) => {
  const sheet = rules?.[0].parentStyleSheet;
  return sheet?.ownerNode ? sheet : null;
};

const getServerRules = (): CSSRule[] =>
  getServerSheets(document)
    .filter(canRead)
    .flatMap(({ cssRules }) => [...cssRules]);

/** The `@import` rules of the server with a URL in this CSS. */
export function findServerImports(css: string): CSSImportRule[] {
  const urls = splitImports(css)[0].split(/["'()\s]+/);
  return (getServerRules() as CSSImportRule[]).filter(
    ({ href }) => href && urls.includes(href),
  );
}

const indexOf = (rule: CSSRule): number =>
  Array.prototype.indexOf.call(rule.parentStyleSheet!.cssRules, rule);

/** The browser doesn't keep the text of a rule as it was. */
function readRules(css: string): string[] {
  const sheet = new CSSStyleSheet();
  // jsdom has none.
  sheet.replaceSync?.(splitImports(css)[1]);
  return Array.from(sheet.cssRules, (rule) => rule.cssText);
}

/**
 * Looks for the rules of all places at once, because two can have the same. It
 * starts with the last place and the last rule: the places are in the order of
 * the server, and the configured styles come before them.
 */
function findServerRules(page: Page): void {
  const { serverPlaces } = page;
  const { serverAtRules } = page.getRegistry(document);
  const rules = getServerRules();
  const texts: (string | null)[] = rules.map((rule) => rule.cssText);

  for (const [, place] of [...serverPlaces]
    .reverse()
    // `global:` before `raw:`, which the server writes first.
    .sort(([a], [b]) => a.charCodeAt(0) - b.charCodeAt(0))) {
    // Another page can have had the place.
    if (getSheet(place) || !serverAtRules.has(place.name)) continue;

    const own = readRules(place.css);
    let i = own.length ? texts.length - own.length : -1;
    while (i >= 0 && own.some((text, n) => text !== texts[i + n])) i--;
    if (i < 0) continue;

    place.rules = rules.slice(i, i + own.length);
    texts.fill(null, i, i + own.length);
  }
}

/**
 * Puts other CSS in the position of a place, without its `@import` rules.
 * Returns whether it could.
 */
export function replaceServerRules(place: ServerPlace, css: string): boolean {
  const sheet = getSheet(place);
  if (!sheet) return false;

  const rules = place.rules!;
  const index = indexOf(rules[0]);
  rules.forEach(() => sheet.deleteRule(index));
  try {
    // One rule, also for no CSS: it keeps the position. It gets the text as it
    // is, because the `cssText` of a rule can lack a shorthand with `var()`.
    sheet.insertRule(`@media all { ${splitImports(css)[1]} }`, index);
  } catch {
    // Raw CSS with a `}` too much. A `<style>` takes it.
    return false;
  }
  place.rules = [sheet.cssRules[index]];
  return true;
}

/** Whether the CSS of the server has this place, also after `destroy()`. */
export const hasServerPlace = (
  page: Page,
  key: string,
  root: Document | ShadowRoot = document,
): boolean => root === document && page.serverPlaces.has(key);

/**
 * Whether the server wrote this CSS for a place. If so, the browser doesn't
 * write it again: a second copy would come after the classes of the server.
 *
 * @param text - What the collector lists: its key of the place, with the CSS
 */
export function takeServerCSS(
  page: Page,
  key: string,
  text: string,
  css: string,
  root: Document | ShadowRoot = document,
): boolean {
  const registry = page.getRegistry(root);
  syncServerStyles(page, registry);
  const name = hashAtRule(text);
  if (!registry.serverAtRules.has(name)) return false;

  if (page.serverPlaces.get(key)?.name !== name) {
    // A stream can have two for one place. The last one applies.
    replaceServerCSS(page, key, '', root);
    page.serverPlaces.set(key, { css, name });
  }
  return true;
}

/**
 * Changes what the server wrote for a place, until `destroy()`. Returns
 * whether it could. The caller writes the `@import` rules that
 * `findServerImports()` doesn't find.
 */
export function replaceServerCSS(
  page: Page,
  key: string,
  css: string,
  root: Document | ShadowRoot = document,
): boolean {
  if (!hasServerPlace(page, key, root)) return false;

  const { serverPlaces } = page;
  const place = serverPlaces.get(key)!;
  if (!getSheet(place)) findServerRules(page);
  page.getRegistry(root).serverAtRules.delete(place.name);
  const imports = findServerImports(css);
  for (const rule of findServerImports(place.css)) {
    if (!imports.includes(rule)) {
      rule.parentStyleSheet!.deleteRule(indexOf(rule));
    }
  }
  if (replaceServerRules(place, css)) return true;

  serverPlaces.delete(key);
  return false;
}
