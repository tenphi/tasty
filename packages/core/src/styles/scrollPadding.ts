import { directionalStyle } from './directional';

export const scrollPaddingStyle = directionalStyle(
  [
    'scrollPadding',
    'scrollPaddingTop',
    'scrollPaddingRight',
    'scrollPaddingBottom',
    'scrollPaddingLeft',
  ],
  { defaultValue: '1x', defaultInit: '0' },
);
