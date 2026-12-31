import { zipSync, strToU8 } from 'fflate';
import { ICONS_CODE, SYNCED_DEPS } from './examples';
import { VITE_CONFIG } from './vite-config.mjs';

const PACKAGE_JSON = JSON.stringify(
  {
    name: 'tasty-playground',
    private: true,
    type: 'module',
    scripts: {
      dev: 'vite',
      build: 'vite build',
      typecheck: 'tsc --noEmit',
    },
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
  <meta name="color-scheme" content="light dark" />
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

You need Node.js 22 or later.

\`\`\`bash
npm install
npm run dev
\`\`\`

Then open the URL shown in the terminal. Edit \`src/App.tsx\` to change the
example and \`src/config.ts\` to change Tasty recipes, presets and Glaze colors.

\`npm run build\` writes the app to \`dist\`, and \`npm run typecheck\` checks the
types.

UniAria is available for keyboard, pointer and accessibility behavior.
Import only the hooks you use, such as \`useButton\` from \`@uniaria/react/button\`.
`;

/** The files of a project that runs an example, by path. */
export function getProjectFiles(
  code: string,
  config: string,
): Record<string, string> {
  return {
    'package.json': PACKAGE_JSON,
    'index.html': INDEX_HTML,
    'vite.config.ts': VITE_CONFIG,
    'tsconfig.json': TSCONFIG_JSON,
    'README.md': README_MD,
    'src/main.tsx': MAIN_TSX,
    'src/App.tsx': code,
    'src/config.ts': config,
    'src/icons.tsx': ICONS_CODE,
  };
}

export function downloadProject(
  code: string,
  config: string,
  slug: string,
): void {
  const dirName = `tasty-playground-${slug}`;

  const files = Object.fromEntries(
    Object.entries(getProjectFiles(code, config)).map(([path, text]) => [
      `${dirName}/${path}`,
      strToU8(text),
    ]),
  );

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
