import { createHandler } from './create-handler';
import { type DirectionalConfig, processDirectionalStyle } from './directional';

const INSET_CONFIG: DirectionalConfig = {
  property: 'inset',
  defaultValue: '0',
  trueValue: '0',
  defaultInit: 'auto',
  individualOnly: true,
  spanModifiers: ['dock'],
  directionProperty: (dir) => dir,
};

function handleInset({
  inset,
  top,
  right,
  bottom,
  left,
}: {
  inset?: string | number | boolean;
  top?: string | number | boolean;
  right?: string | number | boolean;
  bottom?: string | number | boolean;
  left?: string | number | boolean;
}) {
  return processDirectionalStyle(INSET_CONFIG, {
    main: inset,
    top,
    right,
    bottom,
    left,
  });
}

export const insetStyle = createHandler(
  ['inset', 'top', 'right', 'bottom', 'left'],
  handleInset,
);
