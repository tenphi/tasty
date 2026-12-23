// Pick a locker. Each tile reads the result from its parent.
// Remove !prize from the opacity rule. What happens to the star?
import { useState } from 'react';
import { tasty } from '@tenphi/tasty';
import { useButton } from '@uniaria/react/button';

const Locker = tasty({
  as: 'button',
  styles: {
    recipe: 'action',
    aspectRatio: '1',
    padding: 0,
    preset: 'title',
    opacity: { '': 1, '@parent(solved) & !prize': 0.45 },
    fill: {
      '': '#accent-text.08',
      hovered: '#accent-text.15',
      tried: '#text.08',
      '@parent(solved) & prize': '#success-accent-surface',
    },
    color: {
      '': '#accent-text',
      '@parent(solved) & prize': '#accent-surface-text',
    },
    transform: { '': 'none', '@parent(solved) & prize': 'rotate(-8deg)' },
  },
});

const Game = tasty({
  styles: {
    recipe: 'stage',
    width: 'max 36x',
    Title: { preset: 'title', textAlign: 'center' },
    Grid: { display: 'grid', gridColumns: 'repeat(3, 1fr)', gap: '1x' },
  },
  elements: { Title: 'strong', Grid: 'div' },
});

function Door({
  number,
  prize,
  tried,
  open,
}: {
  number: number;
  prize: boolean;
  tried: boolean;
  open: () => void;
}) {
  const { parts } = useButton({ onPress: open });
  return (
    <Locker
      {...parts.root}
      mods={{ prize, tried }}
      aria-label={`Locker ${number}${tried ? (prize ? ', star' : ', empty') : ''}`}
    >
      {tried ? (prize ? '★' : '–') : number}
    </Locker>
  );
}

export function App() {
  const [star, setStar] = useState(4);
  const [tried, setTried] = useState<number[]>([]);
  const solved = tried.includes(star);
  function open(n: number) {
    if (solved) {
      setStar(1 + ((star + n + tried.length) % 6));
      setTried([]);
    } else if (!tried.includes(n)) setTried([...tried, n]);
  }

  return (
    <Game mods={{ solved }}>
      <Game.Title aria-live="polite">
        {solved ? 'Found it! Tap to reset.' : 'Find the star.'}
      </Game.Title>
      <Game.Grid>
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <Door
            key={n}
            number={n}
            prize={star === n}
            tried={tried.includes(n)}
            open={() => open(n)}
          />
        ))}
      </Game.Grid>
    </Game>
  );
}
