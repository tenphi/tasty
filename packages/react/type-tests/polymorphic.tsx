// A component with a generic `component` prop, as Mantine's `Button` has it:
// TypeScript can't tell the props of its type.
import type { ComponentProps, ElementType, ReactElement } from 'react';

import { tasty } from '../src/index';

type ButtonProps<C> = C extends ElementType
  ? { component?: C; size?: 'sm' | 'lg' } & Omit<ComponentProps<C>, 'size'>
  : { component: ElementType; size?: 'sm' | 'lg' };

declare const BaseButton: <C = 'button'>(props: ButtonProps<C>) => ReactElement;

const Button = tasty({ as: BaseButton, styles: { padding: '1x' } });
const Wide = tasty(Button, { styles: { width: '100%' }, size: 'lg' });
const Link = tasty({ as: BaseButton<'a'>, styles: { padding: '1x' } });

export const buttons = [
  <Button key="a" id="a" size="lg" styles={{ padding: '2x' }}>
    A
  </Button>,
  <Wide key="b" component="a" href="/">
    B
  </Wide>,
  <Link key="c" size="lg" onClick={(event) => event.currentTarget.href}>
    C
  </Link>,
  // @ts-expect-error With a type argument, its props are known.
  <Link key="d" size="xl" />,
];
