'use client';

import { tasty } from '@tastyle/react';
import { useCheckbox } from '@uniaria/react/checkbox';
import { Row } from './ui';

const CheckLabel = tasty(Row, {
  as: 'label',
  styles: {
    preset: 'home-check',
    cursor: { _: 'pointer', disabled: 'not-allowed' },
    color: { _: '#ink', disabled: '#secondary' },
    height: { _: 'min 4x', '@media(pointer: coarse)': 'min 5.5x' },
    Input: {
      width: '1.1em',
      height: '1.1em',
      margin: 0,
      cursor: 'inherit',
      accentColor: '#paint',
      outline: { _: 'none', 'focus-visible': '1ow #ink / 0.25x' },
    },
  },
});

interface Props {
  label: string;
  isSelected: boolean;
  isDisabled?: boolean;
  onSelectedChange: (value: boolean) => void;
}

export default function Checkbox({ label, ...props }: Props) {
  const { parts } = useCheckbox({ ...props, labelElementType: 'span' });

  return (
    <CheckLabel {...parts.root}>
      <input {...parts.input} />
      <span {...parts.label}>{label}</span>
    </CheckLabel>
  );
}
