import './setup.mjs';
import { tasty } from '@tenphi/tasty';

// #region component
export const Tag = tasty({
  as: 'span',
  modProps: { density: ['compact', 'regular'] as const },
  tokenProps: { tint: '#tag' },
  styleProps: ['margin'],
  styles: {
    '#tag': '#current',
    padding: { '': '1x 2x', 'density=compact': '.5x 1x' },
    radius: '1r',
  },
  variants: {
    default: { fill: '#tag.12' },
    outline: { border: '#tag' },
  },
});
// #endregion component

// #region use
export function Payment() {
  return (
    <Tag density="compact" tint="#accent" variant="outline" margin="1x">
      Paid
    </Tag>
  );
}
// #endregion use
