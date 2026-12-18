#!/usr/bin/env node
/**
 * Test packed runtime and declarations against older React versions, and the
 * `tasty` command the package links, also where React is not installed.
 * Build first.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const temp = mkdtempSync(join(tmpdir(), 'tasty-react-compat-'));
// Packing uses repository tooling; consumer checks may use an older Node binary.
const consumerNode = process.env.TASTY_REACT_COMPAT_NODE || process.execPath;

try {
  const tarball = join(temp, 'tasty.tgz');
  execFileSync('pnpm', ['pack', '--out', tarball], {
    cwd: root,
    stdio: 'pipe',
  });

  for (const [version, typesVersion] of [
    ['18.3.1', '18.3.0'],
    ['19.1.1', '19.0.0'],
  ]) {
    const cwd = join(temp, version);
    mkdirSync(cwd);
    writeFileSync(
      join(cwd, 'package.json'),
      JSON.stringify({ private: true, type: 'module' }),
    );
    copyFileSync(
      new URL('./react-compat/smoke.mjs', import.meta.url),
      join(cwd, 'smoke.mjs'),
    );
    copyFileSync(
      new URL('./react-compat/types.tsx', import.meta.url),
      join(cwd, 'types.tsx'),
    );
    execFileSync(
      'npm',
      [
        'install',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--package-lock=false',
        tarball,
        `react@${version}`,
        `react-dom@${version}`,
        `@types/react@${typesVersion}`,
        `@types/react-dom@${typesVersion}`,
        '@types/node@20.19.0',
        'typescript@5.4.5',
      ],
      { cwd, stdio: 'pipe', timeout: 120_000 },
    );

    // npm links the bin and makes it executable; run it as a shell would.
    console.log(`Running the packed tasty command with React ${version}`);
    const css = JSON.parse(
      execFileSync(
        join(cwd, 'node_modules/.bin/tasty'),
        ['styles', '{"padding":"2x"}', '--json'],
        { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
      ),
    ).css;
    if (!css.includes('padding: 16px')) {
      throw new Error(`tasty styles printed unexpected CSS:\n${css}`);
    }

    console.log(
      `Checking packed declarations with React types ${typesVersion}`,
    );
    execFileSync(
      consumerNode,
      [
        join(cwd, 'node_modules/typescript/bin/tsc'),
        '--noEmit',
        '--strict',
        // Validate consumer expressions. Generated declaration internals have
        // existing errors on main, independently of this dependency upgrade.
        '--skipLibCheck',
        '--target',
        'ES2022',
        '--module',
        'ESNext',
        '--moduleResolution',
        'Bundler',
        '--jsx',
        'react-jsx',
        'types.tsx',
      ],
      { cwd, stdio: 'inherit' },
    );

    for (const mode of ['development', 'production']) {
      console.log(`Testing packed Tasty with React ${version} (${mode})`);
      execFileSync(consumerNode, ['smoke.mjs'], {
        cwd,
        stdio: 'inherit',
        env: {
          ...process.env,
          NODE_ENV: mode,
          EXPECTED_REACT_VERSION: version,
        },
      });
    }
  }

  checkWithoutReact(tarball);
} finally {
  rmSync(temp, { recursive: true, force: true });
}

/**
 * A project that builds its CSS with `@tenphi/tasty/zero` needs no React, and
 * the commands must run there too. A setup that imports the React API instead
 * of `@tenphi/tasty/core` must say so, and exit with 2, which config-sync
 * keeps for "cannot compare" (1 is drift).
 */
function checkWithoutReact(tarball) {
  const cwd = join(temp, 'no-react');
  mkdirSync(cwd);
  writeFileSync(
    join(cwd, 'package.json'),
    JSON.stringify({ private: true, type: 'module' }),
  );
  execFileSync(
    'npm',
    [
      'install',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--package-lock=false',
      tarball,
    ],
    { cwd, stdio: 'pipe', timeout: 120_000 },
  );
  const setup = (from) =>
    `import { configure } from '${from}';\nconfigure({ tokens: { '#brand': '#f00' } });\n`;
  writeFileSync(join(cwd, 'core-setup.mjs'), setup('@tenphi/tasty/core'));
  writeFileSync(join(cwd, 'react-setup.mjs'), setup('@tenphi/tasty'));
  // Hides registerHooks(), so the command takes the register() path that
  // Node 20.6 to 22.14 have.
  writeFileSync(
    join(cwd, 'no-register-hooks.mjs'),
    "import m, { syncBuiltinESMExports } from 'node:module';\ndelete m.registerHooks;\nsyncBuiltinESMExports();\n",
  );

  const bin = join(cwd, 'node_modules/@tenphi/tasty/bin/tasty.mjs');
  const tasty = (args, nodeArgs = []) => {
    const result = spawnSync(consumerNode, [...nodeArgs, bin, ...args], {
      cwd,
      encoding: 'utf8',
    });
    return { ...result, output: `${result.stdout}${result.stderr}` };
  };
  const expect = (args, status, pattern, nodeArgs) => {
    const result = tasty(args, nodeArgs);
    if (result.status !== status || !pattern.test(result.output)) {
      throw new Error(
        `Without React, tasty ${args.join(' ')} exited with ${result.status}, not ${status}, or did not print ${pattern}:\n${result.output}`,
      );
    }
  };

  console.log('Running the packed tasty command without React');
  if (existsSync(join(cwd, 'node_modules/react'))) {
    throw new Error('npm installed react, so this checks nothing');
  }
  // No setup: Tasty's built-ins.
  expect(['config'], 0, /Built-in tokens: #clear/);
  expect(['styles', '{"padding":"1x"}'], 0, /padding: 8px/);
  expect(['config-sync'], 2, /No tasty\.config/);
  for (const nodeArgs of [[], ['--import', './no-register-hooks.mjs']]) {
    expect(
      ['styles', '{"fill":"#brand"}', '--setup', './core-setup.mjs'],
      0,
      /background-color: var\(--brand-color\)/,
      nodeArgs,
    );
  }
  writeFileSync(
    join(cwd, 'tasty.config.json'),
    JSON.stringify({ tokens: ['#brand'] }),
  );
  expect(['config-sync', '--setup', './core-setup.mjs'], 0, /In sync/);
  // A setup that needs the missing peer.
  for (const command of ['config', 'styles', 'config-sync']) {
    const args =
      command === 'styles' ? [command, '{"padding":"1x"}'] : [command];
    expect(
      [...args, '--setup', './react-setup.mjs'],
      2,
      /whose components need react.*@tenphi\/tasty\/core/,
    );
  }
}
