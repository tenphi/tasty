// Use left and right arrows on the tabs. Resize the preview across 420px.
// Move @roomy to 540px to keep the stacked layout longer.
import { tasty } from '@tenphi/tasty';
import { useTabs } from '@uniaria/react/tabs';

const Forecast = tasty({
  styles: {
    '@roomy': '@media(w >= 420px)',
    recipe: 'stage panel',
    width: 'max 66x',
    List: { recipe: 'row' },
    Reading: {
      display: 'grid',
      alignItems: 'center',
      gap: '1x',
      gridColumns: { '': '1fr', '@roomy': '1fr 1fr' },
      fill: '#accent-text.08',
      radius: '2r',
      padding: '3x',
    },
    Temp: { preset: 'display', color: '#accent-text' },
    Wind: { preset: 'label', color: '#text-soft' },
  },
  elements: { Reading: 'div', Temp: 'strong', Wind: 'div' },
});

const Tab = tasty({
  as: 'button',
  styles: { recipe: 'action', flexGrow: 1, padding: '1x' },
});

const days = [
  { key: 'Fri', temp: '18°', sky: 'Sun breaks', wind: 'SW · 12 km/h' },
  { key: 'Sat', temp: '23°', sky: 'Picnic weather', wind: 'S · 5 km/h' },
  { key: 'Sun', temp: '12°', sky: 'Sideways rain', wind: 'NW · 45 km/h' },
];

export function App() {
  const tabs = useTabs({ items: days });
  return (
    <Forecast {...tabs.parts.root}>
      <div {...tabs.parts.list} aria-label="Amsterdam forecast">
        {days.map((day) => (
          <Tab key={day.key} {...tabs.getItemProps('tab', day.key)}>
            {day.key}
          </Tab>
        ))}
      </div>
      {days.map((day) => (
        <div key={day.key} {...tabs.getItemProps('panel', day.key)}>
          <Forecast.Reading>
            <Forecast.Temp>{day.temp}C</Forecast.Temp>
            <div>
              {day.sky}
              <Forecast.Wind>{day.wind}</Forecast.Wind>
            </div>
          </Forecast.Reading>
        </div>
      ))}
    </Forecast>
  );
}
