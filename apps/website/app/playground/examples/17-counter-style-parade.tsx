// Switch from numbers to moon phases. See @counter-style under CSS → Utility.
// Replace the four symbols, then reload the preview to count your own way.
import { useState } from 'react';
import { tasty } from '@tastyle/react';
import { useToggleButton } from '@uniaria/react/toggle-button';

const Log = tasty({
  as: 'ol',
  styles: {
    '@counter-style': {
      lunar: {
        system: 'cyclic',
        symbols: '"●" "◐" "○" "◑"',
        suffix: '"  "',
      },
    },
    listStyleType: { _: 'decimal', phases: 'lunar' },
    margin: 0,
    padding: '4x left',
    color: '#accent-text',
    preset: 't1m',
    Entry: { padding: '1x 0', border: '#border bottom' },
    Day: { color: '#text', preset: 't2m' },
  },
  elements: { Entry: 'li', Day: 'span' },
});

const Station = tasty({
  styles: { recipe: 'stage panel', Title: { preset: 'title' } },
  elements: { Title: 'strong' },
});
const Phases = tasty({ as: 'button', styles: { recipe: 'action' } });

export function App() {
  const [phases, setPhases] = useState(true);
  const { parts } = useToggleButton({
    isSelected: phases,
    onSelectedChange: setPhases,
  });
  return (
    <Station>
      <Station.Title>One lunar month</Station.Title>
      <Log mods={{ phases }}>
        {['New moon', 'First quarter', 'Full moon', 'Last quarter'].map(
          (phase) => (
            <Log.Entry key={phase}>
              <Log.Day>{phase}</Log.Day>
            </Log.Entry>
          ),
        )}
      </Log>
      <Phases {...parts.root}>Moon symbols</Phases>
    </Station>
  );
}
