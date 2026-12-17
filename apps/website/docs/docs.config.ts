import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineDocsConfig } from '@tenphi/cookbook/config';
import { brandBlue, brandRed, ink, secondary, surface } from '../app/brand.mjs';

const blue = { hue: brandBlue.hue, tone: 42 };
const red = {
  from: { h: brandRed.hue, s: brandRed.saturation / 100, t: 0.52 },
};

const navigation = {
  items: [
    {
      label: 'Start Here',
      items: [
        { label: 'Introduction', link: '/' },
        { label: 'Docs Hub', link: '/docs-hub' },
        { label: 'Getting Started', link: '/getting-started' },
        { label: 'Methodology', link: '/methodology' },
        { label: 'Comparison', link: '/comparison' },
        { label: 'Adoption Guide', link: '/adoption' },
        { label: 'Migration Guide (v2 → v3)', link: '/migration-v3' },
      ],
    },
    {
      label: 'Tasks',
      items: [
        { label: 'Components with Parts', link: '/component-parts' },
        { label: 'Interactive States', link: '/interactive-states' },
        { label: 'Motion', link: '/motion' },
        { label: 'Typography', link: '/typography' },
      ],
    },
    {
      label: 'Styling',
      items: [
        { label: 'Style DSL', link: '/dsl' },
        { label: 'Style Properties', link: '/styles' },
        { label: 'Style Rules for AI Agents', link: '/ai-agents' },
        { label: 'Configuration', link: '/configuration' },
        { label: 'Plugins & Extension Points', link: '/plugins' },
      ],
    },
    {
      label: 'Rendering',
      items: [
        { label: 'React API', link: '/react-api' },
        { label: 'Zero Runtime', link: '/tasty-static' },
        { label: 'Zero Runtime Setup', link: '/tasty-static-setup' },
        { label: 'Server-Side Rendering', link: '/ssr' },
      ],
    },
    {
      label: 'Design Systems',
      items: [{ label: 'Building a Design System', link: '/design-system' }],
    },
    {
      label: 'Internals',
      items: [
        { label: 'Style Rendering Pipeline', link: '/pipeline' },
        { label: 'Style Injector', link: '/injector' },
        { label: 'Debug Utilities', link: '/debug' },
        { label: 'Runtime Benchmarks', link: '/runtime-benchmarks' },
      ],
    },
    {
      label: 'Ecosystem',
      items: [
        { label: 'Playground', link: 'https://tasty.style/playground' },
        {
          label: 'ESLint Plugin',
          link: 'https://github.com/tenphi/eslint-plugin-tasty',
        },
        {
          label: 'VSCode Extension',
          link: 'https://github.com/tenphi/tasty-vscode-extension',
        },
        { label: 'Glaze', link: 'https://github.com/tenphi/glaze' },
        {
          label: 'Website Repo',
          link: 'https://github.com/tenphi/tasty.style',
        },
      ],
    },
  ],
};

// A local Tasty checkout may predate the site's sidebar. Keep checking
// the upstream checkout in CI so a missing page fails the build.
const checkout = '../../tasty';
const linkedPages = navigationRoutes(navigation).filter(
  (route) => route.startsWith('/') && route !== '/' && route !== '/docs-hub',
);
const TASTY_ROOT =
  process.env.CI === 'true' ||
  linkedPages.every((route) =>
    existsSync(new URL(`${checkout}/docs${route}.md`, import.meta.url)),
  )
    ? checkout
    : '../node_modules/@tenphi/tasty';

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
      Markdown: { overflowWrap: 'anywhere' },
      Document: {
        // The introduction includes a screenshot with a fixed HTML width.
        ResponsiveWidth: {
          inlineSize: { '@own(:is(img[width]))': 'max 100%' },
        },
      },
    },
    palette: {
      surface,
      text: ink,
      'text-soft': secondary,
      border: { hue: surface.hue },
      'border-strong': { hue: surface.hue },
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
  editLink: { baseUrl: 'https://github.com/tenphi/tasty/edit/main/' },
  redirects: { '/introduction': '/' },
  content: {
    allowOutsideRoot: true,
    sources: [
      {
        id: 'intro',
        // The published package omits the images referenced by the README.
        root: checkout,
        file: 'README.md',
        route: '/',
        title: 'Introduction',
      },
      {
        id: 'hub',
        root: TASTY_ROOT,
        file: 'docs/README.md',
        route: '/docs-hub',
        title: 'Docs Hub',
      },
      {
        id: 'docs',
        root: TASTY_ROOT,
        glob: 'docs/*.md',
        base: 'docs',
        exclude: ['docs/README.md'],
      },
    ],
  },
  navigation,
});

/** Routes a navigation tree links to, including group links. */
function navigationRoutes(node: unknown): string[] {
  if (typeof node === 'string') return [node];
  if (Array.isArray(node)) return node.flatMap(navigationRoutes);
  if (!node || typeof node !== 'object') return [];

  const { link, items } = node as { link?: unknown; items?: unknown };

  return [
    ...(typeof link === 'string' ? [link] : []),
    ...navigationRoutes(items),
  ];
}

// Cookbook builds a doc that the sidebar does not list without complaint, so
// fail CI (which clones tasty/main) when tasty gains one. A developer's
// adjacent checkout may be a feature branch with unreleased docs, which must
// not break local builds.
if (process.env.CI === 'true') {
  const listed = new Set(navigationRoutes(config.navigation));
  const docsDir = fileURLToPath(
    new URL(`${TASTY_ROOT}/docs/`, import.meta.url),
  );
  const unlisted = readdirSync(docsDir)
    .filter((name) => name.endsWith('.md'))
    .map((name) =>
      name === 'README.md' ? '/docs-hub' : `/${name.slice(0, -3)}`,
    )
    .filter((route) => !listed.has(route));

  if (unlisted.length) {
    throw new Error(
      `Add ${unlisted.join(', ')} to the sidebar in docs/docs.config.ts.`,
    );
  }
}

export default config;
