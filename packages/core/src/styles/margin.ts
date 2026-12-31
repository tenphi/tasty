import { directionalStyle } from './directional';

export const marginStyle = directionalStyle(
  ['margin', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft'],
  { defaultValue: '1x', defaultInit: '0' },
);
