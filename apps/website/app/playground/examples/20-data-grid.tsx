// Reverse the sales ranking. The highlight stays on the first row.
// Change :first-child to :last-child to spotlight the underdog.
import { useState } from 'react';
import { tasty } from '@tenphi/tasty';
import { useButton } from '@uniaria/react/button';

const Board = tasty({
  as: 'table',
  styles: {
    width: '100% auto 48x',
    margin: '0 auto',
    borderCollapse: 'collapse',
    textAlign: 'left',
    Title: { preset: 'title', padding: '2x bottom', textAlign: 'left' },
    Row: {
      fill: {
        '': '#clear',
        '@own(:nth-child(even))': '#text.04',
        '@own(:first-child)': '#accent-text.12',
      },
      color: { '': '#text', '@own(:first-child)': '#accent-text' },
      border: '#border top',
    },
    Cell: {
      $: 'td, th',
      padding: '1x',
      textAlign: { '': 'left', '@own(:last-child)': 'right' },
    },
  },
  elements: { Title: 'caption', Row: 'tr' },
});

const Sort = tasty({ as: 'button', styles: { recipe: 'action' } });
const scoops = [
  ['Cherry', 98],
  ['Mint', 71],
  ['Miso', 42],
  ['Basil', 15],
] as const;

export function App() {
  const [lowFirst, setLowFirst] = useState(false);
  const { parts } = useButton({ onPress: () => setLowFirst(!lowFirst) });
  return (
    <Board>
      <Board.Title>Scoop standings</Board.Title>
      <thead>
        <tr>
          <th scope="col">Flavor</th>
          <th scope="col" aria-sort={lowFirst ? 'ascending' : 'descending'}>
            <Sort {...parts.root}>Sold {lowFirst ? '↑' : '↓'}</Sort>
          </th>
        </tr>
      </thead>
      <tbody>
        {(lowFirst ? [...scoops].reverse() : scoops).map(([name, sold]) => (
          <Board.Row key={name}>
            <td>{name}</td>
            <td>{sold}</td>
          </Board.Row>
        ))}
      </tbody>
    </Board>
  );
}
