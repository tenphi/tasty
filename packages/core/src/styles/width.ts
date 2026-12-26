import { createHandler } from './create-handler';
import { dimensionStyle } from './dimension';

const dimension = dimensionStyle('width');

interface WidthStyleProps {
  width?: string | number | boolean;
  minWidth?: string | number | boolean;
  maxWidth?: string | number | boolean;
}

function handleWidth({ width, minWidth, maxWidth }: WidthStyleProps) {
  return dimension({ value: width, min: minWidth, max: maxWidth });
}

export const widthStyle = createHandler(
  ['width', 'minWidth', 'maxWidth'],
  handleWidth,
);
