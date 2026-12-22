// The `mods` option is a map, and comes from the base when wrapping.
import type { Styles } from '../src/index';
import { tasty } from '../src/index';

const Card = tasty({ mods: { primary: true, size: 'large' } });
tasty(Card, { mods: { open: false } });

// @ts-expect-error a mods option is a map, not a string
tasty({ mods: 'primary' });
// @ts-expect-error a mods option is a map, not a string
tasty(Card, { mods: 'primary' });

// A base without a mods prop would never receive the map.
function Plain(_props: { styles?: Styles }) {
  return null;
}
// @ts-expect-error the base takes no mods
tasty(Plain, { mods: { open: true } });
