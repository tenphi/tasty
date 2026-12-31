/**
 * Names the files of the configuration to Turbopack, before Babel compiles a
 * module. `babel-loader` names them only when that worked. So after a mistake in
 * one of them, Turbopack would keep the error when the file is right again, and
 * also after a restart.
 */
module.exports = function tastyleConfigLoader(source, map) {
  for (const file of this.getOptions().files) this.addDependency(file);
  this.callback(null, source, map);
};
