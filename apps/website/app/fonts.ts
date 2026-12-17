import { Onest, JetBrains_Mono } from 'next/font/google';

export const onest = Onest({
  subsets: ['latin'],
  weight: 'variable',
  display: 'swap',
  variable: '--font-sans',
});

export const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: 'variable',
  display: 'swap',
  variable: '--font-mono',
});
