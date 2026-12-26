// A library that exports `tasty(Base, …)` emits its inferred type, so every
// type that type spells out has to be importable from there. `declaration` in
// tsconfig.json makes the type check report the ones that are not, such as
// `Tone` in kit.tsx.
import { tasty } from '../src/index';
import { Kit } from './kit';

export const Extended = tasty(Kit, { styles: { padding: '2x' } });
