'use client';

import './tasty-setup';
import { useState } from 'react';
import { tasty } from '@tastyle/react';

const Button = tasty({ as: 'button', styles: { padding: '5step' } });

export function Counter() {
  const [count, setCount] = useState(0);
  return <Button onClick={() => setCount(count + 1)}>{count}</Button>;
}
