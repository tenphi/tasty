'use client';

import { useState, useSyncExternalStore } from 'react';
import { tasty } from '@tenphi/tasty';
import Switcher from '../ui/Switcher';
import FlavorField from './FlavorField';
import {
  Caption,
  CheckLabel,
  Checkbox,
  Copy,
  Heading,
  InlineCode,
  Label,
  Line,
  Lines,
  More,
  Panel,
  Spread,
} from './ui';

const brands = {
  sundae: { name: 'Sundae', stamp: '✷' },
  night: { name: 'After Hours', stamp: '✦' },
  soft: { name: 'Soft Serve', stamp: '✿' },
};
const brandOptions = Object.entries(brands).map(([value, brand]) => ({
  value,
  label: brand.name,
}));

const System = tasty(Spread, { styles: { border: '#line top' } });
const Designer = tasty({ styles: { order: { '': -1, '@mobile': 0 } } });

const Menu = tasty({
  styles: {
    '#wrapper': {
      '': '#sundae-wrapper',
      'brand=night': '#night-wrapper',
      'brand=soft': '#soft-wrapper',
    },
    '#print': {
      '': '#sundae-print',
      'brand=night': '#night-print',
      'brand=soft': '#soft-print',
    },
    '#stock': {
      '': '#sundae-stock',
      'brand=night': '#night-stock',
      'brand=soft': '#soft-stock',
    },
    color: '#print',
    fill: '#wrapper',
    '@scoop': '@supports(corner-shape: scoop)',
    radius: { '': '2r', '@scoop & scooped': '4r' },
    cornerShape: { '': 'round', '@scoop & scooped': 'scoop' },
    padding: { '': 'min(4vw, 6x) min(5vw, 7.5x)', '@mobile': '6vw 10vw' },
    transition: { '': 'theme', '@reduce-motion': 'none' },
    preset: 'home-name',
    Shop: {
      display: 'flex',
      alignItems: 'start',
      justifyContent: 'space-between',
      preset: {
        '': 'home-sundae',
        'brand=night': 'home-night',
        'brand=soft': 'home-soft',
      },
      margin: 'min(3vw, 4x) bottom',
      whiteSpace: 'nowrap',
    },
    Stamp: {
      preset: 'home-stamp',
      transform: 'rotate(12deg) translateY(-0.2em)',
    },
    Field: {
      radius: { '': '4em', 'brand=night': '0.25x', 'brand=soft': '0.5em' },
      border: '#print',
      fill: '#stock',
      color: '#print',
      margin: '0.5em top',
      preset: 'home-menu',
    },
    Popover: {
      radius: { '': '2r', 'brand=night': '0.25x', 'brand=soft': '1r' },
      font: { '': true, 'brand=night': 'Georgia', 'brand=soft': 'monospace' },
      fill: '#stock',
      color: '#print',
      border: '#print',
    },
    Trigger: {
      font: { '': true, 'brand=night': 'Georgia', 'brand=soft': 'monospace' },
    },
  },
  elements: { Shop: 'div', Stamp: 'span' },
});

const Toggle = tasty(CheckLabel, {
  styles: {
    justifyContent: 'center',
    flow: 'row wrap',
    margin: '0.7em top',
    Status: { color: '#secondary', preset: 'home-inline' },
  },
  elements: { Status: 'span' },
});
const Feature = tasty(Spread, {
  styles: { padding: '$edge left right, $section-space bottom' },
});

// Browser support is constant for the lifetime of the page. The preview
// itself uses @supports, this snapshot only annotates the source.
const subscribe = () => () => undefined;
const supportsScoop = () => CSS.supports('corner-shape', 'scoop');

export default function BrandExample() {
  const [brand, setBrand] = useState<keyof typeof brands>('sundae');
  const [scooped, setScooped] = useState(true);
  const supported = useSyncExternalStore(subscribe, supportsScoop, () => false);
  const active = scooped && supported;

  return (
    <>
      <System
        aria-labelledby="brand-title"
        id="tokens"
        mods={{ reverse: true }}
      >
        <div>
          <Label>03 / Design systems</Label>
          <Heading id="brand-title">
            Now rebrand
            <br />
            the whole thing.
          </Heading>
          <Copy>
            Change the tokens, type preset and shape for one instance. The other
            fields keep their look. Typed props let you choose which parts a
            teammate or agent can restyle.
          </Copy>
          <Copy>
            Try <strong>scooped corners</strong>. A single{' '}
            <InlineCode>@supports</InlineCode> check gives browsers that support
            the shape a playful cutout. The others keep their rounded corners.
          </Copy>
          <More href="/docs/design-system">Build a design system ↗</More>
        </div>
        <Designer>
          <Menu mods={{ brand, scooped }}>
            <Menu.Shop>
              {brands[brand].name}
              <Menu.Stamp aria-hidden>{brands[brand].stamp}</Menu.Stamp>
            </Menu.Shop>
            <FlavorField id="brand-flavor" branded />
          </Menu>
          <Switcher
            label="Change the brand of this instance"
            value={brand}
            options={brandOptions}
            onChange={(value) => setBrand(value as keyof typeof brands)}
          />
          <Toggle>
            <Checkbox
              type="checkbox"
              checked={scooped}
              onChange={(event) => setScooped(event.target.checked)}
            />
            Scooped corners
            <Toggle.Status aria-live="polite">
              {!scooped ? 'Off' : supported ? 'Supported' : 'Rounded corners'}
            </Toggle.Status>
          </Toggle>
        </Designer>
      </System>
      <Feature id="code-showcase">
        <div>
          <Heading>
            New CSS.
            <br />
            Same state map.
          </Heading>
          <Copy>
            The default state <InlineCode>{"''"}</InlineCode> gives the menu
            rounded corners. When the browser supports{' '}
            <InlineCode>corner-shape: scoop</InlineCode>, the{' '}
            <InlineCode>@scoop</InlineCode> query and the{' '}
            <InlineCode>scooped</InlineCode> toggle together change the shape
            and radius.
          </Copy>
          <Copy>
            Define CSS functions with <InlineCode>@function</InlineCode>,
            register custom properties with <InlineCode>@property</InlineCode>{' '}
            or package your own units, aliases and style handlers in a plugin.
          </Copy>
          <More href="/docs/plugins">Extend Tasty ↗</More>
        </div>
        <Panel>
          <Caption>
            Menu.tsx <Caption.Description>Feature query</Caption.Description>
          </Caption>
          <Lines>
            <Line>{"'@scoop':"}</Line>
            <Line>
              {'  '}
              <Line.Value>'@supports(corner-shape: scoop)'</Line.Value>,
            </Line>
            <Line>{'radius: {'}</Line>
            <Line mods={{ active: !active }}>
              {"  '': "}
              <Line.Value>'2r'</Line.Value>,
            </Line>
            <Line mods={{ active }}>
              {"  '@scoop & scooped': "}
              <Line.Value>'4r'</Line.Value>,
            </Line>
            <Line>{'},'}</Line>
            <Line>{'cornerShape: {'}</Line>
            <Line mods={{ active: !active }}>
              {"  '': "}
              <Line.Value>'round'</Line.Value>,
            </Line>
            <Line mods={{ active }}>
              {"  '@scoop & scooped': "}
              <Line.Value>'scoop'</Line.Value>,
            </Line>
            <Line>{'},'}</Line>
          </Lines>
        </Panel>
      </Feature>
    </>
  );
}
