// Swipe through the islands or press Next. Stop between two cards.
// Switch scrollSnapAlign to "start" to change the landing point.
import { useRef } from 'react';
import { tasty } from '@tenphi/tasty';
import { useButton } from '@uniaria/react/button';

const Ferry = tasty({
  styles: {
    display: 'flex',
    overflow: 'auto hidden',
    gap: '1.5x',
    scrollSnapType: 'x mandatory',
    scrollBehavior: { '': 'smooth', '@reduce-motion': 'auto' },
    overscrollBehavior: 'contain',
    padding: '1x bottom',
    Island: {
      scrollSnapAlign: 'center',
      flexShrink: 0,
      width: '80%',
      padding: '2.5x',
      height: '24x',
      radius: '2r',
      preset: 'title',
      color: '#accent-surface-text',
      fill: {
        '': '#accent-surface',
        '@own(:nth-child(2))': '#success-accent-surface',
        '@own(:last-child)': '#danger-accent-surface',
      },
      image:
        'radial-gradient(circle at 75% 65%, #current 0 3x, #clear 3.125x), linear-gradient(0deg, #current.2 35%, #clear 35%)',
    },
  },
  elements: { Island: 'div' },
});

const Stage = tasty({ styles: { recipe: 'stage' } });
const Next = tasty({ as: 'button', styles: { recipe: 'action' } });

export function App() {
  const route = useRef<HTMLDivElement>(null);
  const { parts } = useButton({
    onPress: () => {
      const rail = route.current!;
      const end = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 1;
      rail.scrollTo({
        left: end ? 0 : rail.scrollLeft + rail.clientWidth * 0.8,
      });
    },
  });

  return (
    <Stage>
      <Ferry ref={route} role="region" aria-label="Island route" tabIndex={0}>
        <Ferry.Island>01 / Pico</Ferry.Island>
        <Ferry.Island>02 / Faial</Ferry.Island>
        <Ferry.Island>03 / Flores</Ferry.Island>
      </Ferry>
      <Next {...parts.root}>Next island →</Next>
    </Stage>
  );
}
