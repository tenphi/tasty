import { cleanup, render } from '@testing-library/react';

import { resetConfig } from '@tastyle/core/src/config';
import { destroy } from '@tastyle/core/src/injector';
import { tasty } from './tasty';

interface PanelProps {
  position: 'top-right' | 'bottom-left';
  color: 'brand' | 'muted';
  width: number;
  className?: string;
}

function Panel({ position, color, width, className }: PanelProps) {
  return (
    <div
      className={className}
      data-position={position}
      data-color={color}
      data-width={width}
    />
  );
}

describe('wrapped component prop forwarding', () => {
  beforeEach(() => resetConfig());
  afterEach(() => {
    cleanup();
    destroy();
    resetConfig();
  });

  it('forwards component props while applying the same CSS property through styles', () => {
    const Sidebar = tasty({ as: Panel, styles: { position: 'relative' } });
    const { container, rerender } = render(
      <Sidebar position="top-right" color="brand" width={42} />,
    );
    const element = container.firstElementChild as HTMLDivElement;

    expect(element.dataset.position).toBe('top-right');
    expect(element.dataset.color).toBe('brand');
    expect(element.dataset.width).toBe('42');
    expect(getComputedStyle(element).position).toBe('relative');

    rerender(<Sidebar position="bottom-left" color="muted" width={24} />);
    expect(element.dataset.position).toBe('bottom-left');
    expect(element.dataset.color).toBe('muted');
    expect(element.dataset.width).toBe('24');
    expect(getComputedStyle(element).position).toBe('relative');
  });

  it('consumes an explicitly claimed style prop and forwards the other component props', () => {
    const StyledPanel = tasty({ as: Panel, styleProps: ['position'] });
    const { container } = render(
      <StyledPanel position="absolute" color="brand" width={42} />,
    );
    const element = container.firstElementChild as HTMLDivElement;

    expect(element.hasAttribute('data-position')).toBe(false);
    expect(element.dataset.color).toBe('brand');
    expect(element.dataset.width).toBe('42');
    expect(getComputedStyle(element).position).toBe('absolute');
  });

  it('continues to consume always-available base style props', () => {
    function DisplayOwner({
      display,
      className,
    }: {
      display: string;
      className?: string;
    }) {
      return <div className={className} data-display={display} />;
    }
    const Styled = tasty({ as: DisplayOwner });
    const { container } = render(<Styled display="flex" />);
    const element = container.firstElementChild as HTMLDivElement;

    expect(element.hasAttribute('data-display')).toBe(false);
    expect(getComputedStyle(element).display).toBe('flex');
  });
});

it('keeps the tokens of an element when its style is a function', () => {
  type Style = Record<string, string>;
  function AriaButton({ style }: { style?: (state: object) => Style }) {
    return <button style={style?.({})} />;
  }
  const Button = tasty({ as: AriaButton, tokens: { $gap: '4px' } });
  // The type of `style` has no function, as in React's own elements.
  const style = (() => ({ color: 'red' })) as unknown as Style;
  const { container } = render(<Button style={style} />);

  expect(container.firstElementChild!.getAttribute('style')).toBe(
    '--gap: 4px; color: red;',
  );
});

describe('a className that is a function', () => {
  type ClassName = (state: {
    isPressed: boolean;
    defaultClassName: string;
  }) => string | undefined;

  /** What it got, and what it made of it, as React Aria Components do. */
  const received: unknown[] = [];
  function AriaButton({
    className,
    isPressed = false,
  }: {
    className?: string | ClassName;
    isPressed?: boolean;
  }) {
    received.push(className);
    const defaultClassName = 'aria-Button';
    const own =
      typeof className === 'function'
        ? className({ isPressed, defaultClassName })
        : className;
    return <button className={own ?? defaultClassName} />;
  }

  const byState: ClassName = ({ isPressed }) => (isPressed ? 'down' : 'up');
  const nothing: ClassName = () => undefined;
  const styles = { padding: '2x' };

  /** The class names, with the generated one at the end as `*`. */
  function classNames(element: Element | null) {
    return element!.className.replace(/\bt[0-9a-z]+$/, '*');
  }

  beforeEach(() => {
    received.length = 0;
  });
  afterEach(() => {
    cleanup();
    destroy();
    resetConfig();
  });

  it('is called with the state, and gets the generated class', () => {
    const Button = tasty({ as: AriaButton, styles });
    const { container, rerender } = render(<Button className={byState} />);
    const element = container.firstElementChild!;

    expect(classNames(element)).toBe('up *');
    expect(getComputedStyle(element).padding).toBe('16px');

    rerender(<Button className={byState} isPressed />);
    expect(classNames(element)).toBe('down *');

    rerender(
      <Button className={(state) => `${state.defaultClassName} mine`} />,
    );
    expect(classNames(element)).toBe('aria-Button mine *');

    rerender(<Button className={nothing} />);
    expect(classNames(element)).toBe('*');

    rerender(<Button className="mine" />);
    expect(classNames(element)).toBe('mine *');
    expect(getComputedStyle(element).padding).toBe('16px');
  });

  it.each<[string, string | ClassName, string | ClassName | undefined, string]>(
    [
      ['a text', 'lib', byState, 'lib up *'],
      ['a text, and nothing', 'lib', nothing, 'lib *'],
      ['a function, and a text', byState, 'mine', 'up mine *'],
      ['a function, and no class', byState, undefined, 'up *'],
      ['a function, and another', byState, () => 'mine', 'up mine *'],
    ],
  )('joins an option that is %s', (_name, option, className, expected) => {
    const Button = tasty({ as: AriaButton, className: option, styles });
    const { container } = render(<Button className={className} />);
    expect(classNames(container.firstElementChild)).toBe(expected);
  });

  it('goes through a chain of extensions', () => {
    const Base = tasty({ as: AriaButton, className: 'one', styles });
    const Middle = tasty(Base, { className: byState });
    const Button = tasty(Middle, { className: 'three' });

    const { container } = render(<Button className={() => 'four'} isPressed />);
    expect(classNames(container.firstElementChild)).toBe(
      'one down three four *',
    );
  });

  it('stays the same function when there is nothing to add', () => {
    const Button = tasty(tasty({ as: AriaButton }), {});
    const { container } = render(<Button className={nothing} />);

    expect(new Set(received)).toEqual(new Set([nothing]));
    expect(classNames(container.firstElementChild)).toBe('aria-Button');
  });

  it('is a mistake on a tag, which React reports', () => {
    const error = vi.spyOn(console, 'error').mockReturnValue(undefined);
    const Card = tasty({ as: 'section', styles });
    const { container } = render(
      <Card {...({ className: byState } as object)} />,
    );

    expect(container.innerHTML).toBe('<section></section>');
    expect(error.mock.calls[0]?.join(' ')).toContain('Invalid value for prop');
    error.mockRestore();
  });
});
