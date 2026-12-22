import { createHandler } from './create-handler';
import { dimensionStyle } from './dimension';

const dimension = dimensionStyle('height');

interface HeightStyleProps {
  height?: string | number | boolean;
  minHeight?: string | number | boolean;
  maxHeight?: string | number | boolean;
}

function handleHeight({ height, minHeight, maxHeight }: HeightStyleProps) {
  return dimension({ value: height, min: minHeight, max: maxHeight });
}

export const heightStyle = createHandler(
  ['height', 'minHeight', 'maxHeight'],
  handleHeight,
);
