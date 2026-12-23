import type { Styles } from '@tenphi/tasty';

// CodeMirror owns this DOM. Scope its chrome to the class on our editor views.
export const codeMirrorStyles = {
  '.cm-editor.tasty-editor': {
    preset: 'code',
    height: '100%',
    color: '#syntax-text',
    fill: '#syntax-bg',
  },
  '.tasty-editor .cm-scroller': {
    preset: 'code',
    scrollbar: 'thin #syntax-text.15 #clear',
  },
  '.tasty-editor .cm-gutters': {
    fill: '#syntax-bg',
    color: '#syntax-comment',
    border: 0,
  },
  '.tasty-editor .cm-activeLineGutter': { fill: '#syntax-text.05' },
  '.tasty-editor .cm-activeLine': { fill: '#syntax-text.03' },
  '.tasty-editor.cm-focused .cm-cursor': { border: '#accent-text left' },
  '.cm-editor.tasty-editor.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-editor.tasty-editor .cm-selectionBackground, .cm-editor.tasty-editor .cm-content ::selection':
    {
      fill: '#accent-text.16',
    },
  '.tasty-editor .cm-panels': {
    fill: '#surface-2',
    color: '#text',
    border: 0,
    font: 'monospace',
    preset: 't4',
  },
  '.tasty-editor .cm-panels-bottom': { border: '#border top' },
  '.tasty-editor .cm-search.cm-panel': {
    display: 'flex',
    flow: 'row wrap',
    gap: '0.5x',
    padding: '1x',
    alignItems: 'center',
  },
  '.tasty-editor .cm-search .cm-textfield': {
    fill: '#surface',
    color: '#text',
    border: { '': '#border', ':focus': '#accent-surface' },
    radius: '$button-radius',
    padding: '0.5x 1x',
    font: 'monospace',
    preset: 't4',
    outline: { '': 'none', ':focus': '1ow #accent-surface' },
  },
  '.tasty-editor .cm-search .cm-button': {
    fill: { '': '#surface-3', ':hover': '#surface' },
    image: 'none',
    color: '#text',
    border: '#border',
    radius: '$button-radius',
    padding: '0.5x 1.5x',
    cursor: 'pointer',
    font: 'monospace',
    preset: 't4',
  },
  '.tasty-editor .cm-search button[name="close"]': {
    fill: '#clear',
    color: { '': '#text-soft', ':hover': '#text' },
    border: 0,
    cursor: 'pointer',
    padding: '0 1x',
    preset: 't1',
    margin: 'auto left',
  },
  '.tasty-editor .cm-search label': {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.25x',
    color: '#text',
    cursor: 'pointer',
    preset: 't4',
  },
  '.tasty-editor .cm-search input[type="checkbox"]': {
    accentColor: '#accent-surface',
  },
  '.tasty-editor .cm-search br': { hide: true },
  '.tasty-editor .cm-searchMatch': { fill: '#syntax-text.15' },
  '.tasty-editor .cm-searchMatch.cm-searchMatch-selected': {
    fill: '#syntax-text.25',
  },
  '.tasty-editor .cm-matchingBracket': {
    fill: '#syntax-text.12',
    outline: '1ow #syntax-text.20',
  },
  '.tasty-editor .cm-tooltip': {
    fill: '#syntax-bg',
    border: '#border',
  },
  '.tasty-editor .cm-tooltip-autocomplete > ul > li[aria-selected="true"]': {
    fill: '#syntax-text.10',
  },
  // Shiki adds its own marks inside CodeMirror's default highlight spans.
  '.cm-shiki .cm-line span': { color: 'inherit' },
  '.sh-text.sh-text.sh-text': { color: '#syntax-text' },
  '.sh-invalid.sh-invalid.sh-invalid': {
    color: '#syntax-operator',
    textDecoration: 'underline wavy',
  },
} satisfies Record<string, Styles>;
