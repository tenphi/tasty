/** What `tasty()` gives to React: a function, its sub-elements and its `ref`. */

import { render } from '@testing-library/react';
import { Component, createRef, forwardRef, memo } from 'react';
import type { ElementType, ReactNode, Ref } from 'react';

import { configure, resetConfig } from '@tastyle/core/src/config';
import {
  disableDevWarnings,
  enableDevWarnings,
} from '@tastyle/core/src/test/dev-env';
import { tasty } from './tasty';

interface FieldProps {
  className?: string;
  children?: ReactNode;
  ref?: Ref<HTMLInputElement>;
}

function Field({ className, ref }: FieldProps) {
  return <input className={className} ref={ref} />;
}

const ForwardField = forwardRef<HTMLInputElement, FieldProps>(
  function ForwardField({ className }, ref) {
    return <input className={className} ref={ref} />;
  },
);

class ClassField extends Component<{ className?: string }> {
  focus() {
    return 'focused';
  }

  render() {
    return <input className={this.props.className} />;
  }
}

const Card = tasty({
  as: 'section',
  styles: { padding: '1x' },
  elements: { Title: 'h2' },
});
const Extended = tasty(Card, { styles: { margin: '1x' } });

afterEach(() => {
  resetConfig();
  disableDevWarnings();
});

describe('the component', () => {
  it.each([
    ['TastyComponent(section)', Card],
    ['TastyWrappedComponent(TastyComponent(section))', Extended],
    ['SubElement(Title)', Card.Title],
    ['TastyComponent(TastyComponent(section))', tasty({ as: Card })],
    ['TastyComponent(Field)', tasty({ as: Field })],
    ['TastyWrappedComponent(Field)', tasty(() => null, { as: Field })],
  ])('is a function that React calls %s', (name, Tested) => {
    expect(Tested).toBeTypeOf('function');
    expect(Tested.displayName).toBe(name);
    // To Fast Refresh, a function with another name is no component.
    expect(Tested.name).toMatch(/^[A-Z]/);
  });

  it('has the same name in the stack traces of development', () => {
    enableDevWarnings();
    const Panel = tasty({ qa: 'Panel', elements: { Title: 'h2' } });

    for (const Tested of [Panel, Panel.Title, tasty(Panel, {})]) {
      expect(Tested.name).toBe((Tested as typeof Panel).displayName);
    }
  });

  it('can have sub-elements that a function has properties for', () => {
    const Field = tasty({ elements: { name: 'b', length: 'i' } });
    const Extension = tasty(Field, { elements: { call: 'u' } });

    const { container } = render(
      <Extension>
        <Extension.name />
        <Extension.length />
        <Extension.call />
      </Extension>,
    );

    expect(Extension.name).toBe(Field.name);
    expect(container.firstElementChild?.innerHTML).toBe(
      '<b data-element="name"></b><i data-element="length"></i><u data-element="call"></u>',
    );
  });
});

describe('the ref of a tasty() component', () => {
  it.each<[string, ElementType, string]>([
    ['a base component', Card, 'SECTION'],
    ['an extension', Extended, 'SECTION'],
    ['an extension of an extension', tasty(Extended, {}), 'SECTION'],
    ['an extension with its own tag', tasty(Card, { as: 'nav' }), 'NAV'],
    ['a sub-element', Card.Title, 'H2'],
    ['a sub-element that an extension keeps', Extended.Title, 'H2'],
    ['`as` with a function component', tasty({ as: Field }), 'INPUT'],
    ['`as` with forwardRef()', tasty({ as: ForwardField }), 'INPUT'],
    ['a wrapped function component', tasty(Field, {}), 'INPUT'],
    ['a wrapped forwardRef()', tasty(ForwardField, {}), 'INPUT'],
    ['a wrapped memo()', tasty(memo(Field), {}), 'INPUT'],
    ['a wrapped memo(forwardRef())', tasty(memo(ForwardField), {}), 'INPUT'],
    ['memo() around it', memo(Card), 'SECTION'],
  ])('gives the DOM node of %s', (_, Tested, tag) => {
    const ref = createRef<HTMLElement>();
    const { rerender, unmount } = render(<Tested ref={ref} />);
    const node = ref.current;

    expect(node?.tagName).toBe(tag);

    rerender(<Tested ref={ref} title="Changed" />);
    expect(ref.current).toBe(node);

    unmount();
    expect(ref.current).toBeNull();
  });

  it('gives the DOM node of the `as` on an instance', () => {
    const ref = createRef<HTMLElement>();
    const { rerender } = render(<Card ref={ref} as="article" />);
    expect(ref.current?.tagName).toBe('ARTICLE');

    rerender(<Card ref={ref} as={ForwardField} />);
    expect(ref.current?.tagName).toBe('INPUT');
  });

  it.each([
    ['wrapped', tasty(ClassField, {})],
    ['in `as`', tasty({ as: ClassField })],
  ])('gives the instance of a class component %s', (_, Tested) => {
    const ref = createRef<ClassField>();
    render(<Tested ref={ref as never} />);

    expect(ref.current).toBeInstanceOf(ClassField);
    expect(ref.current?.focus()).toBe('focused');
  });

  it.each<[string, ElementType]>([
    ['a base component', Card],
    ['an extension', Extended],
    ['a sub-element', Card.Title],
  ])('runs a callback and its cleanup once on %s', (_, Tested) => {
    const calls: (Element | string | null)[] = [];
    const ref = (node: Element | null) => {
      calls.push(node);
      return () => {
        calls.push('cleanup');
      };
    };
    const { container, rerender, unmount } = render(<Tested ref={ref} />);
    const node = container.firstElementChild;

    rerender(<Tested ref={ref} title="Changed" />);
    expect(calls).toEqual([node]);

    unmount();
    expect(calls).toEqual([node, 'cleanup']);
  });

  it('is not an option: all instances would share it', () => {
    const ref = createRef<never>();
    const Tagged = tasty({ ref });
    const Wrapped = tasty(Card, { ref });

    render(
      <>
        <Tagged />
        <Wrapped />
      </>,
    );

    expect(ref.current).toBeNull();
  });

  it('is not a prop of a wrapped component when nothing sets it', () => {
    const seen: string[][] = [];
    function Spy(props: object) {
      seen.push(Object.keys(props));
      return null;
    }
    const Wrapped = tasty(Spy, {});
    const Tagged = tasty({ as: Spy });

    render(
      <>
        <Wrapped />
        <Tagged />
      </>,
    );

    expect(seen).toHaveLength(2);
    for (const keys of seen) expect(keys).not.toContain('ref');
  });
});

describe('the ref and prop handlers', () => {
  it.each<[string, (props: Record<string, unknown>) => object]>([
    ['passes the rest of the props on', ({ glaze: _, ...rest }) => rest],
    ['builds new props', ({ children }) => ({ children })],
  ])('keeps the ref when a handler %s', (_, glaze) => {
    configure({ propHandlers: { glaze } });
    const Box = tasty({ as: 'aside' });
    const ref = createRef<HTMLElement>();

    render(<Box glaze ref={ref} />);

    expect(ref.current?.tagName).toBe('ASIDE');
  });

  it('lets a handler set another ref', () => {
    const own = createRef<HTMLElement>();
    configure({
      propHandlers: {
        glaze: ({ glaze: _, ...rest }) => ({ ...rest, ref: own }),
      },
    });
    const Box = tasty({ as: 'aside' });
    const ref = createRef<HTMLElement>();

    render(<Box glaze ref={ref} />);

    expect(own.current?.tagName).toBe('ASIDE');
    expect(ref.current).toBeNull();
  });
});
