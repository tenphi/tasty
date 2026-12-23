// Use the arrow keys to taste a different palette.
// Swap #success-accent-surface for #info-accent-surface, then try dark mode.
import { useState } from 'react';
import { tasty } from '@tenphi/tasty';
import { OwnerProvider } from '@uniaria/react';
import { useRadio } from '@uniaria/react/radio';
import { useRadioGroup } from '@uniaria/react/radio-group';

const Pint = tasty({
  styles: {
    '#syrup': {
      '': '#accent-surface',
      'flavor=Mint': '#success-accent-surface',
      'flavor=Cherry': '#danger-accent-surface',
    },
    recipe: 'stage panel',
    fill: '#syrup',
    color: '#accent-surface-text',
    border: 'none',
    Label: { $: '> Label', preset: 'label' },
    Name: { preset: 'display', margin: '2x 0' },
    Choices: { recipe: 'row', border: '#current.5 top', padding: '2x top' },
  },
  elements: { Name: 'strong', Choices: 'div' },
});

const Choice = tasty({
  as: 'label',
  styles: {
    recipe: 'row',
    cursor: 'pointer',
    padding: '1x 1.25x',
    radius: 'round',
    border: '#current.5',
    fill: {
      '': '#clear',
      ':hover': '#current.1',
      selected: '#accent-surface-text',
    },
    color: { '': '#accent-surface-text', selected: '#syrup' },
    outline: {
      '': 'none',
      'focus-visible': '1ow #accent-surface-text / 0.375x',
    },
    preset: 'control',
    Input: { margin: 0 },
  },
});

function Flavor({ value }: { value: string }) {
  const { parts } = useRadio({ value, labelElementType: 'span' });
  return (
    <Choice {...parts.root}>
      <input {...parts.input} />
      <span {...parts.label}>{value}</span>
    </Choice>
  );
}

export function App() {
  const [flavor, setFlavor] = useState<string | null>('Mint');
  const group = useRadioGroup({
    name: 'flavor',
    value: flavor,
    onValueChange: setFlavor,
  });
  return (
    <Pint {...group.parts.root} mods={{ flavor: flavor ?? 'Berry' }}>
      <span {...group.parts.label}>Flavor lab / Pick a pint</span>
      <Pint.Name>
        {flavor}
        <br />
        sorbet.
      </Pint.Name>
      <Pint.Choices>
        <OwnerProvider owner={group}>
          <Flavor value="Berry" />
          <Flavor value="Mint" />
          <Flavor value="Cherry" />
        </OwnerProvider>
      </Pint.Choices>
    </Pint>
  );
}
