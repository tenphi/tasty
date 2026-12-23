// Collect five stamps. Hold the button down to see pressed win.
// Move hovered below pressed. Which fill wins now?
import { useState } from 'react';
import { tasty } from '@tenphi/tasty';
import { useButton } from '@uniaria/react/button';

const Button = tasty({
  as: 'button',
  styles: {
    preset: 'control',
    fill: {
      '': '#accent-text.08',
      hovered: '#accent-text.15',
      pressed: '#accent-text.24',
      reward: '#danger-accent-text.14',
    },
    color: { '': '#accent-text', reward: '#danger-accent-text' },
    '$border-width': '2px',
    border: '#current',
    radius: '1.5r',
    padding: '1.5x',
    cursor: 'pointer',
    outline: { '': 'none', 'focus-visible': '1ow #text / 0.375x' },
    transform: { '': 'none', pressed: 'translateY(0.25x)' },
    transition: 'theme, transform',
  },
});

const Card = tasty({
  styles: {
    recipe: 'stage panel',
    Label: { preset: 'label', color: '#text-soft' },
    Title: { preset: 'display' },
    Strip: {
      display: 'grid',
      gridColumns: 'repeat(5, 1fr)',
      gap: '1x',
      margin: '1x 0',
    },
  },
  elements: { Label: 'span', Title: 'strong', Strip: 'div' },
});

const Stamp = tasty({
  styles: {
    aspectRatio: '1',
    display: 'grid',
    placeItems: 'center',
    radius: 'round',
    preset: 'title',
    border: { '': 'dashed #text-soft', stamped: 'none' },
    fill: {
      '': '#clear',
      stamped: '#accent-surface',
      'stamped & :last-child': '#danger-accent-surface',
    },
    color: '#accent-surface-text',
    transform: { '': 'rotate(-12deg)', ':nth-child(even)': 'rotate(12deg)' },
  },
});

export function App() {
  const [count, setCount] = useState(2);
  const reward = count === 5;
  const { parts } = useButton({
    onPress: () => setCount(reward ? 0 : count + 1),
  });

  return (
    <Card>
      <Card.Label>Stamp club / Scoop shop</Card.Label>
      <Card.Title aria-live="polite">
        {reward ? 'Free scoop!' : `${5 - count} to go.`}
      </Card.Title>
      <Card.Strip aria-hidden>
        {[1, 2, 3, 4, 5].map((n) => (
          <Stamp key={n} mods={{ stamped: n <= count }}>
            {n <= count && '✱'}
          </Stamp>
        ))}
      </Card.Strip>
      <Button {...parts.root} mods={{ reward }}>
        {reward ? 'Claim your scoop' : 'Add a stamp'}
      </Button>
    </Card>
  );
}
