import { configure, tasty } from '@tastyle/react';

configure({ tokens: { '#kit': 'teal' } });

// The unit is from the linked package `ui`.
export const Badge = tasty({ styles: { padding: '5step', fill: '#kit' } });
