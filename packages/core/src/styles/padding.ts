import { createHandler } from './create-handler';
import { processDirectionalStyle } from './directional';

const PADDING_CONFIG = {
  property: 'padding',
  defaultValue: '1x',
  trueValue: '1x',
  defaultInit: '0',
} as const;

function handlePadding({
  padding,
  paddingTop,
  paddingRight,
  paddingBottom,
  paddingLeft,
}: {
  padding?: string | number | boolean;
  paddingTop?: string | number | boolean;
  paddingRight?: string | number | boolean;
  paddingBottom?: string | number | boolean;
  paddingLeft?: string | number | boolean;
}) {
  return processDirectionalStyle(PADDING_CONFIG, {
    main: padding,
    top: paddingTop,
    right: paddingRight,
    bottom: paddingBottom,
    left: paddingLeft,
  });
}

export const paddingStyle = createHandler(
  ['padding', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'],
  handlePadding,
);
