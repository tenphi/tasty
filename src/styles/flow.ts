import { resolveCustomProperties } from '../utils/styles';
import { createHandler } from './create-handler';
import type { NoType } from './types';

function handleFlow({
  display = 'block',
  flow,
}: {
  display?: string | NoType;
  flow?: string | NoType;
}) {
  if (typeof display !== 'string' || !flow) {
    return null;
  }

  let style;

  if (display.includes('grid')) {
    style = 'grid-auto-flow';
  } else if (display.includes('flex')) {
    style = 'flex-flow';
  }

  return style ? { [style]: resolveCustomProperties(flow) } : null;
}

// It picks `flex-flow` or `grid-auto-flow` from `display`, which it doesn't emit.
export const flowStyle = createHandler(['flow'], handleFlow, ['display']);
