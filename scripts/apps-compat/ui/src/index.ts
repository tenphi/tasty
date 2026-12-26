import { configure, tasty } from '@tastyle/react';

configure({ nonce: 'test-nonce', units: { step: '7px' } });

export const Card = tasty({
  as: 'section',
  styles: { padding: '3step' },
  styleProps: ['padding'],
});
