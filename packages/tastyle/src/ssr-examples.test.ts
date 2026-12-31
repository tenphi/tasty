/** Runs the code of `docs/ssr.md` as a person copies it. */
import { readFileSync } from 'node:fs';

const docs = readFileSync(new URL('../docs/ssr.md', import.meta.url), 'utf8');

it('the streaming example moves each <style> out of the root, which React can empty', () => {
  const [, code] = /(const writeStyles = .*?\n};)/s.exec(docs)!;
  const written: string[] = [];
  const writeStyles = new Function(
    'collector',
    'res',
    `${code}\nreturn writeStyles;`,
  )(
    { flushCSS: () => '.t1 {}', getRenderedClassNames: () => ['t1'] },
    { write: (html: string) => written.push(html) },
  ) as () => void;

  writeStyles();
  expect(written).toEqual([
    '<style data-tastyle-ssr>.t1 {}</style>' +
      '<script>document.head.append(document.currentScript.previousSibling)</script>',
    '<script>(window.__TASTY__=window.__TASTY__||[]).push(...["t1"])</script>',
  ]);
});

it('the streaming example for a page that React renders writes nothing after the end', () => {
  const [, code] = /```tsx\n(let isFirst = true;.*?)```/s.exec(docs)!;

  const chunks: Buffer[] = [];
  const written: string[] = [];
  const res = { write: (html: string) => written.push(html) };
  const writePart = new Function(
    'chunks',
    'res',
    'writeStyles',
    `${code}\nreturn writePart;`,
  )(chunks, res, () => written.push('<style></style>')) as () => void;

  chunks.push(Buffer.from('<!DOCTYPE html><html><he'));
  chunks.push(Buffer.from('ad></head><body>'));
  writePart();
  chunks.push(Buffer.from('</body></html>'));
  writePart();
  expect(written.join('')).toBe(
    '<!DOCTYPE html><html><head><style></style></head><body>' +
      '<style></style></body></html>',
  );

  // The last `setImmediate()` runs after `res.end()`. A write would stop the
  // server then, unless the client has received everything.
  written.length = 0;
  writePart();
  expect(written).toEqual([]);
});
