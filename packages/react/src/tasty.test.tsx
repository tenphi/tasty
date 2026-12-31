import { cleanup, getByTestId, render } from '@testing-library/react';
import { act, forwardRef } from 'react';
import type { ReactNode } from 'react';

import { configure, resetConfig } from '@tastyle/core/src/config';
import { useGlobalStyles } from './hooks';
import { getCSSText } from '@tastyle/core/src/injector';
import { CONTAINER_STYLES } from '@tastyle/core/src/styles/list';
import {
  disableDevWarnings,
  enableDevWarnings,
} from '@tastyle/core/src/test/dev-env';
import { tasty } from './tasty';

const BaseButton = tasty({ as: 'button' });

const Button = forwardRef<HTMLButtonElement, Record<string, any>>(
  function Button({ type, ...props }, ref) {
    return <BaseButton ref={ref} data-type={type} {...props} />;
  },
) as typeof BaseButton;

const Block = tasty({ as: 'div' });

const Space = tasty({
  as: 'div',
  styles: {
    display: 'flex',
    gap: true,
    flow: {
      _: 'row',
      vertical: 'column',
    },
    placeItems: {
      _: 'center stretch',
      vertical: 'stretch',
    },
  },
});

describe('tasty() API', () => {
  it('should handle color fallback syntax', () => {
    const Element = tasty({
      styles: {
        color: '(#placeholder, #dark-04)',
      },
    });

    const { container } = render(<Element />);

    expect(container).toMatchTastySnapshot();
  });

  it('should handle fill fallback syntax', () => {
    const Element = tasty({
      styles: {
        fill: '(#surface, #white)',
      },
    });

    const { container } = render(<Element />);

    expect(container).toMatchTastySnapshot();
  });

  it('should provide defaults and give ability to override', () => {
    const SButton = tasty(Button, { type: 'primary' });

    const { getByTestId, rerender } = render(
      <SButton qa="button" label="Button" />,
    );
    expect(getByTestId('button').dataset.type).toBe('primary');

    rerender(<SButton type="secondary" qa="button" label="Button" />);
    expect(getByTestId('button').dataset.type).toBe('secondary');

    // A wrapper forwarding an unset prop keeps the default.
    rerender(<SButton type={undefined} qa="button" label="Button" />);
    expect(getByTestId('button').dataset.type).toBe('primary');
  });

  it('keeps an option that an instance prop leaves undefined', () => {
    const Submit = tasty({ as: 'button', type: 'submit', title: 'Send' });

    function Field({ type }: { type?: 'submit' | 'button' }) {
      return <Submit type={type} />;
    }

    const { container, rerender } = render(<Field />);
    const el = () => container.firstElementChild!;

    expect(el().getAttribute('type')).toBe('submit');
    expect(el().getAttribute('title')).toBe('Send');

    rerender(<Field type="button" />);
    expect(el().getAttribute('type')).toBe('button');

    // `null` still clears it.
    rerender(<Submit {...({ title: null } as object)} />);
    expect(el().getAttribute('type')).toBe('submit');
    expect(el().hasAttribute('title')).toBe(false);
  });

  it('should pass styles from tasty', () => {
    const StyledBlock = tasty(Block, { styles: { color: '#clear.1' } });
    const { container } = render(<StyledBlock />);

    expect(container).toMatchTastySnapshot();
  });

  it.each(['#clear', '#clear.5', '#clear.$opacity'])(
    'renders %s as transparent regardless of local color tokens',
    (color) => {
      const Element = tasty({
        styles: {
          '#clear': 'rgb(255 0 0)',
          color,
          fill: color,
        },
      });
      const { container } = render(<Element />);
      const styles = getComputedStyle(container.firstElementChild!);

      expect(styles.color).toBe('rgba(0, 0, 0, 0)');
      expect(styles.backgroundColor).toBe('rgba(0, 0, 0, 0)');
    },
  );

  it('should support modifiers', () => {
    const StyledBlock = tasty(Block, {
      styles: { color: { _: '#dark', modified: '#purple' } },
    });
    const { container } = render(<StyledBlock mods={{ modified: true }} />);

    expect(container).toMatchTastySnapshot();
  });

  it('should support kebab-case modifiers', () => {
    const StyledBlock = tasty(Block, {
      styles: { color: { _: '#dark', 'somehow-modified': '#purple' } },
    });
    const { container } = render(
      <StyledBlock mods={{ 'somehow-modified': true }} />,
    );

    expect(container).toMatchTastySnapshot();
  });

  it('should support camelCase modifiers', () => {
    const StyledBlock = tasty(Block, {
      styles: { color: { _: '#dark', somehowModified: '#purple' } },
    });
    const { container } = render(
      <StyledBlock mods={{ somehowModified: true }} />,
    );

    expect(container).toMatchTastySnapshot();
  });

  it('should merge styles', () => {
    const Block = tasty({
      styles: {
        color: { _: '#dark', modified: '#purple' },
        fill: '#white',
      },
    });
    const StyledBlock = tasty(Block, {
      styles: { fill: '#black' },
    });
    const { container } = render(<StyledBlock />);

    expect(container).toMatchTastySnapshot();
  });

  it('should merge styles in custom prop', () => {
    const Block = tasty({});

    function BlockWithInput(props) {
      return <Block styles={props.inputStyles} />;
    }

    const StyledOnceBlock = tasty(BlockWithInput, {
      inputStyles: {
        color: { _: '#dark', modified: '#purple' },
        fill: '#white',
      },
    });

    const StyledTwiceBlock = tasty(StyledOnceBlock, {
      inputStyles: { fill: '#black' },
    });
    const { container } = render(<StyledTwiceBlock />);

    expect(container).toMatchTastySnapshot();
  });

  it('should be able to override styles', () => {
    const StyledBlock = tasty(Block, { styles: { color: '#clear.1' } });
    const { container } = render(
      <StyledBlock styles={{ color: '#black.1' }} />,
    );

    expect(container).toMatchTastySnapshot();
  });

  it('should ignore empty instance styles', () => {
    const StyledBlock = tasty({ styles: { color: '#black' } });
    const { container, rerender } = render(<StyledBlock />);
    const className = container.firstElementChild?.className;

    rerender(<StyledBlock styles={{}} />);

    expect(container.firstElementChild?.className).toBe(className);
  });

  it('should support variants', () => {
    const StyledBlock = tasty({
      styles: { color: '#clear' },
      variants: {
        custom: {
          color: '#black',
        },
      },
    });
    const { container } = render(<StyledBlock variant="custom" />);

    expect(container).toMatchTastySnapshot();
  });

  it('should leave `variant` to a component in `as` without `variants`', () => {
    const Lib = (props: { variant?: 'text' | 'contained' }) => (
      <b>{props.variant}</b>
    );
    const Plain = tasty({ as: Lib });
    const Contained = tasty({ as: Lib, variant: 'contained' });
    const Styled = tasty({ as: Lib, variants: { big: { padding: '4x' } } });
    const textOf = (element: ReactNode) =>
      render(element).container.textContent;

    expect(textOf(<Plain variant="contained" />)).toBe('contained');
    expect(textOf(<Contained />)).toBe('contained');
    expect(textOf(<Contained variant="text" />)).toBe('text');
    expect(textOf(<Styled variant="big" />)).toBe('');
    expect(render(<BaseButton variant="contained" />).container.innerHTML).toBe(
      '<button></button>',
    );
  });

  it('should fallback to default variant', () => {
    const StyledBlock = tasty({
      styles: { color: '#clear' },
      variants: {
        default: {
          color: '#white',
        },
        custom: {
          color: '#black',
        },
      },
    });
    const { container } = render(<StyledBlock />);

    expect(container).toMatchTastySnapshot();
  });

  it('should apply extend-mode base styles on top of variant', () => {
    const StyledBlock = tasty({
      styles: {
        padding: '2x',
        border: {
          'type=primary': '#clear',
        },
      },
      variants: {
        primary: {
          border: {
            _: '#white.2',
            pressed: '#primary-text',
            disabled: '#clear',
          },
          fill: {
            _: '#primary',
            hovered: '#primary-text',
          },
        },
        secondary: {
          border: {
            _: '#primary.15',
            pressed: '#primary.3',
          },
          fill: '#primary.10',
        },
      },
    });
    const { container: primary } = render(<StyledBlock variant="primary" />);
    const { container: secondary } = render(
      <StyledBlock variant="secondary" />,
    );

    expect(primary).toMatchTastySnapshot();
    expect(secondary).toMatchTastySnapshot();
  });

  it('should pass qa prop', () => {
    const StyledBlock = tasty({ qa: 'Field' });
    const { container } = render(<StyledBlock />);

    expect(getByTestId(container, 'Field', {})).toBeDefined();
  });

  it('should create element styles', () => {
    const Block = tasty({
      styles: { Element: { color: { _: '#dark', modified: '#purple' } } },
    });
    const { container } = render(<Block />);

    expect(container).toMatchTastySnapshot();
  });

  it('should merge element styles', () => {
    const Block = tasty({
      styles: {
        Element: {
          color: { _: '#dark', modified: '#purple' },
          fill: '#white',
        },
      },
    });
    const StyledBlock = tasty(Block, {
      styles: { Element: { fill: '#black' } },
    });
    const { container } = render(<StyledBlock />);

    expect(container).toMatchTastySnapshot();
  });

  it('should define style props', () => {
    const Block = tasty({
      styles: {
        border: '2bw',
      },
      styleProps: CONTAINER_STYLES,
    });

    const { container } = render(<Block border={true} />);

    expect(container).toMatchTastySnapshot();
  });

  it('should allow multiple wrapping', () => {
    const Block = tasty({
      styles: {
        position: 'relative',
        padding: '1x top',
        border: true,
      },
      styleProps: CONTAINER_STYLES,
    });
    const SecondBlock = tasty(Block, {
      styles: {
        border: false,
      },
    });
    const ThirdBlock = tasty(SecondBlock, {
      styles: {
        position: 'static',
        padding: '2x top',
        color: '#white',
        border: '#black',
      },
    });

    const { container } = render(<ThirdBlock display="flex" />);

    expect(container).toMatchTastySnapshot();
  });

  it('should allow nested modifiers', () => {
    const StyledBlock = tasty(Block, {
      styles: { color: { _: '#clear', ':not(:first-child)': '#black' } },
    });
    const { container } = render(<StyledBlock />);

    expect(container).toMatchTastySnapshot();
  });

  it('should optimize attribute selectors', () => {
    const StyledBlock = tasty(Block, {
      styles: {
        padding: {
          _: '1x top',
          'size=medium': '2x top',
          'size=large': '3x top',
        },
      },
    });
    const { container } = render(<StyledBlock />);

    expect(container).toMatchTastySnapshot();

    const StyledBlock2 = tasty(Block, {
      styles: {
        padding: {
          _: '1x top',
          'size=medium & selected': '2x top',
          'size=large': '3x top',
        },
      },
    });
    const { container: container2 } = render(<StyledBlock2 />);

    expect(container2).toMatchTastySnapshot();

    const StyledBlock3 = tasty(Block, {
      styles: {
        padding: {
          _: '1x top',
          'size=medium | selected': '2x top',
          'size=large & selected': '3x top',
        },
      },
    });
    const { container: container3 } = render(<StyledBlock3 />);

    expect(container3).toMatchTastySnapshot();
  });

  it('should support elements prop for sub-elements', () => {
    const ButtonElement = tasty({
      as: 'button',
      styles: {
        display: 'flex',
        Icon: { color: 'red' },
        Label: { fontWeight: 'bold' },
      },
      elements: {
        Icon: 'span',
        Label: { as: 'div', qa: 'ButtonLabel' },
      },
    });

    const { container } = render(
      <ButtonElement qa="button">
        <ButtonElement.Icon qa="icon">Icon</ButtonElement.Icon>
        <ButtonElement.Label>Label</ButtonElement.Label>
      </ButtonElement>,
    );

    const icon = getByTestId(container, 'icon');
    const label = getByTestId(container, 'ButtonLabel');

    // Check data-element attributes
    expect(icon.getAttribute('data-element')).toBe('Icon');
    expect(label.getAttribute('data-element')).toBe('Label');

    // Check correct tag names
    expect(icon.tagName).toBe('SPAN');
    expect(label.tagName).toBe('DIV');
  });

  it('should support mods in sub-elements', () => {
    const CardElement = tasty({
      elements: {
        Header: 'header',
      },
    });

    const { container } = render(
      <CardElement>
        <CardElement.Header qa="header" mods={{ active: true, size: 'large' }}>
          Header
        </CardElement.Header>
      </CardElement>,
    );

    const header = getByTestId(container, 'header');

    expect(header.getAttribute('data-active')).toBe('');
    expect(header.getAttribute('data-size')).toBe('large');
  });

  it('should support is* properties in sub-elements', () => {
    const FormElement = tasty({
      elements: {
        Input: 'input',
      },
    });

    const { container } = render(
      <FormElement>
        <FormElement.Input isDisabled qa="input" />
      </FormElement>,
    );

    const input = getByTestId(container, 'input') as HTMLInputElement;

    expect(input.disabled).toBe(true);
    expect(input.getAttribute('data-disabled')).toBe('');
  });

  it('should preserve explicit data attributes for sub-element is* props', () => {
    const FormElement = tasty({ elements: { Input: 'input' } });

    const { getByTestId } = render(
      <FormElement>
        <FormElement.Input isDisabled data-disabled="custom" qa="input" />
      </FormElement>,
    );

    const input = getByTestId('input') as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect(input).toHaveAttribute('data-disabled', 'custom');
  });

  it('maps isChecked on sub-elements', () => {
    const FormElement = tasty({ elements: { Input: 'input' } });

    const { getByTestId } = render(
      <FormElement.Input isChecked readOnly type="checkbox" qa="input" />,
    );

    const input = getByTestId('input') as HTMLInputElement;
    expect(input.checked).toBe(true);
    expect(input).toHaveAttribute('data-checked', '');
  });

  it('should preserve native boolean attributes on sub-elements', () => {
    const FormElement = tasty({ elements: { Input: 'input' } });

    const { getByTestId, rerender } = render(
      <FormElement>
        <FormElement.Input disabled checked hidden readOnly qa="input" />
      </FormElement>,
    );

    const input = getByTestId('input');
    expect(input).toHaveAttribute('disabled');
    expect(input).toHaveAttribute('checked');
    expect(input).toHaveAttribute('hidden');
    expect(input).toHaveAttribute('data-disabled', '');
    expect(input).toHaveAttribute('data-checked', '');
    expect(input).toHaveAttribute('data-hidden', '');

    rerender(
      <FormElement>
        <FormElement.Input disabled isDisabled={false} qa="input" />
      </FormElement>,
    );

    expect(input).not.toHaveAttribute('disabled');
    expect(input).not.toHaveAttribute('data-disabled');
  });

  it('should allow qa and qaVal override in sub-elements', () => {
    const Element = tasty({
      elements: {
        Item: { as: 'div', qa: 'default-item' },
      },
    });

    const { container } = render(
      <Element>
        <Element.Item qa="custom-item" qaVal={42}>
          Content
        </Element.Item>
      </Element>,
    );

    const item = getByTestId(container, 'custom-item');

    // qa prop should override default
    expect(item.getAttribute('data-qa')).toBe('custom-item');
    expect(item.getAttribute('data-qaval')).toBe('42');
  });

  it('should support tokens prop in sub-elements', () => {
    const Element = tasty({
      elements: {
        Box: 'div',
      },
    });

    const { container } = render(
      <Element>
        <Element.Box
          qa="box"
          tokens={{ $size: 16, '#accent': '#ff0000' }}
          style={{ padding: '10px' }}
        >
          Content
        </Element.Box>
      </Element>,
    );

    const box = getByTestId(container, 'box');
    const style = box.getAttribute('style');

    // Check token processing
    expect(style).toContain('--size: 16');
    expect(style).toContain('--accent-color:');
    // Check that explicit style prop is also applied
    expect(style).toContain('padding: 10px');
  });

  it('should map theme prop to data-theme attribute in sub-elements', () => {
    const Element = tasty({
      elements: {
        Title: 'h3',
      },
    });

    const { container, rerender } = render(
      <Element.Title qa="title" theme="dark">
        Title
      </Element.Title>,
    );

    const title = getByTestId(container, 'title');

    expect(title).toHaveAttribute('data-theme', 'dark');
    expect(title).not.toHaveAttribute('theme');

    rerender(<Element.Title qa="title">Title</Element.Title>);

    expect(title).not.toHaveAttribute('data-theme');
  });

  it('should let an explicit data-theme override theme in sub-elements', () => {
    const Element = tasty({
      elements: {
        Title: 'h3',
      },
    });

    const { container } = render(
      <Element.Title qa="title" theme="dark" data-theme="light">
        Title
      </Element.Title>,
    );

    expect(getByTestId(container, 'title')).toHaveAttribute(
      'data-theme',
      'light',
    );
  });

  it('should map theme prop to data-theme attribute', () => {
    const Element = tasty({ as: 'div' });

    const { container } = render(<Element theme="danger">Danger</Element>);

    expect(container.firstChild).toHaveAttribute('data-theme', 'danger');
  });

  it('should not emit data-theme when theme prop is omitted', () => {
    const Element = tasty({ as: 'div' });

    const { container } = render(<Element>No theme</Element>);

    expect(container.firstChild).not.toHaveAttribute('data-theme');
  });

  it('should map isChecked prop to checked + data-checked', () => {
    const Checkbox = tasty({ as: 'input' });

    const { container } = render(<Checkbox isChecked qa="cb" />);

    const input = getByTestId(container, 'cb') as HTMLInputElement;

    expect(input.checked).toBe(true);
    expect(input.getAttribute('data-checked')).toBe('');
  });

  it('should map isHidden prop to hidden + data-hidden', () => {
    const Element = tasty({ as: 'div' });

    const { container } = render(<Element isHidden qa="hidden" />);
    const element = getByTestId(container, 'hidden') as HTMLDivElement;

    expect(element.hidden).toBe(true);
    expect(element.getAttribute('data-hidden')).toBe('');
  });

  it('should mirror native boolean attributes to data attributes', () => {
    const Checkbox = tasty({ as: 'input' });

    const { getByTestId, rerender } = render(
      <Checkbox disabled checked hidden readOnly qa="input" />,
    );

    const input = getByTestId('input');
    expect(input).toHaveAttribute('data-disabled', '');
    expect(input).toHaveAttribute('data-checked', '');
    expect(input).toHaveAttribute('data-hidden', '');

    rerender(
      <Checkbox
        disabled
        checked
        hidden
        readOnly
        data-disabled="custom"
        data-checked="custom"
        data-hidden="custom"
        qa="input"
      />,
    );

    expect(input).toHaveAttribute('data-disabled', 'custom');
    expect(input).toHaveAttribute('data-checked', 'custom');
    expect(input).toHaveAttribute('data-hidden', 'custom');
  });

  describe('is* props on a component `as`', () => {
    interface ToggleProps {
      isDisabled?: boolean;
      isHidden?: boolean;
      isChecked?: boolean;
      disabled?: boolean;
      className?: string;
    }

    let received: Record<string, unknown> = {};

    // Records what it gets, as a React Aria component reads `isDisabled`.
    function Toggle(props: ToggleProps & Record<string, unknown>) {
      received = props;

      return (
        <button
          data-qa="toggle"
          disabled={props.isDisabled}
          data-disabled={props['data-disabled'] as string | undefined}
          data-checked={props['data-checked'] as string | undefined}
          data-hidden={props['data-hidden'] as string | undefined}
        />
      );
    }

    beforeEach(() => {
      received = {};
    });

    it('passes isDisabled, isHidden and isChecked on under both names', () => {
      const Styled = tasty({ as: Toggle, styles: { fill: '#purple' } });

      render(<Styled isDisabled isHidden isChecked />);

      expect(received).toMatchObject({
        isDisabled: true,
        isHidden: true,
        isChecked: true,
        disabled: true,
        hidden: true,
        checked: true,
        'data-disabled': '',
        'data-hidden': '',
        'data-checked': '',
      });
    });

    it('lets the component disable itself', () => {
      const Styled = tasty({ as: Toggle });

      const { getByTestId } = render(<Styled isDisabled />);

      const button = getByTestId('toggle') as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      expect(button).toHaveAttribute('data-disabled', '');
    });

    it('passes them on when the `as` prop renders a component', () => {
      const Styled = tasty({ styles: { fill: '#purple' } });

      render(<Styled as={Toggle} isDisabled />);

      expect(received).toMatchObject({
        isDisabled: true,
        disabled: true,
        'data-disabled': '',
      });
    });

    it('keeps working for a component that reads `disabled`, as older versions passed it', () => {
      // Written for Tasty 3.22 and older, which passed only `disabled`.
      function Mapped({ disabled, ...props }: ToggleProps) {
        return <Toggle {...props} isDisabled={disabled} />;
      }
      const Styled = tasty({ as: Mapped });

      const { getByTestId } = render(<Styled isDisabled />);

      const button = getByTestId('toggle') as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      expect(button).toHaveAttribute('data-disabled', '');
    });

    it('keeps `disabled` for a component that takes it', () => {
      const Styled = tasty({ as: Toggle });

      render(<Styled disabled />);

      expect(received).toMatchObject({ disabled: true, 'data-disabled': '' });
      expect(received).not.toHaveProperty('isDisabled');
    });

    it('lets isDisabled={false} win over `disabled`', () => {
      const Styled = tasty({ as: Toggle });

      render(<Styled disabled isDisabled={false} />);

      expect(received).toMatchObject({ disabled: false, isDisabled: false });
      expect(received).not.toHaveProperty('data-disabled');
    });

    it('lets an undefined isDisabled leave `disabled` in charge', () => {
      const Styled = tasty({ as: Toggle });

      render(<Styled disabled isDisabled={undefined} />);

      expect(received).toMatchObject({ disabled: true, 'data-disabled': '' });
    });

    it('keeps an explicit data attribute', () => {
      const Styled = tasty({ as: Toggle });

      render(<Styled isDisabled data-disabled="custom" />);

      expect(received).toMatchObject({
        isDisabled: true,
        'data-disabled': 'custom',
      });
    });

    it('still turns them into HTML attributes for a DOM tag `as`', () => {
      const Styled = tasty({ as: Toggle });

      const { container } = render(
        <Styled as="button" isDisabled qa="native" />,
      );

      const button = getByTestId(container, 'native') as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      expect(button).toHaveAttribute('data-disabled', '');
      expect(button).not.toHaveAttribute('isDisabled');
    });

    it('keeps `disabled` on a DOM tag when isDisabled is undefined', () => {
      const Button = tasty({ as: 'button' });

      const { container } = render(
        <Button disabled isDisabled={undefined} qa="native" />,
      );

      const button = getByTestId(container, 'native') as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      expect(button).toHaveAttribute('data-disabled', '');
    });
  });

  it('should merge user and generated class names without extra whitespace', () => {
    const Plain = tasty({});
    const Styled = tasty({ styles: { display: 'block' } });

    const plain = render(<Plain className="custom" />).container
      .firstElementChild!;
    const styled = render(<Styled className="custom" />).container
      .firstElementChild!;

    expect(plain.className).toBe('custom');
    expect(styled.className).toMatch(/^custom t\w+$/);
  });
});

