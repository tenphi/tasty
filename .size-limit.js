/** Peers of the packages, and what Node provides. */
const external = [
  'react',
  'next/navigation',
  '@babel/core',
  '@babel/helper-plugin-utils',
  '@babel/types',
  'jiti',
  'node:*',
  'fs',
  'path',
  'crypto',
];

/** @type {import('size-limit').SizeLimitConfig} */
export default [
  {
    name: 'react (import *)',
    path: 'packages/react/dist/index.js',
    import: '*',
    limit: '61.95 kB',
  },
  {
    name: 'react (tasty)',
    path: 'packages/react/dist/index.js',
    import: '{ tasty }',
    limit: '56.15 kB',
  },
  {
    name: 'react (parseColor)',
    path: 'packages/react/dist/index.js',
    import: '{ parseColor }',
    limit: '8.53 kB',
  },
  {
    name: 'react (useRawCSS)',
    path: 'packages/react/dist/index.js',
    import: '{ useRawCSS }',
    limit: '33.35 kB',
  },
  {
    name: 'core (import *)',
    path: 'packages/core/dist/index.js',
    import: '*',
    limit: '57.4 kB',
  },
  {
    name: 'static',
    path: 'packages/compiler/dist/static/index.js',
    import: '*',
    limit: '1.05 kB',
  },
  {
    name: 'zero',
    path: 'packages/compiler/dist/zero/index.js',
    import: '*',
    limit: '42.85 kB',
  },
  {
    name: 'babel-plugin',
    path: 'packages/compiler/dist/zero/babel.js',
    import: '*',
    limit: '52.35 kB',
  },
  {
    name: 'astro client',
    path: 'packages/astro/dist/astro-client.js',
    import: '*',
    limit: '0.5 kB',
  },
  {
    name: 'ssr client',
    path: 'packages/core/dist/ssr/client.js',
    import: '{ hydrateTastyClasses }',
    limit: '0.5 kB',
  },
  {
    name: 'Next.js registry in the browser',
    path: 'packages/react/dist/ssr/next.js',
    import: '{ TastyRegistry }',
    limit: '1.05 kB',
  },
  {
    name: 'Next.js config',
    path: 'packages/compiler/dist/ssr/next-config.js',
    import: '{ withTastyNext }',
    limit: '43.65 kB',
  },
].map((check) => ({
  ...check,
  modifyEsbuildConfig: (config) => ({
    ...config,
    external,
    // What Next.js writes into a bundle for the browser.
    define: { ...config.define, 'process.env.NEXT_RUNTIME': '""' },
    // The root tsconfig maps the package names to their source.
    tsconfigRaw: {},
  }),
}));
