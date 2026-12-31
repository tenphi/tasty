// Components as values: in a list, for a type of React, and with another
// component on them.
import type { ComponentProps, FunctionComponent, ReactNode } from 'react';

import { tasty, type TastyFunctionComponent } from '../src/index';

const Small = tasty({ as: 'span', variants: { plain: {}, strong: {} } });
const Large = tasty({ as: 'h2', modProps: { tone: ['light', 'dark'] } });
const Wide = tasty(Large, { styles: { width: '100%' } });
const Wider = tasty(Wide, { styles: { padding: '2x' } });

// Each list goes through the types of `map()`.
export const texts = [Small, Large].map((Text) => <Text key="a">a</Text>);
export const titles = [Large, Wide, Wider].map((Title, index) => (
  <Title key={index} tone="dark" />
));
export const list: (typeof Large)[] = [Large, Wide, Wider];

interface TitleProps {
  tone?: 'light' | 'dark';
  children?: ReactNode;
}
export const Title: TastyFunctionComponent<TitleProps> = Wide;
export const ReactTitle: FunctionComponent<TitleProps> = Wide;
export const render: (props: ComponentProps<typeof Wide>) => ReactNode = Wide;

const Panel = Object.assign(tasty({ as: 'section' }), { Header: Large });
export const panel = (
  <Panel>
    <Panel.Header tone="light">Title</Panel.Header>
  </Panel>
);
