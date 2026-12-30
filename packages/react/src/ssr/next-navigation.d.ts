declare module 'next/navigation' {
  import type { Context, ReactNode } from 'react';

  export const ServerInsertedHTMLContext:
    Context<((callback: () => ReactNode) => void) | null> | undefined;

  export function useServerInsertedHTML(callback: () => ReactNode): void;
}
