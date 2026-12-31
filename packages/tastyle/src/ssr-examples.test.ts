/** Runs the code of `docs/ssr.md` as a person copies it. */
import { readFileSync } from 'node:fs';

it('the streaming example for a page that React renders writes nothing after the end', () => {
  const docs = readFileSync(new URL('../docs/ssr.md', import.meta.url), 'utf8');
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

  // The timer of the last part. `res` throws then, unless a fast client has
  // everything, and the server stops.
  written.length = 0;
  writePart();
  expect(written).toEqual([]);
});
