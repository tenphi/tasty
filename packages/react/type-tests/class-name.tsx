// `className` as a function, for a component in `as` that takes one.
import type { ReactNode } from 'react';

import { tasty } from '../src/index';

interface AriaButtonProps {
  className?:
    | string
    | ((state: { isPressed: boolean; defaultClassName?: string }) => string);
  children?: ReactNode;
}

function AriaButton(props: AriaButtonProps) {
  return <button type="button">{props.children}</button>;
}

const Button = tasty({
  as: AriaButton,
  className: ({ isPressed }) => (isPressed ? 'lib-pressed' : 'lib'),
  styles: { padding: '2x' },
});
const Primary = tasty(Button, {
  className: ({ isPressed }) => (isPressed ? 'pressed' : 'primary'),
});

export const functions = (
  <>
    <Button className="mine" />
    <Button className={({ isPressed }) => (isPressed ? 'pressed' : 'mine')} />
    <Primary className={({ defaultClassName }) => `${defaultClassName} mine`} />
  </>
);

tasty({ as: AriaButton, className: 'lib' });
// @ts-expect-error the function returns a text
tasty({ as: AriaButton, className: () => 1 });

// A tag and a component that takes a text take no function.
const Card = tasty({ as: 'section' });
// @ts-expect-error a tag has no state
tasty({ as: 'section', className: () => 'lib' });
// @ts-expect-error a tag has no state
export const tag = <Card className={() => 'mine'} />;

function Panel(_props: { className?: string }) {
  return null;
}
tasty({ as: Panel, className: 'lib' });
// @ts-expect-error `Panel` takes a text
tasty({ as: Panel, className: () => 'lib' });

function Bare(_props: { title: string }) {
  return null;
}
tasty({ as: Bare, className: 'lib' });
// @ts-expect-error `Bare` has no `className` of its own
tasty({ as: Bare, className: () => 'lib' });