describe('style order consistency', () => {
  // Helper function to extract all tasty class names from rendered components
  // With chunking, elements may have multiple class names (one per chunk)
  function getClassName(container: HTMLElement): string {
    const element = container.firstElementChild as HTMLElement;
    // Get all tasty class names and sort them for consistent comparison
    const classes = element?.className
      ?.split(' ')
      .filter((cls) => /^t[a-z0-9]+$/.test(cls))
      .sort()
      .join(' ');
    return classes || '';
  }

  it('should generate same class for two components made with tasty having same styles but different order', () => {
    const Component1 = tasty({
      styles: {
        padding: '2x',
        margin: '1x',
        fill: '#blue',
        color: '#white',
        radius: '1r',
      },
    });

    const Component2 = tasty({
      styles: {
        color: '#white',
        radius: '1r',
        fill: '#blue',
        margin: '1x',
        padding: '2x',
      },
    });

    const { container: container1 } = render(<Component1 />);
    const { container: container2 } = render(<Component2 />);

    const className1 = getClassName(container1);
    const className2 = getClassName(container2);

    expect(className1).toBe(className2);
    expect(className1).toBeTruthy(); // Ensure we actually got a class name
  });

  it('should generate same class for two components extending Space with tasty having same styles but different order', () => {
    const ExtendedSpace1 = tasty(Space, {
      styles: {
        padding: '3x',
        fill: '#purple',
        border: '1bw solid #dark',
        gap: '2x',
        radius: '2r',
      },
    });

    const ExtendedSpace2 = tasty(Space, {
      styles: {
        border: '1bw solid #dark',
        radius: '2r',
        gap: '2x',
        fill: '#purple',
        padding: '3x',
      },
    });

    const { container: container1 } = render(<ExtendedSpace1 />);
    const { container: container2 } = render(<ExtendedSpace2 />);

    const className1 = getClassName(container1);
    const className2 = getClassName(container2);

    expect(className1).toBe(className2);
    expect(className1).toBeTruthy();
  });

  it('should generate same class for two Space components with styles prop in different order', () => {
    const styles1 = {
      padding: '4x',
      margin: '2x',
      fill: '#green',
      border: '2bw solid #black',
      width: '200px',
    };

    const styles2 = {
      width: '200px',
      border: '2bw solid #black',
      fill: '#green',
      margin: '2x',
      padding: '4x',
    };

    const { container: container1 } = render(<Space styles={styles1} />);
    const { container: container2 } = render(<Space styles={styles2} />);

    const className1 = getClassName(container1);
    const className2 = getClassName(container2);

    expect(className1).toBe(className2);
    expect(className1).toBeTruthy();
  });

  it('should generate different classes for a sub-element whose styles are in another order', () => {
    // The last one of these two wins there, so the styles are different.
    const { container: container1 } = render(
      <Space
        styles={{ Test: { borderBlockColor: 'red', borderTopColor: 'blue' } }}
      />,
    );
    const { container: container2 } = render(
      <Space
        styles={{ Test: { borderTopColor: 'blue', borderBlockColor: 'red' } }}
      />,
    );

    const className1 = getClassName(container1);
    const className2 = getClassName(container2);

    expect(className1).toBeTruthy();
    expect(className1).not.toBe(className2);
  });

  it('should generate same class for two Space components with different order of style props radius and padding', () => {
    const StyledSpace1 = tasty({
      as: 'div',
      styleProps: ['radius', 'padding', 'fill', 'margin'] as const,
    });

    const StyledSpace2 = tasty({
      as: 'div',
      styleProps: ['margin', 'fill', 'padding', 'radius'] as const,
    });

    const commonProps = {
      radius: '2r',
      padding: '3x',
      fill: '#orange',
      margin: '1x',
    };

    const { container: container1 } = render(<StyledSpace1 {...commonProps} />);
    const { container: container2 } = render(<StyledSpace2 {...commonProps} />);

    const className1 = getClassName(container1);
    const className2 = getClassName(container2);

    expect(className1).toBe(className2);
    expect(className1).toBeTruthy();
  });

  it('should generate same class for mixed components with same styles but different ordering', () => {
    const spaceStyles = {
      display: 'flex',
      gap: true,
      flow: {
        _: 'row',
        vertical: 'column',
      },
      placeItems: {
        _: 'center stretch',
        vertical: 'stretch',
      },
    };

    // Common styles in different orders
    const commonStyles1 = {
      padding: '2x',
      fill: '#cyan',
      border: '1bw solid #navy',
      radius: '1r',
      margin: '1x',
      color: '#dark',
    };

    const commonStyles2 = {
      color: '#dark',
      margin: '1x',
      radius: '1r',
      border: '1bw solid #navy',
      fill: '#cyan',
      padding: '2x',
    };

    // In a sub-element, another order is another style
    const subElementStyles = {
      Content: {
        preset: 'h3',
        color: '#white',
        padding: '1x',
        fill: '#black',
      },
    };

    // Test 1: tasty() with different style order
    const TastyComponent1 = tasty({
      styles: { ...spaceStyles, ...commonStyles1, ...subElementStyles },
    });

    const TastyComponent2 = tasty({
      styles: { ...spaceStyles, ...commonStyles2, ...subElementStyles },
    });

    const { container: tastyContainer1 } = render(<TastyComponent1 />);
    const { container: tastyContainer2 } = render(<TastyComponent2 />);

    expect(getClassName(tastyContainer1)).toBe(getClassName(tastyContainer2));

    // Test 2: Extended Space with different style order
    const ExtendedSpace1 = tasty(Space, {
      styles: { ...commonStyles1, ...subElementStyles },
    });

    const ExtendedSpace2 = tasty(Space, {
      styles: { ...commonStyles2, ...subElementStyles },
    });

    const { container: extendedContainer1 } = render(<ExtendedSpace1 />);
    const { container: extendedContainer2 } = render(<ExtendedSpace2 />);

    expect(getClassName(extendedContainer1)).toBe(
      getClassName(extendedContainer2),
    );

    // Test 3: Space with styles prop in different order
    const { container: spaceContainer1 } = render(
      <Space styles={{ ...commonStyles1, ...subElementStyles }} />,
    );
    const { container: spaceContainer2 } = render(
      <Space styles={{ ...commonStyles2, ...subElementStyles }} />,
    );

    expect(getClassName(spaceContainer1)).toBe(getClassName(spaceContainer2));

    // Test 4: All should have the same class (same styles, different ordering methods)
    const tastyClass = getClassName(tastyContainer1);
    const extendedClass = getClassName(extendedContainer1);
    const spaceClass = getClassName(spaceContainer1);

    expect(tastyClass).toBe(extendedClass);
    expect(extendedClass).toBe(spaceClass);
    expect(tastyClass).toBeTruthy();
  });
});

