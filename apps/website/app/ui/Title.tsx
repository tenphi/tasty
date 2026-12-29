import { tasty, BASE_STYLES, OUTER_STYLES } from '@tastyle/react';

const Title = tasty({
  as: 'h2',
  styles: {
    preset: 'h3',
    color: '#text-soft',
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

export default Title;
