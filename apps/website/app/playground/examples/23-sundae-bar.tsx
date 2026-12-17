// Use the arrow keys to explore toppings. Press Enter to choose.
// Change focused and selected separately. Which one moves with the keys?
import { tasty } from '@tenphi/tasty';
import { useSelect } from '@uniaria/react/select';

const Option = tasty({
  styles: {
    preset: 'control',
    padding: '1x 1.5x',
    radius: '1r',
    cursor: 'pointer',
    fill: { '': '#clear', focused: '#accent-text.1' },
    color: { '': '#text', selected: '#accent-text' },
    outline: { '': 'none', 'focus-visible': '1ow #accent-text / -1ow' },
    Check: { visibility: { '': 'hidden', selected: 'visible' } },
  },
  elements: { Check: 'span' },
});

const Sundae = tasty({
  styles: {
    recipe: 'stage panel',
    width: 'max 40x',
    Label: { preset: 'title' },
    Trigger: {
      recipe: 'action row',
      justifyContent: 'space-between',
      border: { '': '#border', '@own(open)': '#accent-text' },
      fill: { '': '#surface', '@own(hovered)': '#accent-text.06' },
      outline: {
        '': 'none',
        '@own(focus-visible)': '1ow #accent-text / 0.375x',
      },
    },
  },
});

const Menu = tasty({
  styles: {
    '$anchor-width': '28x',
    '$available-height': '50dvh',
    width: '$anchor-width',
    height: 'max $available-height',
    overflow: 'auto',
    margin: '0.5x 0',
    padding: '0.5x',
    radius: '1.5r',
    fill: '#surface',
    border: '#border',
    shadow: '0 1x 3x #shadow',
    List: { outline: 'none' },
  },
});

const items = [
  { key: 'nuts', textValue: 'Salted pistachios' },
  { key: 'fruit', textValue: 'Sour cherries' },
  { key: 'sugar', textValue: 'Rainbow sprinkles' },
];

export function App() {
  const select = useSelect({ items, defaultValue: ['nuts'] });
  const { parts } = select;
  return (
    <Sundae {...parts.root}>
      <span {...parts.label}>Top your sundae</span>
      <button {...parts.trigger}>
        <span {...parts.value} />
        <span aria-hidden>▾</span>
      </button>
      <Menu {...parts.popover}>
        <div {...parts.list}>
          {items.map((item) => (
            <Option key={item.key} {...select.getItemProps('option', item.key)}>
              <Option.Check aria-hidden>✓ </Option.Check>
              {item.textValue}
            </Option>
          ))}
        </div>
      </Menu>
    </Sundae>
  );
}
