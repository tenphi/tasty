import { tasty } from '@tastyle/react';

export const Row = tasty({
  styles: { display: 'flex', alignItems: 'center', gap: '0.6em' },
});

export const Pair = tasty({
  styles: {
    display: 'grid',
    gridColumns: {
      _: 'minmax(0, 44fr) minmax(0, 50fr)',
      reverse: 'minmax(0, 50fr) minmax(0, 44fr)',
      '@mobile': 'minmax(0, 1fr)',
    },
    gap: { _: 'min(6.6vw, 10x)', '@tablet': '5vw', '@mobile': '6vw' },
    alignItems: 'center',
  },
});

export const Spread = tasty(Pair, {
  as: 'section',
  styles: { padding: '$section-space $edge' },
});

export const Label = tasty({
  styles: {
    preset: 'home-label',
    color: 'inherit',
    margin: 'clamp(2x, 2vw, 3x) bottom',
  },
});

export const Heading = tasty({
  as: 'h2',
  styles: { preset: 'home-heading', margin: 0, textWrap: 'balance' },
});

export const Subheading = tasty({
  as: 'h3',
  styles: { preset: 'home-subheading', margin: 0 },
});

export const Copy = tasty({
  as: 'p',
  styles: {
    preset: 'home-body',
    color: '#secondary',
    textWrap: 'pretty',
    margin: { _: '0.8em top', ':first-child': 0 },
  },
});

export const InlineCode = tasty({
  as: 'code',
  styles: { preset: 'home-inline', color: 'inherit' },
});

export const Link = tasty({
  as: 'a',
  styles: {
    preset: 'home-action',
    color: { _: '#ink', ':hover': '#paint' },
    textDecoration: 'underline',
    textUnderlineOffset: '0.22em',
    textDecorationThickness: '1bw',
  },
});

export const More = tasty(Link, {
  styles: {
    display: 'inline-block',
    preset: 'home-link',
    margin: '1.25em top',
  },
});

export const Action = tasty({
  as: 'a',
  styles: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: { _: '0.9em', '@phone': '0.35em' },
    padding: { _: '0.8em 1.3em', '@phone': '0.8em 1em' },
    radius: '8em',
    color: { _: '#paper', ':hover': '#knockout' },
    fill: { _: '#ink', ':hover': '#paint' },
    whiteSpace: 'nowrap',
    preset: 'home-action',
    textDecoration: 'none',
  },
});

export function GetStarted() {
  return (
    <Action href="/docs/install">
      Get started <span aria-hidden="true">→</span>
    </Action>
  );
}

export const Button = tasty({
  as: 'button',
  styles: {
    border: 0,
    font: true,
    preset: 'home-button',
    padding: '0.6em 0.9em',
    height: { _: 'min 4.25x', '@media(pointer: coarse)': 'min 5.5x' },
    radius: '4em',
    cursor: 'pointer',
    textDecoration: 'none',
    color: { _: '#secondary', selected: '#paper' },
    fill: { _: '#clear', hovered: '#paint.08', selected: '#ink' },
    outline: { _: 'none', 'focus-visible': '1ow #ink / 0.25x' },
  },
});

export const Panel = tasty({
  styles: {
    preset: 'home-code',
    fill: '#panel',
    color: '#ink',
    radius: '1.2r',
    overflow: 'hidden',
  },
});

export const Caption = tasty(Row, {
  styles: {
    justifyContent: 'space-between',
    padding: '0.85em 1.3em',
    border: { _: '#line bottom', '!:first-child': '#line top bottom' },
    Description: { color: '#secondary', preset: 'home-caption' },
  },
  elements: { Description: 'span' },
});

export const Lines = tasty({
  as: 'pre',
  styles: {
    preset: 'home-code',
    margin: 0,
    padding: '0.8em 0',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
  },
});

export const Line = tasty({
  as: 'span',
  styles: {
    display: 'block',
    padding: '0 1.3em',
    '#marker': {
      _: '#paint',
      invalid: '#error',
      focus: '#focus',
      neutral: '#secondary',
    },
    shadow: { _: 'none', active: 'inset 0.375x 0 #marker' },
    fill: { _: '#clear', active: '#marker.09' },
    Value: { color: { _: '#literal', active: '#ink' } },
  },
  elements: { Value: 'span' },
});
