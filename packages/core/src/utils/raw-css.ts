/**
 * The `@import` rules, with the comments and the rules that can precede one. A
 * comment has only one way to match, or many of them would take forever.
 */
const IMPORTS =
  /^(?:(?:\s|\/\*[^*]*\*+(?:[^/*][^*]*\*+)*\/|@(?:charset|layer)\b[^;{]*;)*@import\b(?:"[^"]*"|'[^']*'|\((?:"[^"]*"|'[^']*'|[^"')])*\)|[^"'({;])*;)+/i;

/**
 * Splits CSS after its last `@import`. A browser reads one only before all other
 * rules, so it has to leave the CSS that follows other CSS in a sheet.
 */
export function splitImports(css: string): [imports: string, rest: string] {
  // The last rule needs no semicolon.
  const imports = IMPORTS.exec(css + ';')?.[0] ?? '';
  return [imports, css.slice(imports.length)];
}

/** Joins CSS for one sheet, with the `@import` rules first. */
export function joinCSS(texts: Iterable<string>): string {
  const parts = Array.from(texts, splitImports);
  return [...parts.map(([imports]) => imports), ...parts.map(([, css]) => css)]
    .filter(Boolean)
    .join('\n');
}

/**
 * CSS as the text of a `<style>` tag. The first `</style` ends the tag, also one
 * in an SVG in a data URL.
 */
export function toTagText(css: string): string {
  return css.replace(/<\/(?=style)/gi, '<\\/');
}
