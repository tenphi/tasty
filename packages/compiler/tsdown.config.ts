import { definePackage } from '../../tsdown.shared.ts';

export default definePackage(
  import.meta.dirname,
  {
    'build-config': /[\\/]zero[\\/]config\.ts$/,
    'zero-engine': /[\\/]zero[\\/](?:css-writer|extractor)\.ts$/,
  },
  ['zero/next-css'],
);
