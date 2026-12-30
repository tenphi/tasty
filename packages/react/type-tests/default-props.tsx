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

// The lists need no `as const`. The names of one that is a variable are unknown.
const names: string[] = ['isRaised'];

const Raised = tasty(Card, {
  styles: { padding: '1x' },
  variants: { big: { padding: '2x' } },
  elements: { Title: 'h2' },
  modProps: ['isRaised'],
  tokenProps: ['gap'],
  styleProps: ['width'],
  isRaised: true,
  gap: '2x',
  width: '2x',
});

export const raised = [
  <Raised isRaised={false} gap="1x" width="1x" variant="big" id="a" />,
  // @ts-expect-error -- not one of the mod props
  <Raised isRised />,
  <Raised.Title />,
];

const Sizes = tasty({ modProps: { size: ['small', 'large'] } });
const Busy = tasty({ modProps: ['isBusy'] });

export const elements = [
  <Sizes size="small" />,
  // @ts-expect-error -- not one of the sizes
  <Sizes size="huge" />,
  <Busy isBusy onClick={() => {}} />,
  // @ts-expect-error -- not one of the mod props
  <Busy isBussy />,
];

const Named = tasty(Card, {
  styles: { padding: '1x' },
  modProps: names,
  tokenProps: names,
});

export const named = [
  <Named id="a" styles={{ padding: '1x' }} isRaised />,
  // @ts-expect-error -- `styles` has its type
  <Named styles={5} />,
];

const NamedElement = tasty({ modProps: names, tokenProps: names });

export const namedElement = [
  <NamedElement id="a" styles={{ padding: '1x' }} isRaised />,
  // @ts-expect-error -- `styles` has its type
  <NamedElement styles={5} />,
];

// An attribute can have a default in both forms.
tasty({ 'data-testid': 'x', 'aria-label': 'x' });
tasty(Card, { 'data-testid': 'x', 'aria-label': 'x' });
