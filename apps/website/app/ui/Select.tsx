'use client';

import type { ReactNode } from 'react';
import { IconCheck } from '@tabler/icons-react';
import { tasty } from '@tenphi/tasty';
import { useSelect } from '@uniaria/react/select';

const Root = tasty({
  as: 'span',
  styles: { display: 'contents' },
});

const Popover = tasty({
  as: 'span',
  styles: {
    // UniAria supplies measured values on the popover when it opens.
    '$anchor-width': '0x',
    '$available-width': '94vw',
    '$available-height': '60dvh',
    '$list-width': { '': '27x', detailed: '40x' },
    width:
      'min($available-width, 94vw, max($anchor-width, $list-width)) auto min(94vw, $available-width)',
    height: 'max min(44x, $available-height)',
    margin: '1.5x 0',
    overflow: 'auto',
    overscrollBehavior: 'contain',
    padding: '0.625x',
    radius: '1.5r',
    '$border-width': { '': '2px', playground: '1px' },
    border: { '': '#ink', playground: '#border' },
    fill: { '': '#field', playground: '#surface' },
    color: { '': '#ink', playground: '#text' },
    shadow: {
      '': '0 0.5x 0 #control-shadow',
      playground: '0 1x 3x #shadow-md',
    },
    preset: { '': 'home-option', playground: 't3m' },
    textAlign: 'left',
    whiteSpace: 'normal',
    List: { display: 'grid', gap: '0.25x', outline: 'none' },
    Close: {
      // Keep the screen reader control inside the list's scroll bounds.
      position: 'absolute',
      inset: '0 top left',
      appearance: 'none',
      padding: 0,
      border: 0,
      width: '0.125x',
      height: '0.125x',
      overflow: 'hidden',
      clipPath: 'inset(50%)',
    },
  },
});

const Option = tasty({
  as: 'span',
  styles: {
    display: 'flex',
    alignItems: 'center',
    overflowWrap: 'anywhere',
    gap: '1.25x',
    height: 'min 5.5x',
    padding: '1x 1.5x',
    radius: '0.85r',
    cursor: 'pointer',
    outline: { '': 'none', 'focus-visible': '1ow #current / -1ow' },
    fill: { '': '#clear', focused: '#current.09', pressed: '#current.16' },
    Detail: { display: 'block', color: '#text-soft', preset: 't4' },
    Check: {
      display: 'flex',
      margin: 'auto left',
      visibility: { '': 'hidden', selected: 'visible' },
    },
  },
  elements: { Check: 'span', Detail: 'span' },
});

export interface SelectOption {
  value: string;
  label: string;
  icon?: ReactNode;
  detail?: string;
}

interface SelectProps {
  id?: string;
  label: string;
  renderField?: (label: ReactNode, trigger: ReactNode) => ReactNode;
  description?: string;
  options: readonly SelectOption[];
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  playground?: boolean;
  children?: ReactNode;
}

export default function Select({
  id,
  label,
  renderField,
  description,
  options,
  value,
  onChange,
  disabled,
  invalid,
  playground,
  children,
}: SelectProps) {
  const select = useSelect({
    triggerId: id,
    describedBy: description,
    items: options,
    getKey: (item) => item.value,
    getTextValue: (item) => item.label,
    value: [value],
    onValueChange: ([next]) => {
      if (next != null) onChange(next);
    },
    isDisabled: disabled,
    isInvalid: invalid,
  });
  const { parts } = select;

  const accessibleName = renderField ? undefined : label;
  const trigger = (
    <button {...parts.trigger} aria-label={accessibleName}>
      {children ?? <span {...parts.value} />}
    </button>
  );

  return (
    <Root as={renderField ? 'div' : 'span'} {...parts.root}>
      {renderField
        ? renderField(<span {...parts.label}>{label}</span>, trigger)
        : trigger}
      <Popover
        {...parts.popover}
        mods={{ playground, detailed: options.some((option) => option.detail) }}
      >
        <span {...parts.list} aria-label={accessibleName}>
          {options.map((item) => (
            <Option
              key={item.value}
              {...select.getItemProps('option', item.value)}
            >
              {item.icon}
              {item.detail ? (
                <span>
                  {item.label}
                  <Option.Detail>{item.detail}</Option.Detail>
                </span>
              ) : (
                item.label
              )}
              <Option.Check aria-hidden="true">
                <IconCheck size="1.15em" stroke={2.8} />
              </Option.Check>
            </Option>
          ))}
        </span>
        <button {...parts.close} aria-label="Close list" />
      </Popover>
    </Root>
  );
}
