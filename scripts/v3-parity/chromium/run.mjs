/** The Chromium half: what the runtime writes, and what the browser keeps. */
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { createChangesPlugin } from '../apply-changes.mjs';
import { renameStateKeys, splitCorpus } from '../corpus.mjs';
import { runInParallel } from '../run-in-parallel.mjs';
import { configurations } from '../scenarios.mjs';

const PART_SIZE = 700;
const FOLDER = fileURLToPath(new URL('./', import.meta.url));

async function bundle(side) {
  const { react, hydration } = side.entries;
  const { outputFiles } = await build({
    stdin: {
      contents: `
        import * as tasty from ${JSON.stringify(fileURLToPath(react))};
        import { hydrateTastyClasses } from ${JSON.stringify(fileURLToPath(hydration))};
        import { start } from './page.mjs';
        window.parity = start({ tasty, hydrateTastyClasses });
      `,
      resolveDir: FOLDER,
    },
    bundle: true,
    write: false,
    // The root tsconfig maps the package names to their source.
    tsconfigRaw: {},
    define: { 'process.env.NODE_ENV': '"development"' },
    plugins: [createChangesPlugin(side)],
  });
  return outputFiles[0].text;
}

/**
 * Calls a function of `page.mjs` in a page of its own: the runtime keeps its
 * state on `window`.
 *
 * Fails when the page has an error that nothing caught. React then removes the
 * whole tree, and two empty trees would look equal.
 */
async function callInPage(browser, side, script, name, args) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error));

  // Tasty reads `localStorage`, which a blank page does not have. This key
  // turns its warnings on.
  await page.route('**/*', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  );
  await page.addInitScript(() => localStorage.setItem('TASTY_DEBUG', 'true'));
  await page.goto('http://parity.localhost/');
  await page.addScriptTag({ content: script });

  let result;
  try {
    result = await page.evaluate(
      ([name, args]) => window.parity[name](...args),
      [name, renameStateKeys(args, side.stateKeys)],
    );
  } catch (error) {
    // After the others: a bundle that fails to load is the reason for this one.
    errors.push(error);
  }
  await page.close();

  if (errors.length > 0) {
    const [cause] = errors;
    throw new Error(`${side.name}: ${cause.message}`, { cause });
  }
  return result;
}

export async function runChromium(sides, corpora, report) {
  const [bundles, browser] = await Promise.all([
    Promise.all(sides.map(bundle)),
    chromium.launch(),
  ]);

  /**
   * Calls a function of `page.mjs` on both sides, and compares the texts it
   * returns. Resolves with the classes on the first page.
   */
  async function compare(name, ...args) {
    const results = await Promise.all(
      sides.map((side, index) =>
        callInPage(browser, side, bundles[index], name, args),
      ),
    );
    report.compare(...results.map(({ texts }) => texts));
    return results[0].classes;
  }

  const jobs = [
    ...corpora
      .flatMap((corpus) => splitCorpus(corpus, PART_SIZE))
      .map((corpus) => async () => {
        const classes = await compare('renderCorpus', corpus, 'rules');
        await compare('renderCorpus', corpus, 'hydrated', classes);
        await compare('renderCorpus', corpus, 'text');
      }),
    ...Object.keys(configurations).map(
      (name) => () => compare('renderScenario', name),
    ),
  ];

  try {
    // A job has two pages open, one for each side.
    await runInParallel(jobs, availableParallelism() / 2, (job) => job());
  } finally {
    await browser.close();
  }
}
