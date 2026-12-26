import { configure } from '@tastyle/react';

configure({
  units: { step: '7px' },
  states: { '@open': '[data-from-config]' },
  recipes: { card: { padding: '3step' } },
});
