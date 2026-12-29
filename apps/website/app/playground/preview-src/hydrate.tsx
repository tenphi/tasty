/**
 * Browser hydration entry for the prebuilt playground preview.
 *
 * Bundled by esbuild (platform=browser, format=esm) and loaded via
 * <script type="module" src="/playground/preview/hydrate.js"> inside each
 * prebuilt <slug>.html. Runs in the iframe's own JS realm, so
 * default-config.ts calls `configure()` fresh with the playground tokens —
 * fully isolated from the host site's Tasty config.
 */
import { createElement } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { hydrateTastyClasses } from '@tastyle/react/ssr/client';

import '../examples/default-config';
import { exampleModules } from './example-map';

declare global {
  interface Window {
    __PLAYGROUND_SLUG__?: string;
  }
}

function applyRootAttr(name: string, value: string | null) {
  if (value) {
    document.documentElement.setAttribute('data-' + name, value);
  } else {
    document.documentElement.removeAttribute('data-' + name);
  }
}

window.addEventListener('message', (event) => {
  if (event.data?.type === 'tasty-playground-root-states') {
    applyRootAttr('schema', event.data.schema ?? null);
    applyRootAttr('contrast', event.data.contrast ?? null);
  }
});
window.parent.postMessage(
  { type: 'tasty-playground-request-root-states' },
  '*',
);

// The prebuilt HTML has the CSS, and its class names in window.__TASTY__. Read
// them before the first render, so Tasty doesn't inject their styles again.
hydrateTastyClasses();

const slug = window.__PLAYGROUND_SLUG__ ?? '';
const App = exampleModules[slug]?.App;
const rootEl = document.getElementById('app');
if (App && rootEl) {
  hydrateRoot(rootEl, createElement(App));
}

// State maps and at-rules are already in the prebuilt CSS. Interactions
// change the rendered HTML (including UniAria states and token values).
if (rootEl) {
  let timer: ReturnType<typeof setTimeout>;
  const sendUpdate = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      window.parent.postMessage(
        { type: 'tasty-playground-update', slug, html: rootEl.innerHTML },
        '*',
      );
    }, 150);
  };

  new MutationObserver(sendUpdate).observe(rootEl, {
    childList: true,
    subtree: true,
    attributes: true,
    characterData: true,
  });
  sendUpdate();
}
