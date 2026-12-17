// Make more toast. New slices slide into place on their first render.
// Try a negative translation in @starting to bring them in from the left.
import { useState } from 'react';
import { tasty } from '@tenphi/tasty';
import { useButton } from '@uniaria/react/button';

const Slice = tasty({
  styles: {
    $transition: { '': '0.4s', '@reduce-motion': '0s' },
    transition: 'opacity, transform',
    opacity: { '': 1, '@starting': 0 },
    transform: { '': 'translateX(0)', '@starting': 'translateX(4x)' },
    recipe: 'row',
    justifyContent: 'space-between',
    radius: '1.5r',
    padding: '1x 1.5x',
    preset: 'control',
    fill: '#warning-accent-text.1',
    color: '#warning-accent-text',
    border: '#warning-accent-text.4',
  },
});

const Rack = tasty({
  styles: {
    recipe: 'stage',
    Title: { preset: 'title' },
    Stack: {
      display: 'grid',
      gap: '1x',
      height: 'min 25x',
      alignContent: 'start',
      overflow: 'clip',
    },
  },
  elements: { Title: 'strong', Stack: 'div' },
});
const Button = tasty({ as: 'button', styles: { recipe: 'action' } });

function Toast({ id, dismiss }: { id: number; dismiss: () => void }) {
  const { parts } = useButton({ onPress: dismiss });
  return (
    <Slice>
      Toast #{id} is ready
      <Button {...parts.root} aria-label={`Dismiss toast ${id}`}>
        ×
      </Button>
    </Slice>
  );
}

export function App() {
  const [slices, setSlices] = useState([1]);
  const [next, setNext] = useState(2);
  const { parts } = useButton({
    onPress: () => {
      setSlices([next, ...slices.slice(0, 2)]);
      setNext(next + 1);
    },
  });
  return (
    <Rack>
      <Rack.Title>Toast rack</Rack.Title>
      <Button {...parts.root}>Make toast</Button>
      <Rack.Stack aria-live="polite">
        {slices.map((id) => (
          <Toast
            key={id}
            id={id}
            dismiss={() => setSlices(slices.filter((n) => n !== id))}
          />
        ))}
      </Rack.Stack>
    </Rack>
  );
}
