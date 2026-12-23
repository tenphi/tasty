export default {
  tokens: [
    '#white',
    '#black',
    '#current',
    '#clear',
    '$gap',
    '$radius',
    '$border-width',
    '$outline-width',
    '$transition',
    '$sharp-radius',
    '$bold-font-weight',
    '$icon-size',
  ],
  styles: ['viewTransitionName'],
  // This repo imports its own API by a relative path or as `@tastyle/react`, so
  // the plugin's default `@tenphi/tasty` import tracking never matches. List both
  // so `tasty({ styles })` call sites are actually linted.
  importSources: [
    '@tenphi/tasty',
    '@tastyle/react',
    './tasty',
    '../tasty',
    './src/tasty',
  ],
};
