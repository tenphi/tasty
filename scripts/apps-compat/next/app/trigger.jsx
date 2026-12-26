'use client';

import { cloneElement } from 'react';

/** As the `render` props of component libraries: the element's props win. */
export function Trigger({ render, ...props }) {
  return cloneElement(render, { ...props, ...render.props });
}
