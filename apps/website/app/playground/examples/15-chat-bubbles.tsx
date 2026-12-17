// Mirror the conversation. The sender always sits at inline end.
// Swap start and end on inlineMargin to trade sides.
import { useState } from 'react';
import { tasty } from '@tenphi/tasty';
import { useToggleButton } from '@uniaria/react/toggle-button';

const Bubble = tasty({
  styles: {
    inlineMargin: { '': 'auto end', mine: 'auto start' },
    inlinePadding: '2x',
    blockPadding: '1.5x',
    width: 'max 80%',
    radius: '2r',
    fill: { '': '#text.07', mine: '#accent-surface' },
    color: { '': '#text', mine: '#accent-surface-text' },
  },
});

const Mail = tasty({
  styles: {
    recipe: 'stage panel',
    Title: { preset: 'label', color: '#text-soft' },
    Thread: { display: 'grid', gap: '1x' },
  },
  elements: { Title: 'span', Thread: 'div' },
});

const Mirror = tasty({ as: 'button', styles: { recipe: 'action' } });

export function App() {
  const [rtl, setRtl] = useState(false);
  const { parts } = useToggleButton({
    isSelected: rtl,
    onSelectedChange: setRtl,
  });
  return (
    <Mail>
      <Mail.Title>Earth ↔ Moon / 1.3s delay</Mail.Title>
      <Mail.Thread dir={rtl ? 'rtl' : 'ltr'}>
        <Bubble>
          <span dir="auto">How’s the view?</span>
        </Bubble>
        <Bubble mods={{ mine: true }}>
          <span dir="auto">Blue. Very blue.</span>
        </Bubble>
        <Bubble>
          <span dir="auto">Wave when you see us!</span>
        </Bubble>
      </Mail.Thread>
      <Mirror {...parts.root}>Right to left</Mirror>
    </Mail>
  );
}
