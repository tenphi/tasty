import { readFileSync } from 'node:fs';
import { defineDocsConfig } from '@tenphi/cookbook/config';
import {
  brandBlue,
  brandRed,
  ink,
  line,
  secondary,
  surface,
} from '../app/brand.mjs';

const blue = { hue: brandBlue.hue, tone: 42 };
const red = {
  from: { h: brandRed.hue, s: brandRed.saturation / 100, t: 0.52 },
};

const reference = '../node_modules/tastyle';

const { version } = JSON.parse(
  readFileSync(new URL(`${reference}/package.json`, import.meta.url), 'utf8'),
);

/**
 * The sections about `tastyDebug`, which is gone. A page can't have a redirect
 * and a heading of the same ID, and the site can run a version that still has
 * them.
 */
const debugRedirects: Record<string, string> = readFileSync(
  new URL(`${reference}/docs/debug.md`, import.meta.url),
  'utf8',
).includes('## API Reference')
  ? { '/debug#environments-without-a-dom': '/debug#without-a-dom' }
  : {
      '/debug#quick-start': '/debug',
      '/debug#options': '/debug',
      '/debug#environments-without-a-dom': '/ssr#serverstylecollector',
      '/debug#api-reference': '/migration-v4#tastydebug',
      '/debug#csstarget-opts-string': '/debug#get-the-css-as-text',
      '/debug#inspecttarget-opts-inspectresult': '/debug#look-at-the-element',
      '/debug#summaryopts-summary': '/migration-v4#tastydebug',
      '/debug#chunksopts-chunkbreakdown': '/migration-v4#tastydebug',
      '/debug#cacheopts-cachestatus': '/migration-v4#tastydebug',
      '/debug#cleanupopts-void': '/injector#unused-styles',
      '/debug#help-void': '/migration-v4#tastydebug',
      '/debug#install-void': '/migration-v4#tastydebug',
      '/debug#shadow-dom-support': '/injector#shadow-dom',
      '/debug#common-workflows': '/debug',
      '/debug#debugging-a-components-styles': '/debug#look-at-the-element',
      '/debug#checking-cache-efficiency': '/migration-v4#tastydebug',
      '/debug#monitoring-css-growth': '/debug#get-the-css-as-text',
    };

