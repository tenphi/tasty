'use client';

import { TastyRegistry } from '@tastyle/react/ssr/next';

// The browser gets the setup with the client components that use Tasty.
if (typeof window === 'undefined') require('./tasty-setup');

export function Registry({ children }) {
  return <TastyRegistry>{children}</TastyRegistry>;
}
