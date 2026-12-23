'use client';

import './tasty-setup';
import { TastyRegistry } from '@tastyle/react/ssr/next';

export function Registry({ children }) {
  return <TastyRegistry>{children}</TastyRegistry>;
}
