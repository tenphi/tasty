/**
 * `tasty()` as a Server Component: what the server sends to the browser. Runs
 * under the `react-server` condition and in production, because React adds
 * timings to the output in development.
 */
import { createElement } from 'react';
import { renderToReadableStream } from 'react-server-dom-webpack/server.node';
import { configurations, createPage } from '../scenarios.mjs';

function renderRequest(element) {
  const stream = renderToReadableStream(element, null, {
    // The digest is the only part of an error that production sends.
    onError: (error) => `THROWS ${error.message}`,
  });
  return new Response(stream).text();
}

export async function renderCorpus({ entries }, corpus, add) {
  const { configure, tasty } = await import(entries.react);
  corpus.configure.forEach((config) => configure(config));

  const elements = [];
  for (const { name, styles } of corpus.items) {
    await add('Server Components', name, () => {
      const element = createElement(tasty({ styles }), {
        key: elements.length,
      });
      elements.push(element);
      return renderRequest(element);
    });
  }

  // One request writes each style once.
  await add('Server Components', corpus.name, () =>
    renderRequest(createElement('main', null, elements)),
  );
}

export async function renderScenarios({ entries }, add) {
  const tasty = await import(entries.react);

  for (const [name, createConfig] of Object.entries(configurations)) {
    await add('Server Components', `page, ${name}`, () => {
      tasty.resetConfig();
      tasty.configure(createConfig(tasty));
      return renderRequest(createElement(createPage(tasty)));
    });
  }
}
