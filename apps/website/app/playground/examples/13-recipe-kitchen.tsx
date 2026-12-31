// Stack pancakes. See the two layer recipes in Config.
// Remove "syrup" from recipe and watch the glaze disappear.
import { useState } from 'react';
import { tasty } from '@tastyle/react';
import { useButton } from '@uniaria/react/button';

const Layer = tasty({ styles: { recipe: 'pancake syrup' } });
const Plate = tasty({
  styles: {
    recipe: 'stage panel',
    textAlign: 'center',
    Title: { preset: 'title' },
    Stack: {
      display: 'grid',
      justifyItems: 'center',
      alignContent: 'end',
      height: '20x',
      border: '#text bottom',
      '$border-width': '3px',
      padding: '0 1x',
    },
    Butter: {
      width: '5x',
      height: '1.5x',
      radius: '0.5r',
      fill: '#warning-accent-text.4',
      transform: 'rotate(5deg)',
    },
  },
  elements: { Title: 'strong', Stack: 'div', Butter: 'div' },
});

const Button = tasty({ as: 'button', styles: { recipe: 'action' } });

export function App() {
  const [count, setCount] = useState(3);
  const { parts } = useButton({
    onPress: () => setCount(count === 6 ? 1 : count + 1),
  });
  return (
    <Plate>
      <Plate.Title aria-live="polite">
        {count === 6 ? 'Breakfast is served!' : `Stack of ${count}`}
      </Plate.Title>
      <Plate.Stack>
        <Plate.Butter />
        {Array.from({ length: count }, (_, i) => (
          <Layer key={i} />
        ))}
      </Plate.Stack>
      <Button {...parts.root}>
        {count === 6 ? 'Start over' : 'Add a pancake'}
      </Button>
    </Plate>
  );
}
