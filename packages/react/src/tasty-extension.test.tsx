/**
 * The extension form, `tasty(Base, options)`: what its own options do, what it
 * keeps from the base, and that it does not re-run the style pipeline on every
 * render.
 */

import { render } from '@testing-library/react';

import type * as ComputeStylesModule from '@tastyle/core/src/compute-styles';
import { configure, resetConfig } from '@tastyle/core/src/config';
import { destroy, gc, getCSSText } from '@tastyle/core/src/injector';
import type { Styles } from '@tastyle/core/src/styles/types';
import { tasty } from './tasty';

const { pipeline } = vi.hoisted(() => ({ pipeline: { runs: 0 } }));

vi.mock('@tastyle/core/src/compute-styles', async (importOriginal) => {
  const actual = await importOriginal<typeof ComputeStylesModule>();
  return {
    ...actual,
    computeStylesWith: (
      ...args: Parameters<typeof actual.computeStylesWith>
    ) => {
      pipeline.runs++;
      return actual.computeStylesWith(...args);
    },
  };
});

afterEach(() => {
  destroy();
  resetConfig();
  pipeline.runs = 0;
});

const Base = tasty({
  styles: {
    display: 'block',
    color: { _: '#dark', isActive: '#purple' },
  },
  elements: { Title: 'h2' },
});

function rendered(element: Element | null): HTMLElement {
  return element as HTMLElement;
}

