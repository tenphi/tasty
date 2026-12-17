'use client';

import type { ReactNode } from 'react';
import { tasty } from '@tenphi/tasty';
import { OwnerProvider } from '@uniaria/react';
import { useRadio } from '@uniaria/react/radio';
import { useRadioGroup } from '@uniaria/react/radio-group';

const Group = tasty({
  styles: {
    display: 'inline-flex',
    padding: '0.25x',
    radius: 'round',
    fill: '#surface-3',
    border: true,
  },
  variants: {
    text: {
      display: 'flex',
      justifyContent: 'center',
      flow: 'row wrap',
      gap: '0.2em',
      margin: '1em top',
      padding: 0,
      fill: '#clear',
      border: 0,
    },
  },
});

const Option = tasty({
  as: 'label',
  styles: {
    position: 'relative',
    display: 'inline-flex',
    alignItems: 'center',
    padding: '.675x',
    radius: 'round',
    fill: { '': '#clear', selected: '#surface' },
    color: { '': '#text-soft', selected: '#text' },
    shadow: {
      '': 'none',
      selected: '0 0.125x 0.375x #shadow-sm',
      '@dark & selected': 'inset 0 0 0 1bw #border',
    },
    outline: { '': 'none', 'focus-visible': '1ow #current / 0.25x' },
    Input: {
      position: 'absolute',
      inset: 0,
      width: '100%',
      height: '100%',
      margin: 0,
      opacity: 0,
      cursor: 'pointer',
    },
  },
  variants: {
    text: {
      preset: 'home-button',
      padding: { '': '0.6em 0.9em', '@tablet': '0.65em 0.52em' },
      height: { '': 'min 4.25x', '@media(pointer: coarse)': 'min 5.5x' },
      textDecoration: { '': 'none', hovered: 'underline' },
      fill: { '': '#clear', selected: '#ink' },
      color: { '': '#secondary', selected: '#paper' },
      shadow: 'none',
      outline: { '': 'none', 'focus-visible': '1ow #ink / 0.25x' },
    },
  },
});

interface SwitcherOption {
  value: string;
  label: string;
  icon?: ReactNode;
}

function Radio({ value, label, icon }: SwitcherOption) {
  const { parts } = useRadio({ value, labelElementType: 'span' });

  return (
    <Option {...parts.root} variant={icon ? undefined : 'text'}>
      <input {...parts.input} aria-label={icon ? label : undefined} />
      {icon ?? <span {...parts.label}>{label}</span>}
    </Option>
  );
}

interface SwitcherProps {
  label: string;
  options: SwitcherOption[];
  value: string;
  onChange: (value: string) => void;
}

export default function Switcher({
  label,
  options,
  value,
  onChange,
}: SwitcherProps) {
  const group = useRadioGroup({
    orientation: 'horizontal',
    value,
    onValueChange: (next) => {
      if (next != null) onChange(next);
    },
  });

  return (
    <Group
      {...group.parts.root}
      aria-label={label}
      variant={options[0]?.icon ? undefined : 'text'}
    >
      <OwnerProvider owner={group}>
        {options.map((option) => (
          <Radio key={option.value} {...option} />
        ))}
      </OwnerProvider>
    </Group>
  );
}
