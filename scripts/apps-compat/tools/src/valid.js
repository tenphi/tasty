import { tasty } from '@tastyle/react';

// `#brand` is the app's own token, `#clear` comes with Tasty.
export const Button = tasty({
  styles: { fill: { '': '#brand', disabled: '#clear' } },
});
