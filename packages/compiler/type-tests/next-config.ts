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

// The wrappers would lose these: they add to an object.
const configs = {
  fn: (_phase: string) => nextConfig,
  asyncFn: async () => nextConfig,
  promise: Promise.resolve(nextConfig),
};
// @ts-expect-error A function
withTastyNext({ config: {} })(configs.fn);
// @ts-expect-error An async function
withTastyNext({ config: {} })(configs.asyncFn);
// @ts-expect-error A promise
withTastyNext({ config: {} })(configs.promise);
// @ts-expect-error An array
withTastyNext({ config: {} })([nextConfig]);
// @ts-expect-error A function
withTastyZero()(configs.fn);
// @ts-expect-error An async function
withTastyZero()(configs.asyncFn);
// @ts-expect-error A promise
withTastyZero()(configs.promise);
// @ts-expect-error An array
withTastyZero()([nextConfig]);
