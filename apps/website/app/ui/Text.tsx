import { tasty, BASE_STYLES, OUTER_STYLES } from '@tastyle/react';

const Text = tasty({
  as: 'p',
  styles: {
    preset: 't2',
    color: '#text',
    margin: 0,
  },
  styleProps: [
    ...BASE_STYLES,
    ...OUTER_STYLES,
    'color',
    'textAlign',
    'textWrap',
  ],
});

export default Text;
