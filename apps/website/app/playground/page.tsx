'use client';

import dynamic from 'next/dynamic';
import { tasty } from '@tastyle/react';

const Loading = tasty({
  styles: {
    display: 'flex',
    placeItems: 'center',
    placeContent: 'center',
    height: '(100dvh - $header-height)',
    color: '#text',
    fill: '#surface',
    preset: 't2',
  },
});

const PlaygroundClient = dynamic(
  async () => {
    const [client, { upgradeHash }] = await Promise.all([
      import('./components/PlaygroundClient'),
      import('./lib/hash-state'),
    ]);

    await upgradeHash();
    return client;
  },
  {
    ssr: false,
    loading: () => <Loading data-playground>Loading playground…</Loading>,
  },
);

export default function PlaygroundPage() {
  return <PlaygroundClient />;
}