describe('extension options', () => {
  it('turns its styleProps into styles', () => {
    const Card = tasty(Base, { styleProps: ['padding'] as const });
    const { container } = render(<Card padding="3x" />);
    const el = rendered(container.firstElementChild);

    expect(el.hasAttribute('padding')).toBe(false);
    expect(getComputedStyle(el).paddingTop).toBe('24px');
  });

  it('gives a default to a prop of another component as is', () => {
    const Chart = ({ display }: { display?: string }) => <i>{display}</i>;
    const Bars = tasty(tasty(Chart, { display: 'bars' }), {});
    const { container } = render(<Bars />);

    expect(container.innerHTML).toBe('<i>bars</i>');
  });

  it('turns a default for its own mod or token prop into one over another component', () => {
    const Link = (props: { mods?: object; tokens?: object }) => (
      <i>{JSON.stringify(props)}</i>
    );
    const NavLink = tasty(Link, {
      modProps: ['isActive'] as const,
      tokenProps: ['gap'] as const,
      isActive: true,
      gap: '2x',
    });
    const { container } = render(<NavLink />);

    expect(JSON.parse(container.textContent!)).toEqual({
      mods: { isActive: true },
      tokens: { $gap: '2x' },
    });
  });

  it('reads the style props of a configuration that comes after it', () => {
    const Card = tasty(tasty({}), { width: '10px' });
    configure({ baseStyleProps: ['width'] });
    const { container } = render(<Card styles={{ width: '20px' }} />);

    expect(getComputedStyle(container.firstElementChild!).width).toBe('20px');
  });

  it('turns its modProps into mods instead of DOM attributes', () => {
    const Card = tasty(Base, { modProps: ['isActive'] as const });
    const { container } = render(<Card isActive />);
    const el = rendered(container.firstElementChild);

    expect(el.hasAttribute('isactive')).toBe(false);
    expect(el.hasAttribute('data-is-active')).toBe(true);
  });

  it('keeps instance mods next to its modProps', () => {
    const Card = tasty(Base, { modProps: ['isActive'] as const });
    const { container } = render(<Card isActive mods={{ open: true }} />);
    const el = rendered(container.firstElementChild);

    expect(el.hasAttribute('data-is-active')).toBe(true);
    expect(el.hasAttribute('data-open')).toBe(true);
  });

  it('turns its tokenProps into tokens', () => {
    const Card = tasty(Base, {
      tokenProps: ['progress', 'accentColor'] as const,
      tokens: { $size: '4px' },
    });
    const { container } = render(<Card progress={0.5} accentColor="#purple" />);
    const el = rendered(container.firstElementChild);

    expect(el.hasAttribute('progress')).toBe(false);
    expect(el.style.getPropertyValue('--progress')).toBe('0.5');
    expect(el.style.getPropertyValue('--accent-color')).toBe(
      'var(--purple-color)',
    );
    expect(el.style.getPropertyValue('--size')).toBe('4px');
  });

  it("merges its mods and tokens under the instance's, key by key", () => {
    const Card = tasty(Base, {
      tokens: { $bg: 'red', $fg: 'blue' },
      mods: { primary: true, open: false },
    });
    const { container } = render(
      <Card tokens={{ $bg: 'green' }} mods={{ open: true }} />,
    );
    const el = rendered(container.firstElementChild);

    expect(el.hasAttribute('data-primary')).toBe(true);
    expect(el.hasAttribute('data-open')).toBe(true);
    expect(el.style.getPropertyValue('--bg')).toBe('green');
    expect(el.style.getPropertyValue('--fg')).toBe('blue');
  });

  it('keeps its mods and tokens when a wrapper forwards undefined ones', () => {
    const Card = tasty(Base, {
      tokens: { $bg: 'red' },
      mods: { primary: true },
    });
    const { container } = render(<Card tokens={undefined} mods={undefined} />);
    const el = rendered(container.firstElementChild);

    expect(el.hasAttribute('data-primary')).toBe(true);
    expect(el.style.getPropertyValue('--bg')).toBe('red');
  });

  it('puts its modProps and tokenProps over the merged maps', () => {
    const Card = tasty(Base, {
      mods: { isActive: false, primary: true },
      tokens: { $progress: '0' },
      modProps: ['isActive'] as const,
      tokenProps: ['progress'] as const,
    });
    const { container } = render(
      <Card isActive progress={0.5} tokens={{ $progress: '0.2' }} />,
    );
    const el = rendered(container.firstElementChild);

    expect(el.hasAttribute('data-is-active')).toBe(true);
    expect(el.hasAttribute('data-primary')).toBe(true);
    expect(el.style.getPropertyValue('--progress')).toBe('0.5');
  });

  it('keeps an option key that a forwarded prop or map leaves undefined', () => {
    const Card = tasty(Base, {
      mods: { isActive: true, primary: true },
      tokens: { $progress: '0.1', $size: '4px' },
      modProps: ['isActive'] as const,
      tokenProps: ['progress'] as const,
    });
    const { container } = render(
      <Card
        isActive={undefined}
        progress={undefined}
        mods={{ primary: undefined }}
        tokens={{ $size: undefined }}
      />,
    );
    const el = rendered(container.firstElementChild);

    expect(el.hasAttribute('data-is-active')).toBe(true);
    expect(el.hasAttribute('data-primary')).toBe(true);
    expect(el.style.getPropertyValue('--progress')).toBe('0.1');
    expect(el.style.getPropertyValue('--size')).toBe('4px');
  });

  it('clears an option key with null or false', () => {
    const Card = tasty(Base, {
      mods: { isActive: true, primary: true },
      tokens: { $progress: '0.1', $size: '4px' },
      modProps: ['isActive'] as const,
      tokenProps: ['progress'] as const,
    });
    const { container } = render(
      <Card
        isActive={false}
        progress={null}
        mods={{ primary: null }}
        tokens={{ $size: false }}
      />,
    );
    const el = rendered(container.firstElementChild);

    expect(el.hasAttribute('data-is-active')).toBe(false);
    expect(el.hasAttribute('data-primary')).toBe(false);
    expect(el.style.getPropertyValue('--progress')).toBe('');
    expect(el.style.getPropertyValue('--size')).toBe('');
  });

  it('passes its theme on as the base theme, kept under an undefined one', () => {
    const Card = tasty(Base, { theme: 'dark' });
    const { container, rerender } = render(<Card />);
    const el = () => rendered(container.firstElementChild);

    expect(el().getAttribute('data-theme')).toBe('dark');

    rerender(<Card theme="light" />);
    expect(el().getAttribute('data-theme')).toBe('light');

    rerender(<Card theme={undefined} />);
    expect(el().getAttribute('data-theme')).toBe('dark');
  });

  it('keeps its other options under undefined instance props', () => {
    const Card = tasty(Base, { qa: 'card', role: 'region' });
    const { container, rerender } = render(
      <Card qa={undefined} role={undefined} />,
    );
    const el = () => rendered(container.firstElementChild);

    expect(el().getAttribute('data-qa')).toBe('card');
    expect(el().getAttribute('role')).toBe('region');

    rerender(<Card qa="other" role="group" />);
    expect(el().getAttribute('data-qa')).toBe('other');
    expect(el().getAttribute('role')).toBe('group');

    // `null` still clears an option.
    rerender(<Card {...({ role: null } as object)} />);
    expect(el().getAttribute('data-qa')).toBe('card');
    expect(el().hasAttribute('role')).toBe(false);
  });

  it("joins its className and layers its style under the instance's", () => {
    const Card = tasty(Base, {
      className: 'lib-card',
      style: { opacity: 0.5, touchAction: 'none' },
    });
    const { container, rerender } = render(
      <Card className="from-instance" style={{ opacity: 0.4 }} />,
    );
    const el = () => rendered(container.firstElementChild);

    expect(el().className.split(' ').slice(0, 2)).toEqual([
      'lib-card',
      'from-instance',
    ]);
    expect(el().style.opacity).toBe('0.4');
    expect(el().style.touchAction).toBe('none');

    rerender(<Card className={undefined} style={undefined} />);
    expect(el().classList.contains('lib-card')).toBe(true);
    expect(el().style.opacity).toBe('0.5');
  });

  it('lets a style function from the instance replace the option', () => {
    // react-aria-components take a render function.
    type Style = Record<string, string>;
    function Rac({
      style,
    }: {
      styles?: Styles;
      style?: Style | ((state: { isHovered: boolean }) => Style);
    }) {
      const state = { isHovered: false };
      return <div style={typeof style === 'function' ? style(state) : style} />;
    }

    const Card = tasty(Rac, { style: { opacity: '0.5' } });
    const { container } = render(<Card style={() => ({ color: 'red' })} />);
    const el = rendered(container.firstElementChild);

    expect(el.style.color).toBe('red');
    expect(el.style.opacity).toBe('');
  });

  it('applies its variants, with a default variant', () => {
    const Card = tasty(Base, {
      styles: { padding: '1x' },
      variants: { roomy: { padding: '4x' }, tight: { padding: '0' } },
      variant: 'roomy',
    });
    const { container, rerender } = render(<Card />);
    const el = () => rendered(container.firstElementChild);

    expect(getComputedStyle(el()).paddingTop).toBe('32px');
    expect(el().hasAttribute('variant')).toBe(false);

    rerender(<Card variant="tight" />);
    expect(getComputedStyle(el()).paddingTop).toBe('0px');
    // Base styles still apply under the variant.
    expect(getComputedStyle(el()).display).toBe('block');
  });

  it("still selects the base's own variants", () => {
    const Button = tasty({
      variants: { default: { padding: '1x' }, large: { padding: '4x' } },
    });
    const Primary = tasty(Button, { styles: { color: '#purple' } });
    const { container } = render(<Primary variant="large" />);

    expect(
      getComputedStyle(rendered(container.firstElementChild)).paddingTop,
    ).toBe('32px');
  });

  it("selects its own variants or the ones of the component in the base's `as`", () => {
    const Lib = ({
      variant = 'text',
      className,
    }: {
      variant?: 'text' | 'contained';
      className?: string;
    }) => <b className={className}>{variant}</b>;
    const Button = tasty({ as: Lib, styles: { padding: '1x' } });
    const Wide = tasty(Button, { variants: { roomy: { padding: '4x' } } });
    const { container, rerender } = render(<Wide variant="contained" />);
    const el = () => rendered(container.firstElementChild);

    expect(el().textContent).toBe('contained');
    expect(getComputedStyle(el()).paddingTop).toBe('8px');

    rerender(<Wide variant="roomy" />);
    expect(el().textContent).toBe('text');
    expect(getComputedStyle(el()).paddingTop).toBe('32px');
  });

  it("adds its elements and keeps the base's", () => {
    const Card = tasty(Base, { elements: { Icon: 'span' } });

    expect(Card.Title).toBe(Base.Title);

    const { container } = render(
      <Card>
        <Card.Title>Title</Card.Title>
        <Card.Icon />
      </Card>,
    );

    expect(container.querySelector('h2[data-element="Title"]')).not.toBeNull();
    expect(container.querySelector('span[data-element="Icon"]')).not.toBeNull();
  });
});

