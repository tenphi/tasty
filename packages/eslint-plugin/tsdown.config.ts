import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
  },
  format: 'esm',
  outDir: 'dist',
  unbundle: true,
  // Rule implementation types are build-time only. Public types are standalone.
  deps: { neverBundle: [/^@typescript-eslint\/utils(?:\/|$)/] },
  dts: true,
  // Without this, the types keep a bare `import` of each package that only
  // unexported types come from, and consumers don't have all of them.
  treeshake: {
    moduleSideEffects: (_id, external) => (external ? false : undefined),
  },
  // The rules report what Tasty says in development, also where a check of the
  // code runs with `NODE_ENV=production`.
  define: { 'process.env.NODE_ENV': '"development"' },
  platform: 'node',
  target: 'es2022',
  sourcemap: true,
  clean: true,
  fixedExtension: false,
});
