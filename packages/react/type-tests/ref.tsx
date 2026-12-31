// What a `ref` takes, and what React's types read from a component.
import { createRef } from 'react';
import type {
  ComponentProps,
  ComponentRef,
  ElementRef,
  FunctionComponent,
  ReactNode,
} from 'react';

import { tasty } from '../src/index';

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
type Assert<T extends true> = T;

const Card = tasty({ as: 'section', elements: { Title: 'h2', name: 'b' } });
const Wide = tasty(Card, { styles: { width: '100%' } });

export const refs = (
  <Card ref={createRef<HTMLElement>()}>
    <Wide ref={createRef<HTMLElement>()} />
    <Card ref={(node) => () => void node} />
    <Card.Title ref={createRef<HTMLHeadingElement>()} />
    <Wide.Title ref={createRef<HTMLHeadingElement>()} />
    <Wide.name ref={createRef<HTMLElement>()} />
    {/* @ts-expect-error The element is an `h2`. */}
    <Card.Title ref={createRef<SVGElement>()} />
    {/* @ts-expect-error React 19 has no string refs. */}
    <Card ref="card" />
  </Card>
);

// A library's own component takes the props of the one it renders, the `ref`
// with them.
interface PanelProps extends ComponentProps<typeof Card> {
  tone?: 'light' | 'dark';
}
function Panel({ tone, ref, ...props }: PanelProps) {
  return <Card {...props} ref={ref} mods={{ tone }} />;
}
export const panel = <Panel tone="dark" ref={createRef<HTMLElement>()} />;

// The type of a function that renders, as a render prop has it.
export const render: (props: ComponentProps<typeof Card>) => ReactNode = Card;

export type Checks = [
  Assert<Equal<ComponentRef<typeof Card>, unknown>>,
  Assert<Equal<ComponentRef<typeof Card.Title>, HTMLHeadingElement>>,
  Assert<Equal<ElementRef<typeof Card>, unknown>>,
  Assert<Equal<ElementRef<typeof Card.Title>, HTMLHeadingElement>>,
  Assert<typeof Card extends FunctionComponent<never> ? true : false>,
];
