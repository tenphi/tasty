import { createHandler } from './create-handler';
import { dimensionStyle } from './dimension';
import { INLINE_SIZE_STYLES } from './logical-list';

const dimension = dimensionStyle('inline-size');

function handleInlineSize({
  inlineSize,
  minInlineSize,
  maxInlineSize,
}: {
  inlineSize?: string | number | boolean;
  minInlineSize?: string | number | boolean;
  maxInlineSize?: string | number | boolean;
}) {
  return dimension({
    value: inlineSize,
    min: minInlineSize,
    max: maxInlineSize,
  });
}

export const inlineSizeStyle = createHandler(
  [...INLINE_SIZE_STYLES],
  handleInlineSize,
);
