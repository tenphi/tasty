// Use ← and → to move between tracks. Space toggles a track.
// Move the radius slider, then try "inherit" on every key.
import { useState } from 'react';
import { tasty } from '@tenphi/tasty';
import { useToggleButton } from '@uniaria/react/toggle-button';
import { useToolbar } from '@uniaria/react/toolbar';

const Key = tasty({
  as: 'button',
  styles: {
    recipe: 'action',
    radius: {
      '': '1r',
      '@parent(Group, >)': '0',
      '@parent(Group, >) & :first-child': 'inherit left',
      '@parent(Group, >) & :last-child': 'inherit right',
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

function Track({ name }: { name: string }) {
  const { parts } = useToggleButton({ defaultSelected: name === 'Bass' });
  return <Key {...parts.root}>{name}</Key>;
}

export function App() {
  const [radius, setRadius] = useState(24);
  const toolbar = useToolbar({});
  return (
    <Bench tokens={{ $curve: `${radius}px` }}>
      <Bench.Title>Mix your track</Bench.Title>
      <Bench.Group {...toolbar.parts.root} aria-label="Tracks">
        <Track name="Bass" />
        <Track name="Keys" />
        <Track name="Drums" />
      </Bench.Group>
      <label>
        Corner radius · {radius}px
        <Bench.Slider
          type="range"
          // WebKit can skip native sliders when tabbing out of the toolbar.
          tabIndex={0}
          min="0"
          max="28"
          value={radius}
          onChange={(e) => setRadius(e.target.valueAsNumber)}
        />
      </label>
    </Bench>
  );
}
