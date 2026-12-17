// Toggle the poster width. Only the space inside the frame matters.
// Change the query to 350px. Can both layouts fit in your preview?
import { useState } from 'react';
import { tasty } from '@tenphi/tasty';
import { useToggleButton } from '@uniaria/react/toggle-button';

const Frame = tasty({
  styles: {
    containerType: 'inline-size',
    containerName: 'poster',
    width: { '': '100%', narrow: 'min(100%, 26x)' },
    margin: '0 auto',
  },
});

const Poster = tasty({
  styles: {
    '@wide': '@(poster, w >= 248px)',
    display: 'grid',
    gridColumns: { '': '1fr', '@wide': '2fr 3fr' },
    alignItems: 'center',
    gap: '2x',
    padding: '2x',
    radius: '2r',
    fill: '#danger-accent-surface',
    color: '#accent-surface-text',
    Record: {
      aspectRatio: '1',
      radius: 'round',
      image:
        'radial-gradient(circle, #surface 4%, #text 5% 22%, #clear 23%), repeating-radial-gradient(circle, #text 0 0.6x, #current.35 0.6x 0.75x)',
    },
    Title: { preset: 'title' },
    Date: { preset: 'label', margin: '1x top' },
  },
  elements: { Record: 'div', Title: 'strong', Date: 'div' },
});

const Stage = tasty({ styles: { recipe: 'stage' } });
const Toggle = tasty({ as: 'button', styles: { recipe: 'action' } });

export function App() {
  const [narrow, setNarrow] = useState(false);
  const { parts } = useToggleButton({
    isSelected: narrow,
    onSelectedChange: setNarrow,
  });
  return (
    <Stage>
      <Toggle {...parts.root}>Pocket edition</Toggle>
      <Frame mods={{ narrow }}>
        <Poster>
          <Poster.Record />
          <div>
            <Poster.Title>
              Midnight
              <br />
              Stereo
            </Poster.Title>
            <Poster.Date>Sat 24 / Live</Poster.Date>
          </div>
        </Poster>
      </Frame>
    </Stage>
  );
}
