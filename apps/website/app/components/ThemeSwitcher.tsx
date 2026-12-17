'use client';

import { IconSun, IconMoon } from '@tabler/icons-react';
import Switcher from '@/app/ui/Switcher';
import { useTheme } from './ThemeContext';

const THEME_OPTIONS = [
  {
    value: 'light',
    icon: <IconSun size={16} stroke={1.5} />,
    label: 'Light theme',
  },
  {
    value: 'dark',
    icon: <IconMoon size={16} stroke={1.5} />,
    label: 'Dark theme',
  },
];

export default function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();

  return (
    <Switcher
      label="Theme"
      options={THEME_OPTIONS}
      value={theme}
      onChange={setTheme}
    />
  );
}
