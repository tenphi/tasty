// Flip open the pass. The parent styles its named parts, and the barcode
// is a pseudo-element of the Panel.
// Change the Stub border from dashed to dotted.
import { tasty } from '@tastyle/react';
import { useDisclosure } from '@uniaria/react/disclosure';

const Pass = tasty({
  styles: {
    recipe: 'stage',
    gap: 0,
    radius: '2.5r',
    overflow: 'hidden',
    fill: '#accent-surface',
    color: '#accent-surface-text',
    Head: {
      recipe: 'row',
      justifyContent: 'space-between',
      padding: '3x',
      preset: 'label',
    },
    Band: { preset: 'display', padding: '0 3x 4x' },
    Stub: {
      recipe: 'row',
      justifyContent: 'space-between',
      padding: '2x 3x',
      border: 'dashed #current top',
    },
    Trigger: {
      recipe: 'action',
      color: '#accent-text',
      fill: { _: '#surface', '@own(hovered)': '#surface.9' },
      outline: { _: 'none', '@own(focus-visible)': '1ow #current / -0.5x' },
    },
    Panel: {
      padding: { _: '0', expanded: '3x' },
      fill: '#text',
      color: '#surface',
      preset: 'label',
      Code: {
        $: '&::before',
        content: '""',
        display: 'block',
        height: '5x',
        margin: '1.5x bottom',
        image:
          'repeating-linear-gradient(90deg, #current 0 0.5x, #clear 0.5x 1x, #current 1x 1.125x, #clear 1.125x 1.5x)',
      },
    },
  },
  elements: { Head: 'div', Band: 'strong', Stub: 'div' },
});

export function App() {
  const { parts } = useDisclosure();
  return (
    <Pass {...parts.root}>
      <Pass.Head>
        <span>Backstage</span>✦<span>№ 024</span>
      </Pass.Head>
      <Pass.Band>
        Velvet
        <br />
        Satellite
      </Pass.Band>
      <Pass.Stub>
        <span>Fri 21 · 20:00</span>
        <button {...parts.trigger}>Entry code</button>
      </Pass.Stub>
      <div {...parts.panel}>Gate B / VS–024–84</div>
    </Pass>
  );
}
