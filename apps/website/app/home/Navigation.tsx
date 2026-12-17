import { tasty } from '@tenphi/tasty';
import NextLink from 'next/link';
import ThemeSwitcher from '../components/ThemeSwitcher';
import ContrastSwitcher from '../components/ContrastSwitcher';
import { GetStarted, Row } from './ui';

const Bar = tasty(Row, {
  as: 'header',
  styles: {
    margin: '$edge left right',
    padding: 'clamp(1.75x, min(1.8vw, 6vh - 4.25x), 3x) 0',
    justifyContent: 'space-between',
    border: '#ink bottom',
    preset: 'home-nav',
    gap: 'min(2.5vw, 4x)',
  },
});

const Wordmark = tasty(Row, {
  as: 'a',
  styles: {
    gap: '0.18em',
    color: '#ink',
    textDecoration: 'none',
    preset: 'home-logo',
    Logo: { width: '1.04em', height: 'auto', transform: 'translateY(-0.08em)' },
  },
  elements: { Logo: 'img' },
});

const Nav = tasty(Row, {
  as: 'nav',
  styles: { gap: 'min(2.5vw, 4x)', margin: 'auto left' },
});

const NavLink = tasty({
  as: 'a',
  styles: {
    color: { '': '#ink', ':hover': '#paint' },
    textDecoration: { '': 'none', ':hover': 'underline' },
    textUnderlineOffset: '0.22em',
    whiteSpace: 'nowrap',
    hide: {
      '': false,
      'optional & @tablet': true,
      'compact & @media(w < 380px)': true,
    },
  },
});

const Appearance = tasty(Row, {
  styles: { gap: '0.5x', hide: { '': false, '@mobile': true } },
});

function Preferences() {
  return (
    <>
      <ThemeSwitcher />
      <ContrastSwitcher />
    </>
  );
}

export function Header() {
  return (
    <Bar>
      <Wordmark href="/">
        <Wordmark.Logo src="/tasty.svg" width="36" height="36" alt="" />
        Tasty
      </Wordmark>
      <Nav aria-label="Main">
        <NavLink href="/docs/">Docs</NavLink>
        <NavLink as={NextLink} href="/playground" mods={{ compact: true }}>
          Playground
        </NavLink>
        <NavLink href="/docs/ai-agents" mods={{ optional: true }}>
          For agents
        </NavLink>
        <NavLink
          href="https://github.com/tenphi/tasty"
          mods={{ optional: true }}
        >
          GitHub ↗
        </NavLink>
      </Nav>
      <Appearance>
        <Preferences />
      </Appearance>
      <GetStarted />
    </Bar>
  );
}

const Bottom = tasty(Bar, {
  as: 'footer',
  styles: {
    flow: 'row wrap',
    border: 0,
    gap: 'min(3vw, 4x)',
    Brand: { margin: 'auto right' },
  },
  elements: { Brand: 'strong' },
});

const MobileAppearance = tasty(Appearance, {
  styles: {
    hide: { '': true, '@mobile': false },
    width: '100%',
    justifyContent: 'center',
  },
});

export function Footer() {
  return (
    <Bottom>
      <Bottom.Brand>Tasty</Bottom.Brand>
      <NavLink href="/docs/">Docs</NavLink>
      <NavLink href="https://github.com/tenphi/glaze">Glaze</NavLink>
      <NavLink href="https://github.com/tenphi/tasty-vscode-extension">
        VS Code
      </NavLink>
      <NavLink href="/docs/comparison">Compare</NavLink>
      <NavLink href="https://github.com/tenphi/tasty">GitHub ↗</NavLink>
      <MobileAppearance>
        <Preferences />
      </MobileAppearance>
    </Bottom>
  );
}
