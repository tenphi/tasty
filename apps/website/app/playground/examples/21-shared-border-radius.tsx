// Round the outside of this segmented control with the slider.
// Try "inherit" on every key. Which corners should stay square?
import { useState } from 'react';
import { tasty } from '@tenphi/tasty';
import { useToggleButton } from '@uniaria/react/toggle-button';

const Key = tasty({
  as: 'button',
  styles: {
    recipe: 'action',
    radius: {
      '': '1r',
      '@parent([data-element="Group"], >)': '0',
      '@parent([data-element="Group"], >) & :first-child': 'inherit left',
      '@parent([data-element="Group"], >) & :last-child': 'inherit right',
    },
    height: '7x',
    padding: 0,
    border: { '': '#text', '!:first-child': '#text right top bottom' },
    color: { '': '#text', selected: '#accent-surface-text' },
    fill: {
      '': '#surface',
      hovered: '#accent-text.08',
      selected: '#accent-surface',
    },
  },
});

const Bench = tasty({
  styles: {
    recipe: 'stage panel',
    Title: { preset: 'title' },
    Group: { display: 'grid', gridColumns: 'repeat(3, 1fr)', radius: '$curve' },
    $curve: '0px',
    Slider: { width: '100%', accentColor: '#accent-text' },
  },
  elements: { Title: 'strong', Group: 'div', Slider: 'input' },
});

function Switch({ name }: { name: string }) {
  const { parts } = useToggleButton({ defaultSelected: name === 'Bass' });
  return <Key {...parts.root}>{name}</Key>;
}

export function App() {
  const [radius, setRadius] = useState(24);
  return (
    <Bench tokens={{ $curve: `${radius}px` }}>
      <Bench.Title>Mix your track</Bench.Title>
      <Bench.Group role="group" aria-label="Tracks">
        <Switch name="Bass" />
        <Switch name="Keys" />
        <Switch name="Drums" />
      </Bench.Group>
      <label>
        Corner radius · {radius}px
        <Bench.Slider
          type="range"
          min="0"
          max="28"
          value={radius}
          onChange={(e) => setRadius(e.target.valueAsNumber)}
        />
      </label>
    </Bench>
  );
}
