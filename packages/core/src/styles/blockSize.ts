import { createHandler } from './create-handler';
import { dimensionStyle } from './dimension';
import { BLOCK_SIZE_STYLES } from './logical-list';

const dimension = dimensionStyle('block-size');

function handleBlockSize({
  blockSize,
  minBlockSize,
  maxBlockSize,
}: {
  blockSize?: string | number | boolean;
  minBlockSize?: string | number | boolean;
  maxBlockSize?: string | number | boolean;
}) {
  return dimension({
    value: blockSize,
    min: minBlockSize,
    max: maxBlockSize,
  });
}

export const blockSizeStyle = createHandler(
  [...BLOCK_SIZE_STYLES],
  handleBlockSize,
);
