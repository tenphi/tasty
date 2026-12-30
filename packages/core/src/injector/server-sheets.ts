/** Which sheets of a page have the CSS of the server, and what they hold. */

import { hashAtRule } from '../utils/hash';
import { splitImports } from '../utils/raw-css';

import { HYDRATED_RULE_INDEX } from './types';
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
 * Where the browser adds its sheets: after the CSS of the server, so the last
 * style of two still wins. What a stream sends later comes after them.
 */
export function getSheetParent(root: Document | ShadowRoot): Node {
  const { head, body } = root as Document;
  const server = root === document && document.querySelector(SERVER_CSS);
  return server && !head.contains(server) ? body : (head ?? root);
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
    // The `@import` and `@layer a, b` of raw CSS come first.
    if ('href' in rule || 'nameList' in rule) continue;

    const layer = (rule as Partial<CSSLayerBlockRule>).cssRules;
    // Then the collector writes the properties, before all other rules.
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

/** Marks what the server wrote: a class, or an at-rule by its `hashAtRule()`. */
function registerServerStyle(registry: RootRegistry, name: string): void {
  if (name[0] === '@') {
    registry.serverAtRules.add(name);
  } else if (!registry.rules.has(name)) {
    registry.rules.set(name, {
      className: name,
      ruleIndex: HYDRATED_RULE_INDEX,
      sheetIndex: HYDRATED_RULE_INDEX,
    });
  }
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
  // A page can start a new list.
  if (names !== registry.serverNames) {
    registry.serverNames = names;
    registry.serverNamesRead = 0;
  }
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
    // `raw:` before `global:`, because the server writes raw CSS last.
    .sort(([a], [b]) => b.charCodeAt(0) - a.charCodeAt(0))) {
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

function deleteServerImports({ css }: ServerPlace): void {
  const [imports] = splitImports(css);
  if (!imports) return;

  const urls = imports.split(/["'()\s]+/);
  for (const rule of getServerRules() as CSSImportRule[]) {
    if (rule.href && urls.includes(rule.href)) {
      rule.parentStyleSheet!.deleteRule(indexOf(rule));
    }
  }
}

/**
 * Tells the sheets of the server what a place has now. When the server wrote
 * the same, its rules stay. If not, `next` takes their position until
 * `destroy()`. Returns whether these sheets have the CSS then.
 *
 * @param text - What the collector lists: its key of the place, with the CSS
 * @param next - Empty when the browser writes the CSS into a sheet of its own
 */
export function setServerCSS(
  page: Page,
  root: Document | ShadowRoot,
  key: string,
  css: string,
  text = css,
  next = '',
): boolean {
  const { serverPlaces } = page;
  const registry = page.getRegistry(root);
  syncServerStyles(page, registry);

  const name = hashAtRule(text);
  const isSame = registry.serverAtRules.has(name);
  // A place stays known after `destroy()`.
  const place = root === document && serverPlaces.get(key);
  let isThere = isSame;

  if (place) {
    if (isSame && place.name === name) return true;

    if (!getSheet(place)) findServerRules(page);
    registry.serverAtRules.delete(place.name);
    deleteServerImports(place);
    // A stream can have two for one place. The last one applies.
    isThere = replaceServerRules(place, isSame ? '' : next) || isSame;
    if (!isThere) serverPlaces.delete(key);
  }
  if (isSame) serverPlaces.set(key, { css, name });
  return isThere;
}
