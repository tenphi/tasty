import { tasty, BASE_STYLES, OUTER_STYLES } from '@tastyle/react';

const InlineCode = tasty({
  as: 'code',
  styles: {
    display: 'inline',
    padding: '0.15em 0.35em',
    preset: 't3',
    font: 'monospace',
    fill: '#surface-2',
    color: '#accent-text-2',
    radius: '1r',
    border: '#border',
    whiteSpace: 'nowrap',
  },
  styleProps: [...BASE_STYLES, ...OUTER_STYLES],
});

export default InlineCode;
