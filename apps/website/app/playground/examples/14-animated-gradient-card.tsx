// Turn on the lights. Find the inferred @property under CSS → Utility.
// Change the final angle to 180deg and watch where the loop restarts.
import { useState } from 'react';
import { tasty } from '@tenphi/tasty';
import { useToggleButton } from '@uniaria/react/toggle-button';

const Sky = tasty({
  styles: {
    $angle: '0deg',
    '@keyframes': {
      orbit: { '0%': { $angle: '0deg' }, '100%': { $angle: '360deg' } },
    },
    animation: {
      '': 'none',
      'lit & !@reduce-motion': 'orbit 6s linear infinite',
    },
    image: {
      '': 'linear-gradient(135deg, #accent-surface, #info-accent-surface)',
      lit: 'conic-gradient(from $angle at 65% 70%, #accent-surface, #success-accent-surface, #info-accent-surface, #danger-accent-surface, #accent-surface)',
    },
    display: 'grid',
    alignContent: 'end',
    height: '29x',
    padding: '3x',
    radius: '2.5r',
    color: '#accent-surface-text',
    Title: { preset: 'display' },
    Place: { preset: 'label' },
  },
  elements: { Title: 'strong', Place: 'span' },
});

const Stage = tasty({ styles: { recipe: 'stage' } });
const Toggle = tasty({ as: 'button', styles: { recipe: 'action' } });

export function App() {
  const [lit, setLit] = useState(false);
  const { parts } = useToggleButton({
    isSelected: lit,
    onSelectedChange: setLit,
  });
  return (
    <Stage>
      <Sky mods={{ lit }}>
        <Sky.Place>69° N / 18° E</Sky.Place>
        <Sky.Title>Tromsø</Sky.Title>
      </Sky>
      <Toggle {...parts.root}>Northern lights</Toggle>
    </Stage>
  );
}
