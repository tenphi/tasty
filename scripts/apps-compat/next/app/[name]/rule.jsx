'use client';

import { useRawCSS } from '@tastyle/react';

export function Rule({ name }) {
  useRawCSS(`.${name} { top: 1px }`);
  return <p className={name}>{name}</p>;
}
