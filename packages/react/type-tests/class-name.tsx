// `className` and `style` as functions, for a component in `as` that takes them.
import type { CSSProperties, ReactNode } from 'react';

import { tasty } from '../src/index';

interface AriaButtonProps {
  className?:
    | string
    | ((state: { isPressed: boolean; defaultClassName?: string }) => string);
  style?: CSSProperties | ((state: { isPressed: boolean }) => CSSProperties);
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
    <Button style={{ opacity: 0 }} />
    <Button style={({ isPressed }) => ({ opacity: isPressed ? 1 : 0 })} />
    <Primary style={({ isPressed }) => ({ opacity: isPressed ? 1 : 0 })} />
  </>
);

tasty({ as: AriaButton, className: 'lib' });
tasty({
  as: AriaButton,
  style: ({ isPressed }) => ({ opacity: isPressed ? 1 : 0 }),
});
// @ts-expect-error the function returns a text
tasty({ as: AriaButton, className: () => 1 });

// A tag and a component that takes a text take no function.
const Card = tasty({ as: 'section' });
// @ts-expect-error a tag has no state
tasty({ as: 'section', className: () => 'lib' });
// @ts-expect-error a tag has no state
tasty({ as: 'section', style: () => ({ opacity: 0 }) });
export const tags = [
  // @ts-expect-error a tag has no state
  <Card className={() => 'mine'} />,
  // @ts-expect-error a tag has no state
  <Card style={() => ({ opacity: 0 })} />,
  <Card style={{ opacity: 0, '--size': '1px' }} />,
];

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
