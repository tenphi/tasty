/**
 * Runs in the page. The bundle hands over the modules of one side, and
 * `run.mjs` calls the functions this file puts on `window`.
 */
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { configurations, createPage } from '../scenarios.mjs';

export function start({ tasty, hydrateTastyClasses }) {
  const texts = [];
  const warnings = new Set();

  console.warn = console.error = (...args) => warnings.add(args.join(' '));

  function add(output, item, render) {
    let text;
    try {
      text = render();
    } catch (error) {
      text = `THROWS ${error.message}`;
    }
    texts.push({ output, item, text });
  }

  function finish(item) {
    add('Chromium, warnings', item, () => [...warnings].join('\n'));
    return { texts, classes: readClasses() };
  }

  /** Each item in a shadow root of its own. */
  function renderAlone(output, items) {
    for (const { name, styles } of items) {
      add(output, name, () => {
        const host = document.body.appendChild(document.createElement('div'));
        const root = host.attachShadow({ mode: 'open' });
        const { className } = tasty.computeStyles(styles, { root });
        const css = readCSS(root);
        host.remove();
        return `${className}\n${css}`;
      });
    }
    // `@property` and `@font-face` of all of them.
    add(output, 'document', () => readCSS(document));
  }

  /** All items in one React tree, before and after an update. */
  function renderTogether(output, { name, items }) {
    const components = items.map(({ styles }) =>
      tasty.tasty({ styles, elements: { Title: 'h2' } }),
    );

    function App({ updated }) {
      return components.map((Component, index) =>
        createElement(
          Component,
          {
            key: index,
            mods: { hovered: updated, size: updated ? 'large' : 'small' },
            tokens: { $width: updated ? '1x' : '0x' },
            // Every third component also gets styles of its own.
            styles:
              index % 3 === 0 ? { margin: updated ? '1x' : '0x' } : undefined,
          },
          createElement(Component.Title),
        ),
      );
    }

    const { container, render } = createApp();
    for (const updated of [false, true]) {
      const step = updated ? 'updated' : 'mounted';
      render(createElement(App, { updated }));
      add(output, `${name}, ${step}, HTML`, () => container.innerHTML);
      add(output, `${name}, ${step}, CSS`, () => readCSS(document));
    }
  }

  return {
    /**
     * `mode` is `rules` (`insertRule()`), `text` (`<style>` content) or
     * `hydrated` (the classes in `serverClasses` are on the page already).
     */
    renderCorpus(corpus, mode, serverClasses) {
      corpus.configure.forEach((config) => tasty.configure(config));

      if (mode === 'text') {
        tasty.configure({ forceTextInjection: true });
        renderAlone('Chromium, CSS text', corpus.items);
      } else if (mode === 'hydrated') {
        hydrateTastyClasses(serverClasses);
        renderTogether('Chromium, hydrated', corpus);
      } else {
        renderAlone('Chromium, CSS rules', corpus.items);
        renderTogether('Chromium, tasty()', corpus);
      }

      return finish(`${mode}, ${corpus.name}`);
    },

    /** Mounts the scenario page, updates it, and removes it again. */
    renderScenario(name) {
      tasty.configure(configurations[name](tasty));

      const Page = createPage(tasty);
      const { container, render } = createApp();
      const read = () => `${container.innerHTML}\n${readCSS(document)}`;

      for (const updated of [false, true]) {
        const page = createElement(Page, { updated });
        // The provider does nothing unless the configuration turns batching on.
        render(createElement(tasty.TastyBatchProvider, null, page));
        const step = updated ? 'updated' : 'mounted';
        add('Chromium, page', `${name}, ${step}`, read);
      }

      render(null);
      tasty.gc({ force: true });
      add('Chromium, page', `${name}, removed`, read);

      return finish(`page, ${name}`);
    },
  };
}

function createApp() {
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  return {
    container,
    render: (element) => flushSync(() => root.render(element)),
  };
}

function readClasses() {
  const elements = [...document.querySelectorAll('[class]')];
  return [...new Set(elements.flatMap((element) => [...element.classList]))];
}

/** What Tasty wrote, and what the browser made of it. */
function readCSS(root) {
  const written = [...root.querySelectorAll('style')].map(
    (style) => style.textContent,
  );
  const parsed = [...root.styleSheets, ...root.adoptedStyleSheets].flatMap(
    (sheet) => [...sheet.cssRules].map((rule) => rule.cssText),
  );
  return [...written, ...parsed].join('\n');
}
