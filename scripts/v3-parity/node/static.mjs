/** `tastyStatic()` compiled by the Babel plugin, in both output modes. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { transformSync } from '@babel/core';
import { splitCorpus, toSource } from '../corpus.mjs';
import { createStaticModules, staticConfig } from '../scenarios.mjs';

const MODES = ['file', 'inject'];

/** Items in one module: one by one takes four times as long. */
const MODULE_SIZE = 50;

/** Calls `run` with a compiler for one output mode and its CSS file. */
async function withCompiler({ entries }, options, run) {
  const { default: plugin } = await import(entries.babelPlugin);
  const folder = mkdtempSync(join(tmpdir(), 'tasty-v3-parity-'));
  const output = join(folder, 'styles.css');
  const babelOptions = {
    babelrc: false,
    configFile: false,
    plugins: [[plugin, { ...options, output }]],
  };

  function compile(file, code) {
    const filename = join(folder, file);
    // On disk too: the plugin reads the file that a base is imported from.
    writeFileSync(filename, code);
    try {
      return transformSync(code, { ...babelOptions, filename }).code;
    } catch (error) {
      error.message = error.message.replaceAll(folder, '<folder>');
      throw error;
    }
  }

  try {
    await run(compile, () => readFileSync(output, 'utf8'));
  } finally {
    rmSync(folder, { recursive: true });
  }
}

/**
 * Compiles the items as one module, and cuts the code after each item. The
 * first text also has the imports.
 */
function compileItems(compile, staticImport, items) {
  const code = items.map(
    ({ styles }, index) =>
      `export const item${index} = tastyStatic(${toSource(styles)});`,
  );
  return compile(
    'module.js',
    [`import { tastyStatic } from '${staticImport}';`, ...code].join('\n'),
  ).split(/^(?=export const item[1-9])/m);
}

export async function renderCorpus(side, corpus, add) {
  // `batchInjection` is a runtime option.
  const { batchInjection: _, ...config } = Object.assign(
    {},
    ...corpus.configure,
  );

  for (const mode of MODES) {
    const output = `tastyStatic, ${mode} mode`;

    await withCompiler(side, { mode, config }, async (compile, readCSS) => {
      const compileAll = (items) =>
        compileItems(compile, side.staticImport, items);

      for (const { items } of splitCorpus(corpus, MODULE_SIZE)) {
        let texts = [];
        try {
          texts = compileAll(items);
        } catch {
          // One of them throws: each gets a module of its own below.
        }

        for (const [index, item] of items.entries()) {
          await add(
            output,
            item.name,
            () => texts[index] ?? compileAll([item])[0],
          );
        }
      }
      if (mode === 'file') await add(output, `${corpus.name}, CSS`, readCSS);
    });
  }
}

export async function renderScenarios(side, add) {
  const modules = Object.entries(createStaticModules(side.staticImport));

  for (const mode of MODES) {
    for (const devMode of [false, true]) {
      const output = `tastyStatic, ${mode} mode`;
      const options = { mode, config: { ...staticConfig, devMode } };
      const suffix = devMode ? ', devMode' : '';

      await withCompiler(side, options, async (compile, readCSS) => {
        for (const [file, code] of modules) {
          await add(output, file + suffix, () => compile(file, code));
        }
        if (mode === 'file') await add(output, `CSS${suffix}`, readCSS);
      });
    }
  }
}