describe('tokens prop', () => {
  it('should process $name tokens into CSS custom properties', () => {
    const Element = tasty({});

    const { container } = render(<Element tokens={{ $spacing: '2x' }} />);
    const element = container.firstElementChild as HTMLElement;

    expect(element.style.getPropertyValue('--spacing')).toBe('16px'); // raw unit: 2 * 8px
  });

  it('should process #name color tokens into CSS custom properties', () => {
    const Element = tasty({});

    const { container } = render(<Element tokens={{ '#accent': '#purple' }} />);
    const element = container.firstElementChild as HTMLElement;

    expect(element.style.getPropertyValue('--accent-color')).toBe(
      'var(--purple-color)',
    );
    expect(element.style.getPropertyValue('--accent-color-oklch')).toBe('');
  });

  it('should merge default tokens with instance tokens', () => {
    const Card = tasty({
      tokens: { $spacing: '1x', $size: '10x' },
    });

    const { container } = render(<Card tokens={{ $spacing: '4x' }} />);
    const element = container.firstElementChild as HTMLElement;

    // Instance token overrides default
    expect(element.style.getPropertyValue('--spacing')).toBe('32px'); // raw unit: 4 * 8px
    // Default token preserved
    expect(element.style.getPropertyValue('--size')).toBe('80px'); // raw unit: 10 * 8px
  });

  it('should merge tokens with style prop (style has priority)', () => {
    const Element = tasty({});

    const { container } = render(
      <Element
        tokens={{ $spacing: '2x' }}
        style={{ '--spacing': '100px' } as any}
      />,
    );
    const element = container.firstElementChild as HTMLElement;

    // style prop overrides tokens
    expect(element.style.getPropertyValue('--spacing')).toBe('100px');
  });

  it('should handle number values correctly', () => {
    const Element = tasty({});

    const { container } = render(
      <Element tokens={{ $zero: 0, $number: 42 }} />,
    );
    const element = container.firstElementChild as HTMLElement;

    // 0 should stay as "0"
    expect(element.style.getPropertyValue('--zero')).toBe('0');
    // Other numbers are converted to string
    expect(element.style.getPropertyValue('--number')).toBe('42');
  });

  it('should skip undefined and null token values', () => {
    const Element = tasty({});

    const { container } = render(
      <Element
        tokens={{ $defined: '2x', $undefined: undefined, $null: null } as any}
      />,
    );
    const element = container.firstElementChild as HTMLElement;

    expect(element.style.getPropertyValue('--defined')).toBe('16px'); // raw unit: 2 * 8px
    expect(element.style.getPropertyValue('--undefined')).toBe('');
    expect(element.style.getPropertyValue('--null')).toBe('');
  });

  it('should warn on object token values', () => {
    enableDevWarnings();
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {
      /* noop */
    });

    const Element = tasty({});

    render(
      <Element tokens={{ $invalid: { _: '1x', hovered: '2x' } } as any} />,
    );

    expect(consoleWarnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Object values are not allowed in tokens prop'),
    );

    consoleWarnSpy.mockRestore();
    disableDevWarnings();
  });

  it('should work with variants', () => {
    const Card = tasty({
      tokens: { $spacing: '2x' },
      styles: { padding: '$spacing' },
      variants: {
        compact: { padding: '1x' },
        spacious: { padding: '4x' },
      },
    });

    const { container } = render(
      <Card variant="compact" tokens={{ $spacing: '3x' }} />,
    );
    const element = container.firstElementChild as HTMLElement;

    expect(element.style.getPropertyValue('--spacing')).toBe('24px'); // raw unit: 3 * 8px
  });

  it('should handle hex color values', () => {
    const Element = tasty({});

    const { container } = render(<Element tokens={{ '#custom': '#ff8800' }} />);
    const element = container.firstElementChild as HTMLElement;

    expect(element.style.getPropertyValue('--custom-color')).toBeTruthy();
  });

  it('should convert boolean true to transparent for color tokens', () => {
    const Element = tasty({});

    const { container } = render(<Element tokens={{ '#overlay': true }} />);
    const element = container.firstElementChild as HTMLElement;

    // Should convert true to transparent
    expect(element.style.getPropertyValue('--overlay-color')).toBe(
      'transparent',
    );
  });

  it('should skip color tokens with boolean false', () => {
    const Element = tasty({});

    const { container } = render(
      <Element tokens={{ '#hidden': false, '#visible': '#purple' }} />,
    );
    const element = container.firstElementChild as HTMLElement;

    // false should skip the token
    expect(element.style.getPropertyValue('--hidden-color')).toBe('');
    // Other tokens should still work
    expect(element.style.getPropertyValue('--visible-color')).toBeTruthy();
  });
});

