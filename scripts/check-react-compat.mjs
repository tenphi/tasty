#!/usr/bin/env node
/**
 * Test packed runtime and declarations against the oldest and the newest React
 * that Tasty supports, and the `tastyle` command, also where React is not
 * installed. Build first.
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
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { agentExamples, markdownExamples } from './agent-examples.mjs';
import { packPackages } from './pack-packages.mjs';

const temp = mkdtempSync(join(tmpdir(), 'tasty-react-compat-'));
// Packing uses repository tooling; consumer checks may use an older Node binary.
const consumerNode = process.env.TASTY_REACT_COMPAT_NODE || process.execPath;

try {
  const tarballs = Object.values(packPackages(temp));

  for (const [version, typesVersion] of [
    ['19.0.0', '19.0.0'],
    [installedVersion('react'), installedVersion('@types/react')],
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
        ...tarballs,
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
    console.log(`Running the packed tastyle command with React ${version}`);
    const css = JSON.parse(
      execFileSync(
        join(cwd, 'node_modules/.bin/tastyle'),
        ['styles', '{"padding":"2x"}', '--json'],
        { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] },
      ),
    ).css;
    if (!css.includes('padding: 16px')) {
      throw new Error(`tastyle styles printed unexpected CSS:\n${css}`);
    }

    // Compile the actual guides against this consumer's declarations. The two
    // alternatives in states.md use optional libraries outside this matrix.
    const pkg = join(cwd, 'node_modules/tastyle');
    const guideFiles = [];
    function addGuide(file, source) {
      if (!source) throw new Error(`Missing guide example for ${file}`);
      writeFileSync(join(cwd, file), source);
      guideFiles.push(file);
    }

    for (const page of [
      'override',
      'logic',
      'values',
      'text',
      'parts',
      'props',
      'tokens',
      'responsive',
      'enhance',
      'motion',
      'keyframes',
      'globals',
      'roots',
      'csp',
      'types',
      'plugin',
      'debug',
      'runtime',
    ]) {
      const blocks = agentExamples(pkg, `${page}.md`, ['ts', 'tsx']);
      addGuide(`guide-${page}.tsx`, blocks.join('\n'));
    }
    const [flavors, buttons] = markdownExamples(join(pkg, 'README.md'), [
      'tsx',
    ]);
    addGuide('guide-readme.tsx', `${flavors}\n<>${buttons}</>`);
    const [setup, receipt] = agentExamples(pkg, 'setup.md');
    addGuide('tasty-setup.mts', setup);
    addGuide('Receipt.tsx', receipt);
    const [server, client] = agentExamples(pkg, 'server.md');
    addGuide('server.tsx', server);
    addGuide('client.tsx', client);
    addGuide('system.ts', agentExamples(pkg, 'system.md')[0]);
    addGuide('build-css.mts', agentExamples(pkg, 'node.md')[0]);

    console.log(
      `Checking packed declarations with React types ${typesVersion}`,
    );
    execFileSync(
      consumerNode,
      [
        join(cwd, 'node_modules/typescript/bin/tsc'),
        '--noEmit',
        '--strict',
        '--target',
        'ES2022',
        '--module',
        'ESNext',
        '--moduleResolution',
        'Bundler',
        '--jsx',
        'react-jsx',
        'types.tsx',
        ...guideFiles,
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

  checkWithoutReact(tarballs);
} finally {
  rmSync(temp, { recursive: true, force: true });
}

/** The version that this repository develops with. */
function installedVersion(name) {
  return createRequire(import.meta.url)(`${name}/package.json`).version;
}

/**
 * A project that builds its CSS with `@tastyle/compiler/zero` needs no React,
 * and the commands must run there too. A setup that imports `@tastyle/react`
 * instead of `@tastyle/core` must say so, and exit with 2, which config-sync
 * keeps for "cannot compare" (1 is drift).
 */
function checkWithoutReact(tarballs) {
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
      // npm would install React, the peer of `@tastyle/react`.
      '--legacy-peer-deps',
      ...tarballs,
    ],
    { cwd, stdio: 'pipe', timeout: 120_000 },
  );
  const setup = (from) =>
    `import { configure } from '${from}';\nconfigure({ tokens: { '#brand': '#f00' } });\n`;
  writeFileSync(join(cwd, 'core-setup.mjs'), setup('@tastyle/core'));
  writeFileSync(join(cwd, 'react-setup.mjs'), setup('@tastyle/react'));
  // Hides registerHooks(), so the command takes the register() path that
  // Node 22 before 22.15 has.
  writeFileSync(
    join(cwd, 'no-register-hooks.mjs'),
    "import m, { syncBuiltinESMExports } from 'node:module';\ndelete m.registerHooks;\nsyncBuiltinESMExports();\n",
  );

  const bin = join(cwd, 'node_modules/tastyle/bin/tasty.mjs');
  const tastyle = (args, nodeArgs = []) => {
    const result = spawnSync(consumerNode, [...nodeArgs, bin, ...args], {
      cwd,
      encoding: 'utf8',
    });
    return { ...result, output: `${result.stdout}${result.stderr}` };
  };
  const expect = (args, status, pattern, nodeArgs) => {
    const result = tastyle(args, nodeArgs);
    if (result.status !== status || !pattern.test(result.output)) {
      throw new Error(
        `Without React, tastyle ${args.join(' ')} exited with ${result.status}, not ${status}, or did not print ${pattern}:\n${result.output}`,
      );
    }
  };

  console.log('Running the packed tastyle command without React');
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
      /whose components need react.*@tastyle\/core/,
    );
  }
}
