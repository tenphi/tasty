'use client';

import { IconContrast, IconContrastFilled } from '@tabler/icons-react';
import Switcher from '@/app/ui/Switcher';
import { useTheme } from './ThemeContext';

const CONTRAST_OPTIONS = [
  {
    value: 'normal',
    icon: <IconContrast size={16} stroke={1.5} />,
    label: 'Normal contrast',
  },
  {
    value: 'more',
    icon: <IconContrastFilled size={16} stroke={1.5} />,
    label: 'High contrast',
  },
];

export default function ContrastSwitcher() {
  const { contrast, setContrast } = useTheme();

  return (
    <Switcher
      label="Contrast"
      options={CONTRAST_OPTIONS}
      value={contrast}
      onChange={setContrast}
    />
  );
}
