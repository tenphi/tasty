// Not from 'next', which declares the types of CSS files for all other files.
import type { NextConfig } from 'next/dist/server/config-shared';

import { withTastyNext } from '../src/ssr/next-config';
import { withTastyZero } from '../src/zero/next';

// The wrappers are typed without Next.js, so check them against its own types.
const nextConfig: NextConfig = { reactStrictMode: true };

export const next: NextConfig = withTastyNext({ config: {} })(nextConfig);
export const zero: NextConfig = withTastyZero()(nextConfig);
export const both: NextConfig = withTastyZero()(
  withTastyNext({ config: {} })(nextConfig),
);

export const inline: NextConfig = withTastyNext({ config: {} })({
  output: 'export',
  headers: async () => [{ source: '/', headers: [{ key: 'a', value: 'b' }] }],
});

export const empty: NextConfig = withTastyZero()();