const navigation = {
  tabs: [
    {
      label: 'Guides',
      link: '/',
      items: [
        {
          label: 'Start',
          items: [
            { label: 'The last scoop', link: '/' },
            { label: 'Install Tasty', link: '/install' },
            { label: 'Set up an agent', link: '/agents' },
            { label: 'Is Tasty a fit?', link: '/fit' },
          ],
        },
        {
          label: 'Learn',
          items: [
            '/states',
            '/override',
            { label: 'Tokens and units', link: '/tokens' },
            { label: 'Component parts', link: '/parts' },
            { label: 'Container queries', link: '/container' },
            { label: 'Motion preferences', link: '/motion-lab' },
            { label: 'Modern CSS and fallbacks', link: '/modern-css' },
          ],
        },
        {
          label: 'Build a system',
          items: [
            { label: 'Shared vocabulary', link: '/vocabulary' },
            { label: 'Override contracts', link: '/contracts' },
            { label: 'Parts and portals', link: '/portals' },
            { label: 'A second brand', link: '/brands' },
            { label: 'Language extensions', link: '/extensions' },
            { label: 'Adopt one component', link: '/adopt' },
          ],
        },
      ],
    },
    {
      label: 'Ship',
      link: '/react',
      items: [
        {
          label: 'Choose an output',
          items: [
            { label: 'React runtime', link: '/react' },
            { label: 'Standalone CSS in Node', link: '/node' },
            { label: 'Babel and Vite', link: '/extract' },
          ],
        },
        {
          label: 'Server rendering',
          items: [
            { label: 'Next.js', link: '/next' },
            { label: 'Astro', link: '/astro' },
            { label: 'Custom SSR and hydration', link: '/server' },
          ],
        },
        {
          label: 'Team setup',
          items: [{ label: 'Types, lint and CI', link: '/tooling' }],
        },
      ],
    },
    {
      label: 'Reference',
      link: '/properties',
      items: [
        {
          label: 'Look up',
          items: [
            '/properties',
            { label: 'State keys and merging', link: '/keys' },
            '/values',
            '/at-rules',
            '/cli',
          ],
        },
        {
          label: 'Style language',
          items: [
            { label: 'Style properties', link: '/styles' },
            { label: 'Style language', link: '/dsl' },
            { label: 'Typography', link: '/typography' },
            { label: 'Motion', link: '/motion' },
            { label: 'Interaction states', link: '/interactive-states' },
          ],
        },
        {
          label: 'Components',
          items: [
            '/react-api',
            { label: 'Sub-elements', link: '/component-parts' },
            { label: 'Building a design system', link: '/design-system' },
            { label: 'Methodology', link: '/methodology' },
          ],
        },
        {
          label: 'Project setup',
          items: [
            '/configuration',
            { label: 'Plugins', link: '/plugins' },
            { label: 'Static API', link: '/tasty-static' },
            { label: 'Extraction setup', link: '/tasty-static-setup' },
            { label: 'Server APIs', link: '/ssr' },
          ],
        },
        {
          label: 'Adoption',
          items: [
            '/getting-started',
            '/comparison',
            '/adoption',
            { label: 'v3 to v4 changes', link: '/migration-v4' },
            { label: 'v2 to v3 changes', link: '/migration-v3' },
          ],
        },
      ],
    },
    {
      label: 'Troubleshoot',
      link: '/inspect',
      items: [
        { label: 'Find the winning rule', link: '/inspect' },
        { label: 'Missing tokens or styles', link: '/missing' },
        { label: 'Build and hydration', link: '/shipping' },
        { label: 'Upgrade to Tasty 4', link: '/upgrade' },
        { label: 'Debugging styles', link: '/debug' },
      ],
    },
    {
      label: 'Inside Tasty',
      link: '/compiler',
      items: [
        { label: 'The compiler', link: '/compiler' },
        { label: 'Injection and caching', link: '/lifetime' },
        { label: 'Measure performance', link: '/measure' },
        { label: 'The agent experiment', link: '/experiment' },
        { label: 'Tasty in production', link: '/in-use' },
        {
          label: 'Implementation',
          items: [
            { label: 'Rendering pipeline', link: '/pipeline' },
            { label: 'Style injector', link: '/injector' },
            { label: 'Runtime benchmarks', link: '/runtime-benchmarks' },
          ],
        },
      ],
    },
  ],
};

