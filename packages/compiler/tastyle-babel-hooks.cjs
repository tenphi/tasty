/**
 * `babel-loader` calls the hook for each module, with the loader as `this`. It
 * tells the bundler which other files decide the result. So an edit of one
 * reaches the module in the dev server, and in a build with a kept cache.
 *
 * It does so before the files are read. Turbopack would keep the error of a
 * mistake in one of them, also after a restart.
 */
module.exports = () => ({
  config({ options }) {
    const add = (file) => this.addDependency(file);
    const { configDeps = [] } = options.plugins[0].options;
    configDeps.forEach(add);

    // The plugin adds each base that the module extends.
    const bases = {
      pre: (file) => {
        file.metadata.tastyBaseFiles = { add };
      },
    };
    return { ...options, plugins: [bases, ...options.plugins] };
  },
});
