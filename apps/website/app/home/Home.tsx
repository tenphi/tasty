'use client';

import { useState, type ReactNode } from 'react';
import { tasty } from '@tenphi/tasty';
import type { Accent } from './Brief';
import StateExample from './StateExample';
import { Header, Footer } from './Navigation';
import Hero from './Hero';

const Page = tasty({
  styles: {
    '#border': '#field-border',
    '#paint': {
      '': '#blue',
      'accent=mint': '#mint',
      'accent=plum': '#plum',
      'accent=pink': '#pink',
    },
    colorScheme: { '': 'light', '@dark': 'dark' },
    color: '#ink',
    fill: '#paper',
    preset: 'home-body',
  },
});

export default function Home({ children }: { children: ReactNode }) {
  const [accent, setAccent] = useState<Accent>('blue');

  return (
    <Page mods={{ accent }}>
      <Header />
      <main>
        <Hero />
        <StateExample accent={accent} onAccent={setAccent} />
        {children}
      </main>
      <Footer />
    </Page>
  );
}
