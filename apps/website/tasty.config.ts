import { presets, tokens } from './app/design-system';
import { states } from './app/states';

export default {
  setup: './app/tasty-config.ts',
  tokens: Object.keys(tokens),
  states: Object.keys(states),
  presets: ['default', ...Object.keys(presets)],
};
