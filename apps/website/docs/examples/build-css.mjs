import { URL } from 'node:url';
import { writeFileSync } from 'node:fs';
import {
  configure,
  extractConfigProperties,
  extractStylesForSelector,
} from '@tastyle/compiler/zero';

configure({ units: { u: '4px' } });

// #region output
const tokens = { '#accent': 'oklch(48% 0.15 270)' };
const css = [
  ...extractConfigProperties().map(({ css }) => css),
  extractStylesForSelector(':root', tokens).css,
  extractStylesForSelector('.receipt', {
    padding: '4u',
    border: '#accent',
    radius: '1r',
    opacity: { _: '1', pending: '.6' },
  }).css,
].join('\n');
// #endregion output

writeFileSync(new URL('./receipt.css', import.meta.url), css);
