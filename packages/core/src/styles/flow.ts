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

  if (/grid/i.test(display)) {
    style = 'grid-auto-flow';
  } else if (/flex/i.test(display)) {
    style = 'flex-flow';
  }

  return style ? { [style]: resolveCustomProperties(flow) } : null;
}

// It picks `flex-flow` or `grid-auto-flow` from `display`, which it doesn't emit.
export const flowStyle = createHandler(['flow'], handleFlow, ['display']);
