import { zipSync, strToU8 } from 'fflate';
import { ICONS_CODE, SYNCED_DEPS } from './examples';
import { VITE_CONFIG } from './vite-config.mjs';

const PACKAGE_JSON = JSON.stringify(
  {
    name: 'tasty-playground',
    private: true,
    type: 'module',
    scripts: { dev: 'vite' },
    dependencies: {
      react: '^19.1.0',
      'react-dom': '^19.1.0',
      // Generated from the site's package.json by scripts/build-examples.mjs,
      // so a downloaded project matches the versions the playground ran.
      ...SYNCED_DEPS,
    },
    devDependencies: {
      '@vitejs/plugin-react': '^4.5.2',
      vite: '^6.3.5',
      typescript: '^5.8.3',
      '@types/react': '^19.1.2',
      '@types/react-dom': '^19.1.2',
    },
  },
  null,
  2,
);

const INDEX_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Tasty Playground</title>
</head>
<body>
  <div id="app"></div>
  <script type="module" src="/src/main.tsx"></script>
</body>
</html>`;

const TSCONFIG_JSON = JSON.stringify(
  {
    compilerOptions: {
      target: 'ES2020',
      module: 'ESNext',
      moduleResolution: 'bundler',
      jsx: 'react-jsx',
      strict: true,
      esModuleInterop: true,
      skipLibCheck: true,
      forceConsistentCasingInFileNames: true,
    },
    include: ['src'],
  },
  null,
  2,
);

const MAIN_TSX = `import './config';
import { App } from './App';
import { createRoot } from 'react-dom/client';

const root = createRoot(document.getElementById('app')!);
root.render(<App />);
`;

const README_MD = `# Tasty Playground Project

Exported from the [Tasty Playground](https://tasty.style/playground).

## Getting Started

\`\`\`bash
npm install
npm run dev
\`\`\`

Then open the URL shown in the terminal. Edit \`src/App.tsx\` to change the
example and \`src/config.ts\` to change Tasty recipes, presets and Glaze colors.

UniAria is available for keyboard, pointer and accessibility behavior.
Import only the hooks you use, such as \`useButton\` from \`@uniaria/react/button\`.
`;

export function downloadProject(
  code: string,
  config: string,
  slug: string,
): void {
  const dirName = `tasty-playground-${slug}`;

  const files: Record<string, Uint8Array> = {
    [`${dirName}/package.json`]: strToU8(PACKAGE_JSON),
    [`${dirName}/index.html`]: strToU8(INDEX_HTML),
    [`${dirName}/vite.config.ts`]: strToU8(VITE_CONFIG),
    [`${dirName}/tsconfig.json`]: strToU8(TSCONFIG_JSON),
    [`${dirName}/README.md`]: strToU8(README_MD),
    [`${dirName}/src/main.tsx`]: strToU8(MAIN_TSX),
    [`${dirName}/src/App.tsx`]: strToU8(code),
    [`${dirName}/src/config.ts`]: strToU8(config),
    [`${dirName}/src/icons.tsx`]: strToU8(ICONS_CODE),
  };

  const zipped = zipSync(files, { level: 6 });
  const blob = new Blob([zipped.buffer as ArrayBuffer], {
    type: 'application/zip',
  });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = `${dirName}.zip`;
  document.body.appendChild(a);
  a.click();

  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
