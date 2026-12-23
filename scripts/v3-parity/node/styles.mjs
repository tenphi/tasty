/** Style objects to rules, and `tasty()` rendered on a server. */
import { createElement } from 'react';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { configurations, createPage } from '../scenarios.mjs';

export async function renderCorpus({ entries }, corpus, add) {
  const { computeStyles, configure, tasty } = await import(entries.react);
  const { renderStyles } = await import(entries.core);
  const { createServerStyleCollector, runWithCollector } = await import(
    entries.ssr
  );
  corpus.configure.forEach((config) => configure(config));

  const styleCollector = createServerStyleCollector();
  const markupCollector = createServerStyleCollector();

  for (const { name, selector, styles } of corpus.items) {
    await add('rules', name, () =>
      JSON.stringify([
        renderStyles(styles),
        renderStyles(styles, selector ?? '.t'),
      ]),
    );

    await add('inline CSS', name, () => {
      const { className, css } = computeStyles(styles, { ssrCollector: null });
      return `${className}\n${css}`;
    });

    await add('collected CSS', name, () => {
      const { className } = computeStyles(styles, {
        ssrCollector: styleCollector,
      });
      return `${className}\n${styleCollector.flushCSS()}`;
    });

    await add('markup', name, () => {
      const Base = tasty({ styles, elements: { Title: 'h2' } });
      const Extended = tasty(Base, { styles: { opacity: 1 } });
      const props = {
        mods: { hovered: true, size: 'large', off: false },
        tokens: { $width: '2x', '#accent': '#purple.5' },
        styles: { margin: '1x' },
      };
      const html = runWithCollector(markupCollector, () =>
        renderToStaticMarkup(
          createElement(
            'div',
            null,
            createElement(Base, props, createElement(Base.Title)),
            createElement(Extended),
          ),
        ),
      );
      return `${html}\n${markupCollector.flushCSS()}`;
    });
  }

  // The order and the deduplication of everything together.
  await add('collected CSS', corpus.name, () => styleCollector.getCSS());
  await add('markup', corpus.name, () => markupCollector.getCSS());
}

export async function renderScenarios({ entries }, add) {
  const tasty = await import(entries.react);
  const { createServerStyleCollector, runWithCollector } = await import(
    entries.ssr
  );

  for (const [name, createConfig] of Object.entries(configurations)) {
    const start = () => {
      tasty.resetConfig();
      tasty.configure(createConfig(tasty));
      return createElement(createPage(tasty));
    };

    await add('markup', `page, ${name}`, () => {
      const page = start();
      const collector = createServerStyleCollector();
      const html = runWithCollector(collector, () => renderToString(page));
      return [
        html,
        collector.getCSS(),
        JSON.stringify(collector.getArtifacts()),
        collector.getRenderedClassNames().join(' '),
      ].join('\n');
    });

    await add('markup', `page without a collector, ${name}`, () =>
      renderToString(start()),
    );
  }
}
