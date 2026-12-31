// The `theme`, `className` and `style` options of an element.
import { tasty } from '../src/index';

tasty({ theme: 'dark', styles: { fill: { 'theme=dark': '#black' } } });
tasty({ className: 'lib-card', style: { touchAction: 'none' } });

// @ts-expect-error a class name is a string
tasty({ className: ['lib-card'] });
// @ts-expect-error an inline style is an object
tasty({ style: 'opacity: 0.5' });

// A component has only the sub-elements that it defines.
const Card = tasty({ as: 'section' });
const Wide = tasty(Card, { styles: { width: '100%' } });
const Dialog = tasty(Card, { elements: { Title: 'h2' } });

export const parts = (
  <Dialog>
    <Dialog.Title>Title</Dialog.Title>
    {/* @ts-expect-error `Card` has no `elements`. */}
    <Card.Title />
    {/* @ts-expect-error An extension gets none either. */}
    <Wide.Title />
    {/* @ts-expect-error It is `Title`. */}
    <Dialog.Titel />
  </Dialog>
);

// The names can come from elsewhere.
declare const elements: Record<string, 'div'>;
const Any = tasty({ elements });
const AnyToo = tasty(Card, { elements });
export const any = [<Any.Part key="a" />, <AnyToo.Part key="b" />];
