// Print a tiny poster. Toggle both styles at once.
// Replace "display / italic" with "label" and compare the spacing.
import { useState } from 'react';
import { tasty } from '@tenphi/tasty';
import { useToggleButton } from '@uniaria/react/toggle-button';

const Poster = tasty({
  styles: {
    preset: { '': 'display', slant: 'display / italic' },
    fill: { '': '#accent-text.1', reverse: '#accent-surface' },
    color: { '': '#accent-text', reverse: '#accent-surface-text' },
    padding: '4x 2x',
    radius: '2r',
    textAlign: 'center',
    overflowWrap: 'anywhere',
  },
});

const Studio = tasty({
  styles: {
    recipe: 'stage',
    Row: { recipe: 'row' },
    Input: {
      preset: 't2',
      padding: '1.5x',
      radius: '1r',
      border: '#border',
      fill: '#surface',
      color: '#text',
      width: '100%',
    },
  },
  elements: { Row: 'div', Input: 'input' },
});

const Toggle = tasty({ as: 'button', styles: { recipe: 'action' } });

export function App() {
  const [text, setText] = useState('Extra bold.');
  const [slant, setSlant] = useState(true);
  const [reverse, setReverse] = useState(false);
  const italic = useToggleButton({
    isSelected: slant,
    onSelectedChange: setSlant,
  });
  const invert = useToggleButton({
    isSelected: reverse,
    onSelectedChange: setReverse,
  });
  return (
    <Studio>
      <Poster mods={{ slant, reverse }}>{text || '…'}</Poster>
      <Studio.Input
        aria-label="Poster text"
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={40}
      />
      <Studio.Row>
        <Toggle {...italic.parts.root}>Italic</Toggle>
        <Toggle {...invert.parts.root}>Reverse ink</Toggle>
      </Studio.Row>
    </Studio>
  );
}