describe('useGlobalStyles() hook', () => {
  beforeEach(() => {
    // Reset config for clean tests
    resetConfig();

    // Configure injector for test environment with text injection
    configure({
      forceTextInjection: true,
    });
  });

  afterEach(() => {
    cleanup();
    // Clean up any injected styles
    document.head.querySelectorAll('[data-tasty]').forEach((el) => el.remove());
    resetConfig();
  });

  it('should inject global styles for CSS selector', () => {
    function GlobalHeadingStyles() {
      useGlobalStyles('.test-heading', {
        preset: 'h2',
        color: '#purple',
        padding: '2x',
      });
      return null;
    }

    const { container } = render(
      <div>
        <GlobalHeadingStyles />
        <h1 className="test-heading">Test Heading</h1>
      </div>,
    );

    // Check that styles are injected into the document head
    const styleElements = document.head.querySelectorAll('[data-tasty]');
    expect(styleElements.length).toBeGreaterThan(0);

    // Check that the style content includes our selector
    const styleContent = Array.from(styleElements)
      .map((el) => el.textContent)
      .join('');
    expect(styleContent).toContain('.test-heading');
    expect(styleContent).toContain('color: var(--purple-color)');

    // Check that the heading element exists
    const headingElement = container.querySelector(
      '.test-heading',
    ) as HTMLElement;
    expect(headingElement).toBeTruthy();
  });

  it('should support complex selectors', () => {
    function GlobalButtonStyles() {
      useGlobalStyles('button[data-variant="primary"]', {
        fill: '#blue',
        color: '#white',
        border: 'none',
        radius: '1r',
        padding: '2x 4x',
      });
      return null;
    }

    render(
      <div>
        <GlobalButtonStyles />
        <button data-variant="primary">Primary Button</button>
        <button data-variant="secondary">Secondary Button</button>
      </div>,
    );

    // Verify global styles are injected
    const styleElements = document.head.querySelectorAll('[data-tasty]');
    const styleContent = Array.from(styleElements)
      .map((el) => el.textContent)
      .join('');

    expect(styleContent).toContain('button[data-variant="primary"]');
    expect(styleContent).toContain('background-color: var(--blue-color)');
    expect(styleContent).toContain('color: var(--white-color)');
  });

  it('should support state-based global styles', () => {
    function GlobalInteractiveStyles() {
      useGlobalStyles('.interactive-element', {
        fill: {
          _: '#white',
          ':hover': '#gray.05',
          ':focus': '#blue.05',
          '[id]': '#gray.20',
        },
        color: {
          _: '#text',
          ':hover': '#text-hover',
          '[id]': '#text-disabled',
        },
        transition: 'fill 0.2s, color 0.2s',
      });
      return null;
    }

    render(
      <div>
        <GlobalInteractiveStyles />
        <div className="interactive-element">Interactive Element</div>
        <div id="test-id" className="interactive-element">
          Element with ID
        </div>
      </div>,
    );

    // Verify state-based global styles are injected
    const styleElements = document.head.querySelectorAll('[data-tasty]');
    const styleContent = Array.from(styleElements)
      .map((el) => el.textContent)
      .join('');

    expect(styleContent).toContain('.interactive-element');
    expect(styleContent).toContain(':hover');
    expect(styleContent).toContain('[id]');
    expect(styleContent).toContain('background-color: var(--white-color)');
  });

  it('should keep global styles after the component unmounts', () => {
    // Global styles are intentionally permanent — there is no unmount cleanup.
    // Only a styles change on the same slot replaces them.
    function GlobalTemporaryStyles() {
      useGlobalStyles('.temporary-element', {
        fill: '#red',
        color: '#white',
        padding: '2x',
      });
      return null;
    }

    const TestComponent = ({ showGlobal }: { showGlobal: boolean }) => (
      <div>
        {showGlobal && <GlobalTemporaryStyles />}
        <div className="temporary-element">Temporary Element</div>
      </div>
    );

    const { container, rerender } = render(<TestComponent showGlobal={true} />);

    const readCss = () =>
      Array.from(document.head.querySelectorAll('[data-tasty]'))
        .map((el) => el.textContent)
        .join('');

    // Verify styles are injected when component is mounted
    expect(readCss()).toContain('.temporary-element');

    const initialStyleCount =
      document.head.querySelectorAll('[data-tasty]').length;

    // Remove the global style component
    rerender(<TestComponent showGlobal={false} />);

    // Styles persist, and unmounting does not add another sheet
    expect(readCss()).toContain('.temporary-element');
    expect(document.head.querySelectorAll('[data-tasty]').length).toBe(
      initialStyleCount,
    );

    // The element should still exist
    expect(container.querySelector('.temporary-element')).toBeTruthy();
  });

  it('should handle empty styles', () => {
    function EmptyGlobalStyles() {
      useGlobalStyles('.empty-styles', undefined);
      return null;
    }

    const { container } = render(
      <div>
        <EmptyGlobalStyles />
        <div className="empty-styles">Element with no styles</div>
      </div>,
    );

    // Empty styles should not inject anything
    const styleElements = document.head.querySelectorAll('[data-tasty]');
    const styleContent = Array.from(styleElements)
      .map((el) => el.textContent)
      .join('');

    // Should not contain our selector since there are no styles
    expect(styleContent).not.toContain('.empty-styles');

    // Element should still exist
    expect(container.querySelector('.empty-styles')).toBeTruthy();
  });

  it('should support sub-element styling in global styles', () => {
    function GlobalCardStyles() {
      useGlobalStyles('.global-card', {
        padding: '4x',
        fill: '#surface',
        border: '1bw solid #border',
        radius: '1r',

        // Sub-element styles
        Title: {
          preset: 'h3',
          color: '#primary',
          margin: '0 0 2x 0',
        },
        Content: {
          color: '#text',
          padding: '2x 0',
        },
        Footer: {
          display: 'flex',
          justify: 'space-between',
          padding: '2x 0 0 0',
          border: '1bw solid #border top',
        },
      });
      return null;
    }

    render(
      <div>
        <GlobalCardStyles />
        <div className="global-card">
          <div data-element="Title">Card Title</div>
          <div data-element="Content">Card content here</div>
          <div data-element="Footer">
            <span>Footer left</span>
            <span>Footer right</span>
          </div>
        </div>
      </div>,
    );

    // Verify sub-element global styles are injected
    const styleElements = document.head.querySelectorAll('[data-tasty]');
    const styleContent = Array.from(styleElements)
      .map((el) => el.textContent)
      .join('');

    expect(styleContent).toContain('.global-card');
    expect(styleContent).toContain('[data-element="Title"]');
    expect(styleContent).toContain('[data-element="Content"]');
    expect(styleContent).toContain('[data-element="Footer"]');
    expect(styleContent).toContain('background-color: var(--surface-color)');
  });

  it('should support direct child selector for sub-elements with $: ">"', () => {
    const Card = tasty({
      styles: {
        padding: '2x',
        Actions: {
          $: '>',
          display: 'flex',
          gap: '1x',
        },
        Content: {
          color: '#text',
        },
      },
    });

    render(
      <Card>
        <div data-element="Actions">
          <button>Action 1</button>
        </div>
        <div data-element="Content">Content text</div>
      </Card>,
    );

    // Verify direct child selector is used for Actions
    const styleElements = document.head.querySelectorAll('[data-tasty]');
    const styleContent = Array.from(styleElements)
      .map((el) => el.textContent)
      .join('');

    // Should have direct child selector for Actions
    expect(styleContent).toMatch(/>\s*\[data-element="Actions"\]/);
    // Should have descendant selector for Content (backward compatibility)
    expect(styleContent).toMatch(/\s+\[data-element="Content"\]/);
    // Should not match "> [data-element="Content"]"
    expect(styleContent).not.toMatch(/>\s*\[data-element="Content"\]/);
  });

  it('should support empty affix for sub-elements with $: ""', () => {
    const Card = tasty({
      styles: {
        padding: '2x',
        Content: {
          $: '',
          color: '#primary',
        },
      },
    });

    render(
      <Card>
        <div data-element="Content">Content text</div>
      </Card>,
    );

    const styleElements = document.head.querySelectorAll('[data-tasty]');
    const styleContent = Array.from(styleElements)
      .map((el) => el.textContent)
      .join('');

    // Empty affix should result in descendant selector (space only)
    expect(styleContent).toMatch(/\s+\[data-element="Content"\]/);
    expect(styleContent).not.toMatch(/>\s*\[data-element="Content"\]/);
  });

  it('should support complex selector chain with $: "> Body > Row >"', () => {
    const Table = tasty({
      styles: {
        display: 'table',
        Cell: {
          $: '> Body > Row >',
          padding: '1x',
          border: '1px solid #border',
        },
      },
    });

    render(
      <Table>
        <div data-element="Body">
          <div data-element="Row">
            <div data-element="Cell">Cell content</div>
          </div>
        </div>
      </Table>,
    );

    const styleElements = document.head.querySelectorAll('[data-tasty]');
    const styleContent = Array.from(styleElements)
      .map((el) => el.textContent)
      .join('');

    // Should transform to: > [data-element="Body"] > [data-element="Row"] > [data-element="Cell"]
    expect(styleContent).toMatch(
      />\s*\[data-element="Body"\]\s*>\s*\[data-element="Row"\]\s*>\s*\[data-element="Cell"\]/,
    );
  });

  it('should warn when selector affix targets outside root scope', () => {
    enableDevWarnings();
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {
      /* noop */
    });

    const Component = tasty({
      styles: {
        Item: {
          $: '+', // Invalid: targets sibling of root
          color: '#primary',
        },
      },
    });

    render(<Component />);

    expect(consoleWarnSpy).toHaveBeenCalledWith(
      expect.stringContaining('outside the root scope'),
    );

    consoleWarnSpy.mockRestore();
    disableDevWarnings();
  });

  it('should support compact selector affix syntax without spaces', () => {
    const Component = tasty({
      styles: {
        Cell: {
          $: '>Body>Row>',
          color: '#primary',
        },
      },
    });

    render(<Component />);

    // Read back through the injector rather than `document.querySelector`:
    // rules go in via `insertRule`, so the `<style>` element carries no text,
    // and the runner's own page styles would match first anyway.
    const styleContent = getCSSText();

    // Should transform to: > [data-element="Body"] > [data-element="Row"] > [data-element="Cell"]
    expect(styleContent).toMatch(
      />\s*\[data-element="Body"\]\s*>\s*\[data-element="Row"\]\s*>\s*\[data-element="Cell"\]/,
    );
  });

  it('should not warn when combinator has proper spaces in selector affix ($)', () => {
    enableDevWarnings();
    const consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {
      /* noop */
    });

    const Component = tasty({
      styles: {
        Item: {
          $: '> Body > Row',
          color: '#primary',
        },
      },
    });

    render(<Component />);

    expect(consoleWarnSpy).not.toHaveBeenCalled();

    consoleWarnSpy.mockRestore();
    disableDevWarnings();
  });

  it('should support multiple useGlobalStyles calls with different selectors', () => {
    function GlobalHeadingStyles() {
      useGlobalStyles('h1.special', {
        preset: 'h1',
        color: '#primary',
        margin: '0 0 2x 0',
      });
      return null;
    }

    function GlobalParagraphStyles() {
      useGlobalStyles('p.special', {
        preset: 'p1',
        color: '#text',
        margin: '1x 0',
      });
      return null;
    }

    function GlobalLinkStyles() {
      useGlobalStyles('a.special', {
        color: { _: '#link', ':hover': '#link-hover' },
        textDecoration: 'underline',
        transition: 'color 0.2s',
      });
      return null;
    }

    render(
      <div>
        <GlobalHeadingStyles />
        <GlobalParagraphStyles />
        <GlobalLinkStyles />
        <h1 className="special">Special Heading</h1>
        <p className="special">Special paragraph text.</p>
        <a href="#" className="special">
          Special Link
        </a>
      </div>,
    );

    // Verify multiple global styles are injected
    const styleElements = document.head.querySelectorAll('[data-tasty]');
    const styleContent = Array.from(styleElements)
      .map((el) => el.textContent)
      .join('');

    expect(styleContent).toContain('h1.special');
    expect(styleContent).toContain('p.special');
    expect(styleContent).toContain('a.special');
    expect(styleContent).toContain('color: var(--primary-color)');
    expect(styleContent).toContain('color: var(--text-color)');
    expect(styleContent).toContain('color: var(--link-color)');
  });

  it('should support pseudo-classes and pseudo-elements', () => {
    function GlobalWithPseudoStyles() {
      useGlobalStyles('.pseudo-test', {
        color: { _: '#dark', ':hover': '#purple', ':focus': '#blue' },
        outline: { ':focus': '2px solid #blue' },
        Before: {
          $: '&::before',
          content: '"→ "',
          color: '#gray',
        },
      });
      return null;
    }

    render(
      <div>
        <GlobalWithPseudoStyles />
        <div className="pseudo-test" tabIndex={0}>
          Element with pseudo styles
        </div>
      </div>,
    );

    // Verify pseudo-class and pseudo-element styles are injected
    const styleElements = document.head.querySelectorAll('[data-tasty]');
    const styleContent = Array.from(styleElements)
      .map((el) => el.textContent)
      .join('');

    expect(styleContent).toContain('.pseudo-test');
    expect(styleContent).toContain('.pseudo-test:where(:hover');
    expect(styleContent).toContain('.pseudo-test:where(:focus');
    expect(styleContent).toContain('.pseudo-test::before');
    expect(styleContent).toContain('color: var(--dark-color)');
    expect(styleContent).toContain('color: var(--purple-color)');
    expect(styleContent).toContain('color: var(--blue-color)');
    expect(styleContent).toContain('color: var(--gray-color)');
    expect(styleContent).toContain('content: "\u2192 "');
    // Ensure no malformed declarations (pseudo-keys used as property names)
    expect(styleContent).not.toMatch(/\{[^}]*:hover\s*:/);
    expect(styleContent).not.toMatch(/\{[^}]*:focus\s*:/);
    expect(styleContent).not.toMatch(/\{[^}]*::before\s*:/);
  });

  it('should support attribute selectors', () => {
    function GlobalAttributeSelectorStyles() {
      useGlobalStyles('[data-testid="global-attr"]', {
        fill: '#yellow',
        color: '#dark',
        padding: '2x',
        border: '1bw solid #orange',
      });
      return null;
    }

    render(
      <div>
        <GlobalAttributeSelectorStyles />
        <div data-testid="global-attr">Element with attribute selector</div>
        <div data-testid="other-attr">Other element</div>
      </div>,
    );

    // Verify attribute selector styles are injected
    const styleElements = document.head.querySelectorAll('[data-tasty]');
    const styleContent = Array.from(styleElements)
      .map((el) => el.textContent)
      .join('');

    expect(styleContent).toContain('[data-testid="global-attr"]');
    expect(styleContent).toContain('background-color: var(--yellow-color)');
    expect(styleContent).toContain('color: var(--dark-color)');
  });

  it('should support complex selectors with combinators', () => {
    function GlobalComplexStyles() {
      useGlobalStyles('.parent > .child', {
        fill: '#green',
        padding: '1x',
        margin: '0.5x',
      });
      return null;
    }

    function GlobalDescendantStyles() {
      useGlobalStyles('.container .nested', {
        color: '#blue',
        fontWeight: 'bold',
      });
      return null;
    }

    render(
      <div>
        <GlobalComplexStyles />
        <GlobalDescendantStyles />
        <div className="parent">
          <div className="child">Direct child</div>
          <div>
            <div className="child">Nested child (not direct)</div>
          </div>
        </div>
        <div className="container">
          <div className="nested">Descendant element</div>
          <div>
            <div className="nested">Deeply nested element</div>
          </div>
        </div>
      </div>,
    );

    // Verify complex selector styles are injected
    const styleElements = document.head.querySelectorAll('[data-tasty]');
    const styleContent = Array.from(styleElements)
      .map((el) => el.textContent)
      .join('');

    expect(styleContent).toContain('.parent > .child');
    expect(styleContent).toContain('.container .nested');
    expect(styleContent).toContain('background-color: var(--green-color)');
    expect(styleContent).toContain('color: var(--blue-color)');
  });

  it('should handle style updates when styles change', () => {
    function DynamicGlobalStyles1() {
      useGlobalStyles('.dynamic-selector', {
        fill: '#blue',
        color: '#white',
        padding: '2x',
      });
      return null;
    }

    function DynamicGlobalStyles2() {
      useGlobalStyles('.dynamic-selector', {
        fill: '#red',
        color: '#white',
        padding: '4x',
        border: '1bw solid #dark',
      });
      return null;
    }

    const { rerender } = render(
      <div>
        <DynamicGlobalStyles1 />
        <div className="dynamic-selector">Dynamic content</div>
      </div>,
    );

    // Verify initial styles
    let styleElements = document.head.querySelectorAll('[data-tasty]');
    let styleContent = Array.from(styleElements)
      .map((el) => el.textContent)
      .join('');
    expect(styleContent).toContain('.dynamic-selector');
    expect(styleContent).toContain('background-color: var(--blue-color)');

    // Update to different global component with different styles
    act(() => {
      rerender(
        <div>
          <DynamicGlobalStyles2 />
          <div className="dynamic-selector">Dynamic content</div>
        </div>,
      );
    });

    // Verify updated styles
    styleElements = document.head.querySelectorAll('[data-tasty]');
    styleContent = Array.from(styleElements)
      .map((el) => el.textContent)
      .join('');
    expect(styleContent).toContain('background-color: var(--red-color)');
    expect(styleContent).toContain('border: 1px solid var(--dark-color)'); // raw unit: 1 * 1px = 1px

    // ...and the previous injection is gone, not layered underneath
    expect(styleContent).not.toContain('background-color: var(--blue-color)');
    expect(styleContent).not.toContain('padding: 16px'); // 2x from DynamicGlobalStyles1
  });
});

