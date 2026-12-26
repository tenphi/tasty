// `defineHandler()` types the props from the names, and its result, like a
// built-in handler, is a definition, a function to call, and a list of names.
import { configure, defineHandler, styleHandlers } from '../src/index';

// Exported: a library's declaration file has to be able to spell the type.
export const stack = defineHandler(
  ['stack', 'stackGap'],
  ({ stack, stackGap, display }) =>
    stack && display === 'grid' ? { 'row-gap': String(stackGap) } : undefined,
  { reads: ['display'] },
);

stack({ stack: true, stackGap: 2, display: 'grid' });
// @ts-expect-error It handles and reads no `flow`.
stack({ flow: 'row' });

const handled: readonly ['stack', 'stackGap'] = stack.handles;
const read: readonly ['display'] = stack.reads;

// @ts-expect-error `stackgap` is not one of the names.
defineHandler(['stack', 'stackGap'], ({ stackgap }) => undefined);

configure({
  handlers: {
    stack,
    elevation: ({ elevation }) => ({ 'z-index': String(elevation) }),
    // @ts-expect-error `defineHandler()` lists the names.
    single: ['single', ({ single }) => ({ order: String(single) })],
    // Take over every name of a built-in handler and pass the rest on to it.
    fill: defineHandler(styleHandlers.fill.handles, (props) =>
      props.fill === 'glass'
        ? { 'backdrop-filter': 'blur(8px)' }
        : styleHandlers.fill(props),
    ),
    gap: styleHandlers.gap,
  },
});

export { handled, read };
