import { createHandler } from './create-handler';
import { processDirectionalStyle } from './directional';

const SCROLL_MARGIN_CONFIG = {
  property: 'scroll-margin',
  defaultValue: '0',
  trueValue: '1x',
  defaultInit: '0',
} as const;

function handleScrollMargin({
  scrollMargin,
  scrollMarginTop,
  scrollMarginRight,
  scrollMarginBottom,
  scrollMarginLeft,
}: {
  scrollMargin?: string | number | boolean;
  scrollMarginTop?: string | number | boolean;
  scrollMarginRight?: string | number | boolean;
  scrollMarginBottom?: string | number | boolean;
  scrollMarginLeft?: string | number | boolean;
}) {
  return processDirectionalStyle(SCROLL_MARGIN_CONFIG, {
    main: scrollMargin,
    top: scrollMarginTop,
    right: scrollMarginRight,
    bottom: scrollMarginBottom,
    left: scrollMarginLeft,
  });
}

export const scrollMarginStyle = createHandler(
  [
    'scrollMargin',
    'scrollMarginTop',
    'scrollMarginRight',
    'scrollMarginBottom',
    'scrollMarginLeft',
  ],
  handleScrollMargin,
);