describe('modProps', () => {
  afterEach(() => {
    cleanup();
  });

  it('applies the mods option as defaults under instance mods', () => {
    const Card = tasty({
      mods: { primary: true, open: false },
      modProps: ['isLoading'] as const,
    });

    const { container, rerender } = render(<Card />);
    const el = () => container.firstElementChild!;

    expect(el().hasAttribute('data-primary')).toBe(true);
    expect(el().hasAttribute('mods')).toBe(false);

    rerender(<Card isLoading mods={{ open: true }} />);
    expect(el().hasAttribute('data-primary')).toBe(true);
    expect(el().hasAttribute('data-open')).toBe(true);
    expect(el().hasAttribute('data-is-loading')).toBe(true);

    rerender(<Card mods={{ primary: false }} />);
    expect(el().hasAttribute('data-primary')).toBe(false);

    // An undefined key or mod prop keeps the option's value.
    rerender(<Card isLoading={undefined} mods={{ primary: undefined }} />);
    expect(el().hasAttribute('data-primary')).toBe(true);
  });

  it('applies the theme option as a default theme mod', () => {
    const Card = tasty({ theme: 'dark' });

    const { container, rerender } = render(<Card />);
    const el = () => container.firstElementChild!;

    expect(el().getAttribute('data-theme')).toBe('dark');
    expect(el().hasAttribute('theme')).toBe(false);

    rerender(<Card theme="light" />);
    expect(el().getAttribute('data-theme')).toBe('light');

    // `theme` is the `theme` mod, so an explicit one in `mods` wins, as it
    // does on an instance.
    rerender(<Card mods={{ theme: 'blue' }} />);
    expect(el().getAttribute('data-theme')).toBe('blue');

    rerender(<Card theme="light" mods={{ theme: 'blue' }} />);
    expect(el().getAttribute('data-theme')).toBe('blue');

    rerender(<Card theme={undefined} />);
    expect(el().getAttribute('data-theme')).toBe('dark');

    rerender(<Card mods={{ theme: false }} />);
    expect(el().hasAttribute('data-theme')).toBe(false);
  });

  it('lets the mods option set the theme over the theme option', () => {
    const Card = tasty({ theme: 'dark', mods: { theme: 'light' } });

    const { container, rerender } = render(<Card />);
    const el = () => container.firstElementChild!;

    expect(el().getAttribute('data-theme')).toBe('light');

    rerender(<Card theme="blue" />);
    expect(el().getAttribute('data-theme')).toBe('blue');
  });

  it('joins the className option and layers the style option under the instance', () => {
    // For a third-party library that targets a class or needs inline styles.
    const Card = tasty({
      className: 'lib-card',
      style: { opacity: 0.5, touchAction: 'none' },
      styles: { fill: '#white' },
    });

    const { container, rerender } = render(<Card />);
    const el = () => container.firstElementChild as HTMLElement;

    expect(el().classList.contains('lib-card')).toBe(true);
    expect(el().classList.length).toBe(2);
    expect(el().style.opacity).toBe('0.5');
    expect(el().style.touchAction).toBe('none');

    rerender(<Card className="from-instance" style={{ opacity: 0.4 }} />);
    expect(el().className.split(' ').slice(0, 2)).toEqual([
      'lib-card',
      'from-instance',
    ]);
    expect(el().style.opacity).toBe('0.4');
    expect(el().style.touchAction).toBe('none');

    // An undefined value keeps the option's, as for `mods` and `tokens`.
    rerender(<Card className={undefined} style={{ opacity: undefined }} />);
    expect(el().classList.contains('lib-card')).toBe(true);
    expect(el().style.opacity).toBe('0.5');
  });

  it('puts the style option over tokens', () => {
    const Card = tasty({
      style: { '--size': '10px' } as Record<string, string>,
      tokens: { $size: '4px', $gap: '2px' },
    });

    const { container } = render(<Card />);
    const el = container.firstElementChild as HTMLElement;

    expect(el.style.getPropertyValue('--size')).toBe('10px');
    expect(el.style.getPropertyValue('--gap')).toBe('2px');
  });

  it('should support array form modProps', () => {
    const Card = tasty({
      modProps: ['isLoading'] as const,
      styles: {
        fill: { _: '#white', isLoading: '#grey' },
      },
    });

    const { container } = render(<Card isLoading />);
    const el = container.firstElementChild!;

    expect(el.getAttribute('data-is-loading')).toBe('');
  });

  it('should support object form modProps with Boolean', () => {
    const Card = tasty({
      modProps: {
        isLoading: Boolean,
        isSelected: Boolean,
      },
      styles: {
        fill: { _: '#white', isLoading: '#grey' },
      },
    });

    const { container } = render(<Card isLoading isSelected={false} />);
    const el = container.firstElementChild!;

    expect(el.getAttribute('data-is-loading')).toBe('');
    expect(el.hasAttribute('data-is-selected')).toBe(false);
  });

  it('should support object form modProps with String values', () => {
    const Card = tasty({
      modProps: {
        size: String,
      },
    });

    const { container } = render(<Card size="large" />);
    const el = container.firstElementChild!;

    expect(el.getAttribute('data-size')).toBe('large');
  });

  it('should support object form modProps with enum array', () => {
    const Card = tasty({
      modProps: {
        tone: ['primary', 'secondary', 'danger'] as const,
      },
    });

    const { container } = render(<Card tone="danger" />);
    const el = container.firstElementChild!;

    expect(el.getAttribute('data-tone')).toBe('danger');
  });

  it('should merge modProps with mods (modProps wins)', () => {
    const Card = tasty({
      modProps: ['isLoading'] as const,
    });

    const { container } = render(
      <Card mods={{ isLoading: false, extra: true }} isLoading />,
    );
    const el = container.firstElementChild!;

    // modProps override mods
    expect(el.getAttribute('data-is-loading')).toBe('');
    // mods still apply for non-overridden keys
    expect(el.getAttribute('data-extra')).toBe('');
  });

  it('should strip modProps keys from DOM (no raw HTML attributes)', () => {
    const Card = tasty({
      modProps: ['customMod'] as const,
    });

    const { container } = render(<Card customMod />);
    const el = container.firstElementChild!;

    // Should be a data-* attribute, not the raw prop name
    expect(el.getAttribute('data-custom-mod')).toBe('');
    expect(el.hasAttribute('customMod')).toBe(false);
    expect(el.hasAttribute('custommod')).toBe(false);
  });

  it('should work with style state maps via modProps', () => {
    const Card = tasty({
      modProps: ['isActive'] as const,
      styles: {
        fill: { _: '#white', isActive: '#purple' },
      },
    });

    const { container } = render(<Card isActive />);
    expect(container).toMatchTastySnapshot();
  });

  it('should not add data attributes for undefined modProps', () => {
    const Card = tasty({
      modProps: ['isLoading', 'isSelected'] as const,
    });

    const { container } = render(<Card isLoading />);
    const el = container.firstElementChild!;

    expect(el.getAttribute('data-is-loading')).toBe('');
    expect(el.hasAttribute('data-is-selected')).toBe(false);
  });
});

