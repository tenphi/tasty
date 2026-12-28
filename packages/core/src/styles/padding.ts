import { directionalStyle } from './directional';

export const paddingStyle = directionalStyle(
  ['padding', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'],
  { defaultValue: '1x', defaultInit: '0' },
);
