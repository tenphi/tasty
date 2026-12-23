// Start the visualizer. Each bar starts partway through the same beat.
// Change $beat to 2s or enable reduced motion in your system settings.
import { useState } from 'react';
import { tasty } from '@tenphi/tasty';
import { useToggleButton } from '@uniaria/react/toggle-button';

const Bar = tasty({
  styles: {
    '@keyframes': {
      bounce: {
        '0%, 100%': { transform: 'scaleY(0.25)' },
        '40%': { transform: 'scaleY(1)' },
      },
    },
    $beat: '0.8s',
    $delay: '0ms',
    $level: '50%',
    animation: {
      '': 'none',
      '@parent(playing) & !@reduce-motion':
        'bounce $beat ease-in-out $delay infinite',
    },
    transformOrigin: 'bottom',
    height: '$level',
    radius: 'round',
    fill: {
      '': '#accent-text.35',
      '@parent(playing)': '#accent-surface',
      '@parent(playing) & :nth-child(3n)': '#danger-accent-surface',
    },
  },
});

const Deck = tasty({
  styles: {
    recipe: 'stage panel',
    Title: { preset: 'label' },
    Meters: {
      display: 'grid',
      gridColumns: 'repeat(12, 1fr)',
      alignItems: 'end',
      height: '16x',
      gap: '0.5x',
    },
  },
  elements: { Title: 'span', Meters: 'div' },
});
const Play = tasty({ as: 'button', styles: { recipe: 'action' } });

export function App() {
  const [playing, setPlaying] = useState(false);
  const { parts } = useToggleButton({
    isSelected: playing,
    onSelectedChange: setPlaying,
  });
  return (
    <Deck mods={{ playing }}>
      <Deck.Title>Silent disco / {playing ? 'On air' : 'Paused'}</Deck.Title>
      <Deck.Meters aria-hidden>
        {[40, 65, 75, 58, 90, 100, 65, 35, 85, 72, 48, 30].map((level, i) => (
          <Bar
            key={i}
            tokens={{ $delay: `${i * -120}ms`, $level: `${level}%` }}
          />
        ))}
      </Deck.Meters>
      <Play {...parts.root}>Play visualizer</Play>
    </Deck>
  );
}
