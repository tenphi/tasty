// Scroll the departures. Watch each platform push the last one away.
// Turn off pinning, then change the top inset to 1x.
import { useState } from 'react';
import { tasty } from '@tenphi/tasty';
import { useToggleButton } from '@uniaria/react/toggle-button';

const Timetable = tasty({
  styles: {
    height: '26x',
    overflow: 'auto',
    overscrollBehavior: 'contain',
    radius: '1.5r',
    border: '#border',
    Platform: {
      position: { '': 'static', pinned: 'sticky' },
      inset: '0 top',
      padding: '1.5x 2x',
      preset: 'label',
      fill: '#accent-surface',
      color: '#accent-surface-text',
    },
    Stop: {
      recipe: 'row',
      justifyContent: 'space-between',
      padding: '1.5x 2x',
      border: '#border bottom',
    },
  },
  elements: { Platform: 'div', Stop: 'div' },
});

const Station = tasty({
  styles: { recipe: 'stage', Title: { preset: 'title' } },
  elements: { Title: 'strong' },
});
const Pin = tasty({ as: 'button', styles: { recipe: 'action' } });

const lines = [
  ['Paris', 'Lyon', 'Nice'],
  ['Berlin', 'Dresden', 'Prague'],
  ['Vienna', 'Graz', 'Zagreb'],
];

export function App() {
  const [pinned, setPinned] = useState(true);
  const { parts } = useToggleButton({
    isSelected: pinned,
    onSelectedChange: setPinned,
  });
  return (
    <Station>
      <Station.Title>Night trains</Station.Title>
      <Pin {...parts.root}>Pin platform numbers</Pin>
      <Timetable
        mods={{ pinned }}
        role="region"
        aria-label="Departures"
        tabIndex={0}
      >
        {lines.map((cities, i) => (
          <section key={cities[0]}>
            <Timetable.Platform>Platform 0{i + 1}</Timetable.Platform>
            {cities.map((city, j) => (
              <Timetable.Stop key={city}>
                <span>{city}</span> 2{i}:{j * 20 + 10}
              </Timetable.Stop>
            ))}
          </section>
        ))}
      </Timetable>
    </Station>
  );
}
