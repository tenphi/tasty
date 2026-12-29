import { configure } from '@tastyle/react';

import { tokens, presets } from './design-system';
import { codeMirrorStyles } from './playground/lib/codemirror-styles';
import { states } from './states';

configure({
  states,
  units: { bw: 'var(--border-width)', ow: 'var(--outline-width)' },
  tokens,
  presets,
  globalStyles: {
    '*, *::before, *::after': {
      boxSizing: 'border-box',
    },
    html: {
      scrollPadding: 0,
      scrollPaddingTop: '$header-height',
    },
    body: {
      '-webkit-text-size-adjust': '100%',
      textSizeAdjust: '100%',
      margin: 0,
      padding: 0,
      fill: '#surface',
      color: '#text',
      font: true,
      preset: 't2',
    },
    // Scope the mobile scroll lock to this route, including its loading screen.
    'html:has([data-playground]), body:has([data-playground])': {
      overflow: { _: 'visible', '@mobile': 'hidden' },
      overscrollBehavior: { _: 'auto', '@mobile': 'none' },
    },
    'code, pre, kbd': {
      preset: 'code',
    },
    'b, strong': {
      fontWeight: '$bold-font-weight',
    },
    ...codeMirrorStyles,
    '.sh-c.sh-c.sh-c': {
      color: '#syntax-comment',
      fontStyle: 'italic',
    },
    '.sh-p.sh-p.sh-p': { color: '#syntax-punctuation' },
    '.sh-k.sh-k.sh-k': { color: '#syntax-keyword' },
    '.sh-s.sh-s.sh-s': { color: '#syntax-string' },
    '.sh-t.sh-t.sh-t': { color: '#syntax-token' },
    '.sh-r.sh-r.sh-r': { color: '#syntax-property' },
    '.sh-n.sh-n.sh-n': { color: '#syntax-number' },
    '.sh-f.sh-f.sh-f': { color: '#syntax-function' },
    '.sh-v.sh-v.sh-v': { color: '#syntax-value' },
    '.sh-o.sh-o.sh-o': { color: '#syntax-operator' },
  },
});
