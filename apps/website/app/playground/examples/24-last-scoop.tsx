// Hover both fields. Try adding '': '#surface' before hovered on Checkout.
// What happens to the sold-out warning? Undo it and change focus instead.
import { useState } from 'react';
import { tasty } from '@tenphi/tasty';
import { useToggleButton } from '@uniaria/react/toggle-button';

const Field = tasty({
  as: 'label',
  styles: {
    recipe: 'panel',
    gap: '1x',
    fill: {
      '': '#surface',
      ':hover': '#text.08',
      ':focus-within': '#text.16',
      invalid: '#danger-accent-text.16',
      disabled: '#text.05',
    },
    outline: { '': 'none', ':focus-within': '1ow #accent-text / .5x' },
    Flavor: {
      preset: 'control',
      width: '100%',
      padding: '1x',
      color: '#text',
      fill: '#surface',
      border: '#text',
      radius: '1r',
    },
  },
  elements: { Flavor: 'input' },
});

const Checkout = tasty(Field, {
  styles: { fill: { ':hover': '#accent-text.12' } },
});

const Stage = tasty({ styles: { recipe: 'stage' } });
const Toggle = tasty({ as: 'button', styles: { recipe: 'action' } });

export function App() {
  const [closed, setClosed] = useState(false);
  const [soldOut, setSoldOut] = useState(true);
  const stock = useToggleButton({
    isSelected: soldOut,
    onSelectedChange: setSoldOut,
  });
  const { parts } = useToggleButton({
    isSelected: closed,
    onSelectedChange: setClosed,
  });

  return (
    <Stage>
      <Toggle {...parts.root}>Shop closed</Toggle>
      <Toggle {...stock.parts.root}>Cherry sold out</Toggle>
      <Field mods={{ disabled: closed }}>
        Original
        <Field.Flavor disabled={closed} readOnly value="Pistachio" />
      </Field>
      <Checkout mods={{ invalid: soldOut, disabled: closed }}>
        Checkout
        <Field.Flavor
          disabled={closed}
          aria-invalid={soldOut}
          aria-describedby="stock"
          readOnly
          value="Black cherry"
        />
        <span id="stock">
          {closed ? 'Orders closed' : soldOut ? 'Sold out' : 'Available'}
        </span>
      </Checkout>
    </Stage>
  );
}
