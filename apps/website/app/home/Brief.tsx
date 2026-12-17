import { tasty } from '@tenphi/tasty';
import { IconPointerFilled, IconSparklesFilled } from '@tabler/icons-react';
import Select from '../ui/Select';
import { Heading, Row } from './ui';

const Brief = tasty({
  as: 'section',
  styles: {
    padding: { '': '$demo-space $edge', '@mobile': '5vw $edge' },
    border: '#ink top',
  },
});

const Message = tasty({
  styles: {
    display: 'grid',
    gridColumns: {
      '': 'min(11vw, 17x) 1fr',
      '@tablet': '13vw 1fr',
      '@mobile': 'max(8x, 17vw) 1fr',
    },
    alignItems: 'center',
    margin: { '': 0, ':last-child': 'min(2vw, 2.2vh, 3x) top' },
  },
});

const Byline = tasty(Row, {
  styles: {
    preset: 'home-byline',
    gap: '0.45em',
    Icon: { color: '#paint', display: 'flex' },
  },
  elements: { Icon: 'span' },
});

const Request = tasty(Heading, {
  styles: {
    preset: 'home-request',
    textWrap: 'wrap',
    width: { '': 'auto', '@phone': 'max 10.5em' },
    Red: { position: 'relative', color: '#danger' },
    Underline: {
      display: 'flex',
      position: 'absolute',
      inset: '0.035em left, -0.07em bottom',
      width: '104%',
      height: '0.2em',
    },
  },
  elements: { Red: 'span', Underline: 'span' },
});

const Choice = tasty({
  element: 'HoverColor',
  as: 'span',
  styles: {
    Trigger: {
      display: 'inline-flex',
      border: 0,
      font: true,
      preset: 'home-request',
      cursor: 'pointer',
      alignItems: 'center',
      position: 'relative',
      gap: '0.105em',
      radius: '0.145em',
      fill: '#paint',
      color: '#knockout',
      padding: {
        '': '0.02em 0.18em 0.09em 0.13em',
        '@phone': '0.095em 0.23em 0.15em',
      },
      margin: '0 0.04em',
      shadow: { '': 'none', '@own(hovered)': '0 0.055em 0 #control-shadow' },
      outline: { '': 'none', '@own(focus-visible)': '1ow #ink / 0.5x' },
    },
  },
});

const Swatch = tasty({
  as: 'span',
  styles: {
    width: '1.1em',
    height: '1.1em',
    radius: 'round',
    fill: {
      '': '#blue',
      'accent=mint': '#mint',
      'accent=plum': '#plum',
      'accent=pink': '#pink',
    },
  },
});

const Reply = tasty({
  as: 'code',
  styles: { preset: 'home-response', Value: { color: '#paint' } },
  elements: { Value: 'span' },
});

export const edits = {
  blue: { fill: { hovered: '#blue.12' } },
  mint: { fill: { hovered: '#mint.12' } },
  plum: { fill: { hovered: '#plum.12' } },
  pink: { fill: { hovered: '#pink.12' } },
};
export type Accent = keyof typeof edits;

const accents = Object.keys(edits).map((value) => ({
  value,
  label: value,
  icon: <Swatch aria-hidden="true" mods={{ accent: value }} />,
}));

export interface BriefProps {
  accent: Accent;
  onAccent: (accent: Accent) => void;
}

export default function Handoff({ accent, onAccent }: BriefProps) {
  return (
    <Brief id="how-it-works" aria-label="Interactive example">
      <Message>
        <Byline>
          <IconPointerFilled aria-hidden size="1.35em" />
          You
        </Byline>
        <Request>
          Make hover{' '}
          <Choice>
            <Select
              id="hover-color"
              label="Change the hover color"
              options={accents}
              value={accent}
              onChange={(value) => onAccent(value as Accent)}
            >
              {accent}
              <svg width=".35em" viewBox="0 0 32 23" aria-hidden="true">
                <path
                  d="m3 5 13 13L29 5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="5.6"
                />
              </svg>
            </Select>
          </Choice>
          . Keep errors{' '}
          <Request.Red>
            red
            <Request.Underline>
              <svg
                width="100%"
                height="100%"
                viewBox="0 0 152 24"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  d="M3 16Q63-3 149 8Q104 6 46 20Q90 10 143 14"
                  stroke="currentColor"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="5"
                />
              </svg>
            </Request.Underline>
          </Request.Red>
          .
        </Request>
      </Message>
      <Message>
        <Byline>
          <Byline.Icon>
            <IconSparklesFilled aria-hidden size="1.35em" />
          </Byline.Icon>
          Agent
        </Byline>
        <Reply aria-live="polite">
          {'fill: { hovered: '}
          <Reply.Value>{`'${edits[accent].fill.hovered}'`}</Reply.Value>
          {' }'}
        </Reply>
      </Message>
    </Brief>
  );
}
