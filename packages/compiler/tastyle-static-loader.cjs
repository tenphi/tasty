/**
 * Turbopack loads a loader with `require()`, which gives an ES module only
 * since Node 22.12. So this file is CommonJS, and imports the loader itself.
 */
module.exports = async function tastyleStaticLoader() {
  const { loadCSS } = await import('./dist/zero/next-css.js');
  return loadCSS(this);
};