const config = defineDocsConfig({
  site: {
    title: 'Tasty',
    description:
      'Guides and reference for Tasty, the styling engine for design systems.',
    url: 'https://tasty.style',
    repository: 'https://github.com/tenphi/tasty',
    logo: {
      light: '../public/tasty.svg',
      dark: '../public/tasty-dark.svg',
      href: 'https://tasty.style/',
    },
    favicon: '../public/favicon.svg',
    seo: {
      // The landing page's social card (public/home-og.png).
      image: {
        src: 'https://tasty.style/home-og.png',
        alt: 'Tasty — CSS ♥ AI. You decide what wins.',
        width: 1200,
        height: 630,
      },
    },
    headerLinks: [
      {
        label: `Tasty ${version}`,
        link: `https://github.com/tenphi/tasty/releases/tag/v${version}`,
      },
      {
        label: 'Playground',
        link: 'https://tasty.style/playground',
        variant: 'primary',
      },
    ],
  },
  head: [
    {
      tag: 'script',
      attrs: {
        defer: true,
        src: 'https://umami.tenphi.me/script.js',
        'data-website-id': 'ce86ad56-979e-4eb6-aaaa-6751dad7302a',
      },
    },
  ],
  theme: {
    brand: { ...brandBlue, tone: 42 },
    presets: {
      body: { boldFontWeight: 600 },
      small: { boldFontWeight: 600 },
      navigation: { boldFontWeight: 600 },
    },
    styles: {
      MainContent: {
        Panel: {
          '$padding-block-end': { '@own(:first-of-type)': '0' },
          '$padding-block-start': { '@own(:nth-of-type(2))': '1x' },
        },
      },
      Markdown: {
        overflowWrap: 'anywhere',
        BlockSpacing: { '$margin-block-start': { '@prose-block': '2x' } },
        HeadingSpacing: { '$margin-block-start': { '@prose-heading': '1em' } },
      },
    },
    palette: {
      surface,
      text: ink,
      'text-soft': secondary,
      border: line,
      'border-strong': line,
      'accent-surface-subtle': {
        type: 'mix',
        base: 'surface',
        target: 'accent-surface',
        space: 'srgb',
        value: [10, 15],
      },
      'accent-surface-2-subtle': {
        type: 'mix',
        base: 'surface-2',
        target: 'accent-surface',
        space: 'srgb',
        value: [10, 15],
      },
      info: blue,
      blue,
      'blue-text': blue,
      danger: red,
      red,
      'red-text': red,
      'syntax-bg': surface,
      'syntax-text': ink,
      'syntax-keyword': blue,
      'syntax-function': blue,
      'syntax-value': blue,
      'syntax-string': red,
    },
  },
  navigation,
  // The old introduction was the package README. Keep bookmarks to its sections.
  redirects: {
    '/introduction': '/',
    // The style rules for agents now ship only inside the package.
    '/ai-agents': '/agents',
    '/#installation': '/install',
    '/#1-write-a-component': '/react',
    '/#2-bring-in-your-design-system': '/vocabulary',
    '/#design-system-integration': '/vocabulary',
    '/#3-add-states-and-a-typed-api': '/contracts',
    '/#4-extend-a-component': '/override',
    '/#how-it-works': '/compiler',
    '/#built-in-units': '/values',
    '/#recipes': '/dsl#recipes',
    '/#component-api': '/react-api',
    '/#style-props': '/react-api#style-props',
    '/#mod-props': '/react-api#mod-props',
    '/#token-props': '/react-api#token-props',
    '/#variants': '/react-api#variants',
    '/#sub-elements': '/parts',
    '/#types-and-linting': '/tooling',
    '/#typescript': '/tooling',
    '/#eslint-and-oxlint': '/tooling',
    '/#tooling': '/tooling',
    '/#eslint-plugin': '/tooling',
    '/#vs-code-extension': '/tooling',
    '/#css-coverage': '/properties',
    '/#style-functions': '/at-rules#functions',
    '/#rendering-modes': '/install#stylesheet',
    '/#entry-points': '/install#stylesheet',
    '/#glaze': '/brands#glaze',
    '/#debugging': '/inspect',
    '/#ai-coding-agents': '/agents',
    '/#performance': '/measure',
    '/#bundle-size': '/measure',
    '/#runtime': '/measure',
    '/#browser-support': '/in-use#browsers',
    '/#built-with-tasty': '/in-use#projects',
    '/#tastystyle-source': '/in-use#projects',
    '/#cookbook-source': '/in-use#projects',
    '/#cube-cloud': '/in-use#projects',
    '/#cube-cloud-for-excel-and-google-sheets': '/in-use#projects',
    '/#cube-ui-kit-storybook': '/in-use#projects',
    '/#license': '/in-use#license',
    // Sections of the reference that Tasty 4 renamed, merged or removed. The
    // two phases point to their parent: Cookbook checks a heading with a dash
    // under another ID than the page has.
    '/adoption#phase-1--pilot-one-state-heavy-component':
      '/adoption#incremental-adoption',
    '/adoption#phase-5--expand-state-resolution':
      '/adoption#incremental-adoption',
    '/comparison#tasty-vs-stitches-deprecated--emotion':
      '/comparison#tasty-vs-emotion',
    '/comparison#comparison-by-abstraction-level':
      '/comparison#high-level-positioning',
    '/comparison#direct-styling-tools': '/comparison#high-level-positioning',
    '/comparison#typed-styling-engines': '/comparison#high-level-positioning',
    '/comparison#design-system-language-engines':
      '/comparison#what-makes-tasty-different',
    '/comparison#summary': '/comparison#when-tasty-is-a-strong-fit',
    '/configuration#color-space': '/migration-v4#removed-exports-and-options',
    '/configuration#migrating-off-colorspace':
      '/migration-v4#removed-exports-and-options',
    '/configuration#migrating-off-the-channel-companions':
      '/dsl#color-tokens--opacity',
    '/debug#overview': '/debug',
    ...debugRedirects,
    '/design-system#what-product-engineers-can-do':
      '/design-system#what-to-use',
    '/design-system#learn-more': '/docs-hub',
    '/dsl#_--fallback-floor': '/dsl#__--fallback-floor',
    '/dsl#_-vs-the--default': '/dsl#_-or-__',
    '/dsl#learn-more': '/docs-hub',
    '/injector#overview': '/injector',
    '/injector#architecture': '/injector#how-rules-are-written',
    '/injector#core-api': '/injector#rules',
    '/injector#injectrules-options-injectresult':
      '/injector#injectrules-options',
    '/injector#injectglobalrules-options--dispose---void-':
      '/injector#injectglobalrules-options',
    '/injector#injectrawcsscss-options--dispose---void-':
      '/injector#injectrawcsscss-options',
    '/injector#userawcsscss-options-or-userawcssfactory-deps-options':
      '/react-api#userawcss',
    '/injector#createinjectorconfig-styleinjector':
      '/injector#createinjectorconfig',
    '/injector#keyframessteps-nameoroptions-keyframesresult':
      '/injector#at-rules',
    '/injector#configureconfig-void': '/configuration#options',
    '/injector#at-rule-injection': '/injector#at-rules',
    '/injector#advanced-features': '/injector#how-rules-are-written',
    '/injector#style-result-format': '/injector#injectrules-options',
    '/injector#batched-injection': '/configuration#batched-injection',
    '/injector#deduplication--performance': '/injector#injectrules-options',
    '/injector#pinning': '/injector#injectrules-options',
    '/injector#garbage-collection': '/injector#unused-styles',
    '/injector#shadow-dom-support': '/injector#shadow-dom',
    '/injector#ssr--testing': '/injector#tests',
    '/injector#server-side-rendering': '/ssr',
    '/injector#test-environment-detection': '/injector#tests',
    '/injector#memory-management-in-tests': '/injector#tests',
    '/injector#development-features': '/debug',
    '/injector#performance-metrics': '/debug',
    '/injector#debug-information': '/debug',
    '/injector#cleanup-history': '/debug',
    '/injector#performance-optimizations': '/injector#unused-styles',
    '/injector#best-practices': '/injector#unused-styles',
    '/injector#memory-management': '/injector#unused-styles',
    '/injector#integration-with-tasty': '/react-api',
    '/injector#when-to-use-direct-injection': '/injector',
    '/pipeline#_-fallback-floor': '/pipeline#__-fallback-floor',
    '/pipeline#3-early-contradiction-detection': '/pipeline#simplification',
    '/pipeline#4-aggressive-caching': '/pipeline#caching-strategy',
    '/react-api#learn-more': '/docs-hub',
    '/runtime-benchmarks#reading-the-results-together': '/runtime-benchmarks',
    '/ssr#zero-runtime-terminology': '/ssr#pages-without-tasty-in-the-browser',
    '/ssr#options': '/ssr#2-add-to-root-layout',
    '/ssr#tastyregistry': '/ssr#2-add-to-root-layout',
    '/ssr#withtastynextoptions': '/ssr#optional-shared-globals-stylesheet',
    '/ssr#zero-setup-static-pages': '/ssr#without-the-integration',
    '/ssr#astro-integration-recommended': '/ssr#astro',
    '/ssr#with-islands-default': '/ssr#astro',
    '/ssr#static-only-no-client-js': '/ssr#pages-without-tasty-in-the-browser',
    '/ssr#how-it-works-2': '/ssr#astro',
    '/ssr#tastyintegrationoptions': '/ssr#astro',
    '/ssr#manual-middleware-advanced': '/ssr#your-own-middleware',
    '/ssr#options-1': '/ssr#your-own-middleware',
    '/ssr#tastymiddlewareoptions': '/ssr#your-own-middleware',
    '/ssr#asynclocalstorage-not-available':
      '/ssr#runwithcollector-needs-asynclocalstorage',
    '/styles#two-colors-separated-by-a-space-deprecated': '/styles#one-color',
    '/styles#two-colors-mixed-with-a-comma-deprecated': '/styles#one-color',
  },
  content: {
    allowOutsideRoot: true,
    sources: [
      { id: 'guides', root: '.', glob: 'pages/*.mdx', base: 'pages' },
      {
        id: 'package',
        root: reference,
        file: 'README.md',
        route: '/package',
        title: 'Package overview',
      },
      {
        id: 'directory',
        root: reference,
        file: 'docs/README.md',
        route: '/docs-hub',
        title: 'Package directory',
      },
      {
        id: 'docs',
        root: reference,
        glob: 'docs/*.md',
        base: 'docs',
        exclude: ['docs/README.md'],
      },
    ],
  },
});

export default config;
