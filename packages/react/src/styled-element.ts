'use client';

import { createElement, Fragment } from 'react';
import type { ElementType, ReactElement, ReactNode } from 'react';

/** The props of the element, and what makes it one. */
interface StyledElementProps {
  tastyType: ElementType;
  tastyTags: ReactNode;
}

/**
 * An element of a Server Component and the tags of its styles, as one client
 * component. What another client component adds to it or replaces, such as `ref`
 * and `children`, reaches the element, and the tags stay.
 *
 * It runs in the browser on every page of Server Components, so this file must
 * not load the rest of Tasty.
 */
export function StyledElement({
  tastyType,
  tastyTags,
  ...props
}: StyledElementProps): ReactElement {
  return createElement(
    Fragment,
    null,
    tastyTags,
    createElement(tastyType, props),
  );
}
