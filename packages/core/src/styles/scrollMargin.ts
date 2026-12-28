import { directionalStyle } from './directional';

export const scrollMarginStyle = directionalStyle(
  [
    'scrollMargin',
    'scrollMarginTop',
    'scrollMarginRight',
    'scrollMarginBottom',
    'scrollMarginLeft',
  ],
  { defaultValue: '1x', defaultInit: '0' },
);
