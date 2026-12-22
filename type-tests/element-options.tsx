// The `theme`, `className` and `style` options of an element.
import { tasty } from '../src/index';

tasty({ theme: 'dark', styles: { fill: { 'theme=dark': '#black' } } });
tasty({ className: 'lib-card', style: { touchAction: 'none' } });

// @ts-expect-error a class name is a string
tasty({ className: ['lib-card'] });
// @ts-expect-error an inline style is an object
tasty({ style: 'opacity: 0.5' });
