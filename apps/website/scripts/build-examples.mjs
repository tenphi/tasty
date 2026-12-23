import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { playgroundDependencies } from './playground-dependencies.mjs';
import { execSync } from 'node:child_process';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const ROOT = join(__dirname, '..');
const EXAMPLES_DIR = join(ROOT, 'app/playground/examples');
const OUTPUT_FILE = join(ROOT, 'app/playground/lib/examples.ts');

const files = readdirSync(EXAMPLES_DIR)
  .filter((f) => f.endsWith('.tsx') && f !== 'icons.tsx')
  .sort();

if (files.length === 0) {
  console.error('No .tsx files found in', EXAMPLES_DIR);
  process.exit(1);
}

const CONFIG_FILE = join(EXAMPLES_DIR, 'default-config.ts');
const ICONS_FILE = join(EXAMPLES_DIR, 'icons.tsx');
const defaultConfig = readFileSync(CONFIG_FILE, 'utf-8');
const iconsCode = readFileSync(ICONS_FILE, 'utf-8');

// Slugs are public share links. Keep lesson names and learning order independent.
const lessons = [
  ['button', 'Stamp club', 'State maps', 'useButton'],
  ['last-scoop', 'The last scoop', 'Inherited states', 'useToggleButton'],
  ['card', 'Backstage pass', 'Sub-elements', 'useDisclosure'],
  ['variant-buffet', 'Pick & mix', 'Variants and overrides', 'useButton'],
  ['chameleon-theme', 'Flavor lab', 'Glaze color tokens', 'useRadioGroup'],
  ['mood-ring', 'Mood dial', 'Dynamic tokens', 'useSlider'],
  ['recipe-kitchen', 'Stack attack', 'Recipes', 'useButton'],
  ['toolbar-builder', 'Type foundry', 'Typography presets', 'useToggleButton'],
  ['form-laboratory', 'Secret menu', 'Combined states'],
  ['accordion-faq', 'Pop quiz', 'Disclosure states', 'useDisclosureGroup'],
  ['sundae-bar', 'Sundae bar', 'Focus and selection', 'useSelect'],
  ['parent-aware-tiles', 'Hide & seek', 'Parent selectors', 'useButton'],
  ['shared-border-radius', 'Corner shop', 'Shared edges', 'useToolbar'],
  ['chat-bubbles', 'Moon mail', 'Logical directions', 'useToggleButton'],
  ['responsive-dashboard', 'Weather station', 'Media queries', 'useTabs'],
  [
    'container-query-cards',
    'Gig poster',
    'Container queries',
    'useToggleButton',
  ],
  ['data-grid', 'Scoop standings', 'Structural selectors', 'useButton'],
  ['sticky-header', 'Night train', 'Sticky positioning', 'useToggleButton'],
  ['scroll-storybook', 'Island hopping', 'Scroll snap', 'useButton'],
  ['music-visualizer', 'Beat machine', 'Keyframes', 'useToggleButton'],
  [
    'animated-gradient-card',
    'Northern lights',
    'Typed custom properties',
    'useToggleButton',
  ],
  ['notification-toasts', 'Toast rack', 'Starting styles', 'useButton'],
  [
    'counter-style-parade',
    'Orbit report',
    'Custom counters',
    'useToggleButton',
  ],
  ['blank', 'Blank canvas', 'Start from scratch'],
];

const sources = new Map(
  files.map((file) => [basename(file, '.tsx').replace(/^\d+-/, ''), file]),
);
const examples = lessons.map(([slug, label, topic, hook]) => {
  const file = sources.get(slug);
  if (!file) throw new Error(`Missing or duplicate example: ${slug}`);
  sources.delete(slug);
  const code = readFileSync(join(EXAMPLES_DIR, file), 'utf-8');
  if (hook && !code.includes(`${hook}(`))
    throw new Error(`Missing ${hook} in ${file}`);
  return { slug, label, topic, hook, code };
});
if (sources.size || files.length !== lessons.length) {
  throw new Error(
    `Check duplicate or unlisted playground examples: ${[...sources.keys()]}`,
  );
}

const lines = [
  '// @generated — do not edit by hand. Edit files in app/playground/examples/ instead.',
  '// Regenerate with: pnpm build:examples',
  '',
  'export interface PlaygroundExample {',
  '  slug: string;',
  '  label: string;',
  '  topic: string;',
  '  hook?: string;',
  '  code: string;',
  '}',
  '',
];

for (const ex of examples) {
  const varName =
    ex.slug.replace(/-([a-z])/g, (_, c) => c.toUpperCase()).toUpperCase() +
    '_CODE';
  lines.push(`const ${varName} = ${JSON.stringify(ex.code)};`);
  lines.push('');
}

lines.push('export const EXAMPLES: PlaygroundExample[] = [');
for (const ex of examples) {
  const varName =
    ex.slug.replace(/-([a-z])/g, (_, c) => c.toUpperCase()).toUpperCase() +
    '_CODE';
  lines.push(
    `  { slug: '${ex.slug}', label: ${JSON.stringify(ex.label)}, topic: ${JSON.stringify(ex.topic)}, ${ex.hook ? `hook: ${JSON.stringify(ex.hook)},` : ''} code: ${varName} },`,
  );
}
lines.push('];');
lines.push('');
lines.push('export const DEFAULT_EXAMPLE = EXAMPLES[0];');
lines.push('');
lines.push(
  'export function findExample(slug: string): PlaygroundExample | undefined {',
);
lines.push('  return EXAMPLES.find((e) => e.slug === slug);');
lines.push('}');
lines.push('');
lines.push(`export const DEFAULT_CONFIG = ${JSON.stringify(defaultConfig)};`);
lines.push('');
lines.push(`export const ICONS_CODE = ${JSON.stringify(iconsCode)};`);
lines.push('');
lines.push(
  `export const SYNCED_DEPS: Record<string, string> = ${JSON.stringify(
    playgroundDependencies(),
  )};`,
);
lines.push('');

writeFileSync(OUTPUT_FILE, lines.join('\n'), 'utf-8');

try {
  execSync(`npx prettier --write "${OUTPUT_FILE}"`, { stdio: 'ignore' });
} catch {
  // Prettier not available — skip formatting
}

console.log(`Generated ${OUTPUT_FILE} with ${examples.length} example(s).`);
