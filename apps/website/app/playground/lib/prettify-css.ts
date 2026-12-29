/**
 * What stays as it is, and can have a brace that is not one of a rule: an
 * escape, a string, the address of a `url()` and a comment.
 */
export const CSS_TEXT = String.raw`\\[^]|"(?:\\[^]|[^"\\])*"?|'(?:\\[^]|[^'\\])*'?|(?<![\w-])url\((?:\\[^]|[^"'()\\])*\)|\/\*[^]*?\*\/`;

export function prettifyCSS(css: string): string {
  const texts: string[] = [];
  const lines = css
    .replace(
      new RegExp(CSS_TEXT, 'gi'),
      (text) => `\0${texts.push(text) - 1}\0`,
    )
    .replace(/\s+/g, ' ')
    .replace(/ ?\{/g, ' {\n')
    .replace(/\}/g, '\n}\n')
    .replace(/;/g, ';\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const result: string[] = [];
  let indent = 0;

  for (const line of lines) {
    if (line === '}') {
      const last = result.at(-1);
      // The last declaration of a rule often has no semicolon.
      if (last && !/[;{}]$/.test(last)) result[result.length - 1] += ';';
      indent = Math.max(0, indent - 1);
    }

    result.push('  '.repeat(indent) + line);

    if (line.endsWith('{')) indent++;
  }

  return result.join('\n').replace(/\0(\d+)\0/g, (_, index) => texts[index]);
}
