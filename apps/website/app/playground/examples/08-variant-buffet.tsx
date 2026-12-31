// Mix six candies, then add one more to replace the first.
// Change the hovered fill in Candy. Pressed still comes from Chip.
import { useState } from 'react';
import { tasty } from '@tastyle/react';
import { useButton } from '@uniaria/react/button';

const Chip = tasty({
  as: 'button',
  styles: {
    recipe: 'action',
    radius: 'round',
    '#flavor': '#accent-text',
    color: '#flavor',
    border: '#flavor',
    fill: { _: '#flavor.06', hovered: '#flavor.1', pressed: '#flavor.3' },
  },
  variants: {
    sour: { '#flavor': '#success-accent-text' },
    fizzy: { '#flavor': '#accent-text' },
    hot: { '#flavor': '#danger-accent-text' },
  },
});

const Piece = tasty(Chip, {
  as: 'span',
  styles: {
    // A piece is not a button: turn off what Chip and its recipe set.
    cursor: false,
    padding: false,
    border: false,
    height: '4x',
    width: '4x',
    fill: '#flavor',
  },
});

const Candy = tasty(Chip, {
  styles: { fill: { hovered: '#flavor.18' } },
});

const Bag = tasty({
  styles: {
    recipe: 'stage panel',
    Title: { preset: 'title' },
    Row: { recipe: 'row' },
    Mix: {
      recipe: 'row',
      height: 'min 7x',
      padding: '1x',
      fill: '#text.05',
      radius: '1r',
    },
  },
  elements: { Title: 'strong', Row: 'div', Mix: 'div' },
});

const flavors = { sour: 'Lime', fizzy: 'Fizz', hot: 'Chili' };
type Flavor = keyof typeof flavors;

function Scoop({ flavor, add }: { flavor: Flavor; add: () => void }) {
  const { parts } = useButton({ onPress: add });
  return (
    <Candy {...parts.root} variant={flavor}>
      + {flavors[flavor]}
    </Candy>
  );
}

export function App() {
  const [bag, setBag] = useState<Flavor[]>(['hot', 'sour']);
  return (
    <Bag>
      <Bag.Title aria-live="polite">Pick & mix · {bag.length}/6</Bag.Title>
      <Bag.Mix>
        {bag.map((item, index) => (
          <Piece
            variant={item}
            key={index}
            role="img"
            aria-label={flavors[item]}
          />
        ))}
      </Bag.Mix>
      <Bag.Row>
        {(['sour', 'fizzy', 'hot'] as const).map((item) => (
          <Scoop
            key={item}
            flavor={item}
            add={() => setBag([...bag.slice(-5), item])}
          />
        ))}
      </Bag.Row>
    </Bag>
  );
}