describe('default variant', () => {
  const Button = tasty({
    styles: { display: 'block' },
    variants: {
      primary: { padding: '1x' },
      secondary: { padding: '2x' },
    },
    variant: 'primary',
  });

  it('applies when the variant prop is omitted', () => {
    const { container } = render(<Button />);
    const el = rendered(container.firstElementChild);

    expect(getComputedStyle(el).paddingTop).toBe('8px');
    expect(el.hasAttribute('variant')).toBe(false);
  });

  it('gives way to the prop, and stands in for an unknown one', () => {
    const { container, rerender } = render(<Button variant="secondary" />);
    const el = () => rendered(container.firstElementChild);

    expect(getComputedStyle(el()).paddingTop).toBe('16px');

    rerender(<Button variant={'unknown' as 'primary'} />);
    expect(getComputedStyle(el()).paddingTop).toBe('8px');
  });

  it('passes no styles on when neither it nor the variant has any', () => {
    const Wrapped = ({ styles = { padding: '3x' } }: { styles?: Styles }) => (
      <Base styles={styles} />
    );
    const Card = tasty(Wrapped, { variants: { wide: { padding: '4x' } } });
    const { container, rerender } = render(<Card />);
    const el = () => rendered(container.firstElementChild);

    expect(getComputedStyle(el()).paddingTop).toBe('24px');

    rerender(<Card variant="wide" />);
    expect(getComputedStyle(el()).paddingTop).toBe('32px');
  });
});

