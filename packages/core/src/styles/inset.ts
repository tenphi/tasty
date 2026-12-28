import { directionalStyle } from './directional';

export const insetStyle = directionalStyle(
  ['inset', 'top', 'right', 'bottom', 'left'],
  { defaultValue: '0', defaultInit: 'auto', canDock: true },
);