describe('tokenProps', () => {
  afterEach(() => {
    cleanup();
  });

  it('should support array form tokenProps', () => {
    const Bar = tasty({
      tokenProps: ['progress'] as const,
      styles: { width: '$progress' },
    });

    const { container } = render(<Bar progress="75%" />);
    const el = container.firstElementChild as HTMLElement;

    expect(el.style.getPropertyValue('--progress')).toBe('75%');
  });

  it('should support Color suffix convention for color tokens', () => {
    const Card = tasty({
      tokenProps: ['accentColor'] as const,
    });

    const { container } = render(<Card accentColor="#ff0000" />);
    const el = container.firstElementChild as HTMLElement;

    expect(el.style.getPropertyValue('--accent-color')).toBeTruthy();
  });

  it('should support object form tokenProps', () => {
    const Card = tasty({
      tokenProps: {
        size: '$card-size',
        color: '#card-accent',
      },
    });

    const { container } = render(<Card size="4x" color="#purple" />);
    const el = container.firstElementChild as HTMLElement;

    expect(el.style.getPropertyValue('--card-size')).toBe('32px');
    expect(el.style.getPropertyValue('--card-accent-color')).toBeTruthy();
  });

  it('should strip tokenProps keys from DOM', () => {
    const Bar = tasty({
      tokenProps: ['progress'] as const,
    });

    const { container } = render(<Bar progress="50%" />);
    const el = container.firstElementChild as HTMLElement;

    expect(el.hasAttribute('progress')).toBe(false);
    expect(el.style.getPropertyValue('--progress')).toBe('50%');
  });

  it('should merge tokenProps with tokens prop (tokenProps wins)', () => {
    const Bar = tasty({
      tokenProps: ['progress'] as const,
    });

    const { container } = render(
      <Bar tokens={{ $progress: '10%' }} progress="90%" />,
    );
    const el = container.firstElementChild as HTMLElement;

    expect(el.style.getPropertyValue('--progress')).toBe('90%');
  });

  it('should merge tokenProps with default tokens (tokenProps wins)', () => {
    const Bar = tasty({
      tokenProps: ['progress'] as const,
      tokens: { $progress: '25%' },
    });

    const { container } = render(<Bar progress="80%" />);
    const el = container.firstElementChild as HTMLElement;

    expect(el.style.getPropertyValue('--progress')).toBe('80%');
  });

  it('should fall back to default tokens when tokenProps not provided', () => {
    const Bar = tasty({
      tokenProps: ['progress'] as const,
      tokens: { $progress: '25%' },
    });

    const { container } = render(<Bar />);
    const el = container.firstElementChild as HTMLElement;

    expect(el.style.getPropertyValue('--progress')).toBe('25%');
  });

  it('should handle mixed array form with both $ and Color tokens', () => {
    const Component = tasty({
      tokenProps: ['spacing', 'borderColor'] as const,
    });

    const { container } = render(
      <Component spacing="2x" borderColor="#00ff00" />,
    );
    const el = container.firstElementChild as HTMLElement;

    expect(el.style.getPropertyValue('--spacing')).toBe('16px');
    expect(el.style.getPropertyValue('--border-color')).toBeTruthy();
  });
});

describe('tasty() `as: Component` typing', () => {
  interface CustomLinkProps {
    to: string;
    replace?: boolean;
    className?: string;
    children?: ReactNode;
  }

  const CustomLink = forwardRef<HTMLAnchorElement, CustomLinkProps>(
    function CustomLink({ to, replace: _replace, className, children }, ref) {
      return (
        <a ref={ref} href={to} className={className} data-test-custom-link="">
          {children}
        </a>
      );
    },
  );

  it('preserves the wrapped component prop API at factory time', () => {
    const StyledLink = tasty({
      as: CustomLink,
      styles: { color: '#purple' },
      styleProps: ['padding'] as const,
    });

    const { container } = render(
      <StyledLink to="/blog" replace padding="1x">
        Blog
      </StyledLink>,
    );

    const anchor = container.firstElementChild as HTMLAnchorElement;
    expect(anchor.getAttribute('href')).toBe('/blog');
    expect(anchor.getAttribute('data-test-custom-link')).toBe('');
  });
});
