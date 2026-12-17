import { createValidationConfig } from '@tenphi/cookbook/eslint-plugin';
import docs from './docs.config';

export default {
  ...createValidationConfig(docs.theme),
  setup: '@tenphi/cookbook/harness/dev.harnesspm/theme.mjs',
};