describe('render cost', () => {
  it('computes an extension once across re-renders', () => {
    const Card = tasty(Base, { styles: { padding: '2x' } });
    const { rerender } = render(<Card />);
    const afterFirst = pipeline.runs;

    rerender(<Card />);
    rerender(<Card />);

    expect(afterFirst).toBeGreaterThan(0);
    expect(pipeline.runs).toBe(afterFirst);
  });

  it('computes stable instance styles once', () => {
    const STYLES: Styles = { margin: '1x' };
    const Card = tasty(Base, { styles: { padding: '2x' } });
    const { rerender } = render(<Card styles={STYLES} />);
    const afterFirst = pipeline.runs;

    rerender(<Card styles={STYLES} />);
    rerender(<Base styles={STYLES} />);
    rerender(<Base styles={STYLES} />);

    // One more run for `Base` with the same object over different defaults.
    expect(pipeline.runs).toBe(afterFirst + 1);
  });

  it('applies new instance styles on every render', () => {
    const Card = tasty(Base, { styles: { padding: '2x' } });
    const { container, rerender } = render(<Card styles={{ margin: '1x' }} />);
    const el = () => rendered(container.firstElementChild);

    expect(getComputedStyle(el()).marginTop).toBe('8px');

    rerender(<Card styles={{ margin: '3x' }} />);
    expect(getComputedStyle(el()).marginTop).toBe('24px');
    expect(getComputedStyle(el()).paddingTop).toBe('16px');
  });

  it.each([
    ['factory styles', () => tasty({ styles: { padding: '2x' } })],
    ['an extension', () => tasty(Base, { styles: { padding: '2x' } })],
  ])(
    're-injects the cached styles of %s after gc() collected them',
    (_, create) => {
      configure({ gc: { grace: 0 } });
      const Card = create();

      const first = render(<Card />);
      const classes = first.container.firstElementChild!.className.split(' ');
      first.unmount();
      gc({ force: true });
      for (const name of classes) expect(getCSSText()).not.toContain(name);

      const second = render(<Card />);
      const el = rendered(second.container.firstElementChild);

      expect(el.className.split(' ')).toEqual(classes);
      for (const name of classes) expect(getCSSText()).toContain(name);
      expect(getComputedStyle(el).paddingTop).toBe('16px');
    },
  );

  it('counts a render with cached styles, so that gc() runs by itself', () => {
    // The collection waits until the page is idle.
    const whenIdle = vi.spyOn(window, 'requestIdleCallback');
    whenIdle.mockReturnValue(1);
    onTestFinished(() => whenIdle.mockRestore());
    configure({ gc: { touchInterval: 4, capacity: 0, grace: 0 } });
    const Card = tasty({ styles: { padding: '2x' } });
    const Gone = tasty({ styles: { margin: '3x' } });

    const { rerender } = render([<Card key="card" />, <Gone key="gone" />]);
    rerender([<Card key="card" />]);
    expect(getCSSText()).toContain('margin: 24px');

    rerender([<Card key="card" />]);
    expect(whenIdle).toHaveBeenCalledOnce();
    whenIdle.mock.calls[0][0]({ didTimeout: false, timeRemaining: () => 50 });
    expect(getCSSText()).not.toContain('margin: 24px');
  });
});
