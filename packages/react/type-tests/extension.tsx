// A library that exports `tasty(Base, …)` emits its inferred type, so every
// type that type spells out has to be importable from there. `declaration` in
// tsconfig.json makes the type check report the ones that are not, such as
// `Tone` in kit.tsx.
import { type ComponentStatics, tasty } from '../src/index';
import { Kit } from './kit';

export const Extended = tasty(Kit, { styles: { padding: '2x' } });

// The type of `width` comes from `csstype`, which only core can import.
export const Sized = tasty(Kit, { styleProps: ['width'] as const });
export const Wider = tasty(Sized, { styleProps: ['height'] as const });

// What each extension of an extension has. With two types for each one of its
// base, TypeScript stops at about 17 of them.
type Chain<
  Count extends number,
  C = typeof Kit,
  Made extends 0[] = [],
> = Made['length'] extends Count
  ? C
  : Chain<Count, typeof Kit & ComponentStatics<C>, [...Made, 0]>;
export const Twentieth: Chain<20> = Kit;
