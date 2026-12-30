// A prop that `styleProps`, `modProps` or `tokenProps` adds can have a default,
// also in an extension of a component that has no such prop.
import { tasty } from '../src/index';

const Card = tasty({ as: 'section' });

const Panel = tasty(Card, {
  styleProps: ['width'] as const,
  modProps: { size: ['small', 'large'] as const },
  tokenProps: ['gap', 'accentColor'] as const,
  width: { _: '2x', hovered: '3x' },
  size: 'large',
  gap: '2x',
  accentColor: '#purple',
});

export const panels = [
  <Panel />,
  <Panel width={{ _: '1x', hovered: '2x' }} size="small" gap="1x" />,
];

tasty(Card, {
  modProps: { size: ['small', 'large'] as const },
  // @ts-expect-error -- not one of the sizes
  size: 'huge',
});

tasty(Card, {
  styleProps: ['width'] as const,
  // @ts-expect-error -- `height` is not one of the style props
  height: { _: '1x' },
});
