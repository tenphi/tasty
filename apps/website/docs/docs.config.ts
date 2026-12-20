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

const reference = '../node_modules/@tenphi/tasty';

const { version } = JSON.parse(
  readFileSync(new URL(`${reference}/package.json`, import.meta.url), 'utf8'),
);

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
        { label: 'Upgrade from v2', link: '/upgrade' },
        { label: 'Debug utilities', link: '/debug' },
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
        alt: 'Tasty — One set of styling rules for you and AI',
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
        // `ai-agents.md` left the package after 3.26.4. Drop it from this
        // list once the site is past that version.
        exclude: ['docs/README.md', 'docs/ai-agents.md'],
      },
    ],
  },
});

export default config;
