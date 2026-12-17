'use client';

import NextLink from 'next/link';
import { tasty } from '@tenphi/tasty';
import { IconBrandGithub } from '@tabler/icons-react';
import Button from '@/app/ui/Button';
import SpecialButton from '@/app/ui/SpecialButton';
import ThemeSwitcher from './ThemeSwitcher';
import ContrastSwitcher from './ContrastSwitcher';

const HeaderElement = tasty({
  as: 'header',
  styles: {
    position: 'sticky',
    inset: '0 top',
    zIndex: 100,
    fill: '#surface.6',
    backdropFilter: 'blur(1.5x)',
    border: 'bottom',
    width: '100%',
    Inner: {
      $: '>',
      display: 'flex',
      flow: 'row',
      placeItems: 'center',
      padding: '0 2x',
      height: '$header-height',
      width: '100%',
      margin: '0 auto',
    },
    LogoImg: {
      $: '>Inner>Logo>',
      position: 'relative',
      height: '3.5x',
      width: 'auto',
      inset: '-0.375x top',
    },
    LogoText: {
      $: '>Inner>Logo>',
      preset: 'h4 / strong',
      color: '#text',
      hide: {
        '': false,
        '@mobile': true,
      },
    },
    Actions: {
      $: '>Inner>',
      display: 'flex',
      flow: 'row',
      gap: '1x',
      placeItems: 'center',
      margin: 'auto left',
    },
  },
  elements: {
    Inner: 'div',
    LogoImg: { as: 'img' },
    LogoText: 'span',
    Actions: 'div',
  },
});

const LogoLink = tasty({
  as: NextLink,
  element: 'Logo',
  styles: {
    display: 'inline-flex',
    placeItems: 'center',
    gap: '1x',
    textDecoration: 'none',
    color: '#text',
    transition: 'opacity',
    opacity: {
      '': 1,
      ':hover': 0.8,
    },
  },
});

export default function Header() {
  return (
    <HeaderElement>
      <HeaderElement.Inner>
        <LogoLink href="/">
          <HeaderElement.LogoImg src="/tasty.svg" alt="Tasty logo" />
          <HeaderElement.LogoText>Tasty</HeaderElement.LogoText>
        </LogoLink>
        <HeaderElement.Actions>
          <ThemeSwitcher />
          <ContrastSwitcher />
          <Button
            as="a"
            href="https://github.com/tenphi/tasty"
            variant="ghost"
            padding="1x"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="GitHub repository"
          >
            <IconBrandGithub size={20} />
          </Button>
          <SpecialButton as="a" href="/docs/" size="small">
            Docs
          </SpecialButton>
        </HeaderElement.Actions>
      </HeaderElement.Inner>
    </HeaderElement>
  );
}
