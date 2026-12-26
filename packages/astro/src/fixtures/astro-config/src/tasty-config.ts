import { configure } from '@tastyle/react';

// @ts-expect-error An app gets the types of CSS files from `astro/client`.
import './global.css';

configure({
  units: { step: '7px' },
  states: { '@open': '[data-from-config]' },
  recipes: { card: { padding: '3step' } },
});
