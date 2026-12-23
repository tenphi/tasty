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
  // The plugin knows the package names. In this repository, `tasty()` also comes
  // from its own file.
  importSources: ['./tasty', '../tasty'],
};
