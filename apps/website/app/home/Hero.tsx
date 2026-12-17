import { tasty } from '@tenphi/tasty';
import { Copy, Heading } from './ui';

const Billboard = tasty({
  as: 'section',
  styles: {
    padding: {
      '': 'min(4.5vw, clamp(4x, 15vh - 11x, 7x)) $edge min(4vw, clamp(3.5x, 12vh - 8.5x, 6x))',
      '@phone': '7vw $edge 6vw',
    },
  },
});

const Lead = tasty({ styles: { position: 'relative' } });

const Title = tasty(Heading, {
  as: 'h1',
  styles: {
    preset: 'home-title',
    whiteSpace: 'nowrap',
    Plus: {
      display: 'inline-block',
      color: '#danger',
      transform: 'rotate(-9deg)',
    },
    AI: { color: '#paint' },
    Rules: { position: 'relative' },
    Stroke: {
      display: 'flex',
      position: 'absolute',
      color: '#danger',
      inset: '0.025em left, -0.05em bottom',
      width: '100%',
      height: '0.18em',
    },
  },
  elements: { Plus: 'span', AI: 'span', Rules: 'span', Stroke: 'span' },
});

const Drawing = tasty({
  styles: {
    position: 'absolute',
    inset: { '': '-0.05em top, 0 right', '@phone': '-30vw bottom, -1vw right' },
    width: { '': 'min(26.3vw, clamp(33x, 36vh, 40x))', '@phone': '25vw' },
    pointerEvents: 'none',
    Paper: { svgFill: '#paper' },
    Ink: { svgFill: '#ink' },
    Paint: { svgFill: '#paint' },
    Tint: { svgFill: '#paper+#paint.16' },
    Spark: { svgFill: '#danger' },
    Star: { svgFill: '#danger', stroke: '#ink' },
    Outline: { stroke: '#ink' },
    Shine: { stroke: '#knockout' },
    transition: { '': 'transform', '@reduce-motion': 'none' },
    transform: {
      '': 'none',
      '@root(:has([data-element="HoverColor"] [data-hovered])) & !@reduce-motion':
        'translate(-0.75x, -0.5x) rotate(-4deg)',
    },
  },
});

const Deck = tasty(Copy, {
  styles: {
    preset: 'home-deck',
    width: {
      '': 'max min(62vw, 96x)',
      '@tablet': 'max 69vw',
      '@phone': 'max 64vw',
    },
    margin: { '': 'min(3.35vw, 4.3vh, 5x) top', '@phone': '5vw top' },
    Intro: { color: '#ink' },
  },
  elements: { Intro: 'strong' },
});

export default function Hero() {
  return (
    <Billboard>
      <Lead>
        <Title>
          You <Title.Plus>+</Title.Plus> <Title.AI>AI.</Title.AI>
          <br />
          One set of{' '}
          <Title.Rules>
            rules
            <Title.Stroke>
              <svg
                width="100%"
                height="100%"
                viewBox="0 0 202 20"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path
                  d="M4 13 Q100 -1 197 8 Q148 5 88 15"
                  stroke="currentColor"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="5"
                />
              </svg>
            </Title.Stroke>
          </Title.Rules>
          .
        </Title>
        <Drawing>
          <svg
            aria-hidden="true"
            width="100%"
            viewBox="0 0 282 270"
            fill="none"
          >
            <defs>
              <path
                id="t-arrow"
                d="M0 0 34 150 63 114 94 166 119 151 87 100 134 94Z"
                strokeLinejoin="round"
                strokeWidth="4.3"
              />
              <path
                id="t-glint"
                d="M0-24Q3 -3 19 0Q3 3 0 24Q-3 3 -19 0Q-3 -3 0 -24Z"
              />
              <pattern
                id="t-dots"
                width="4.8"
                height="4.8"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(32)"
              >
                <circle cx="2" cy="2" r="1.1" data-element="Ink" />
              </pattern>
            </defs>
            <g data-element="Outline">
              <g>
                <use
                  href="#t-arrow"
                  transform="translate(178 79) rotate(24)"
                  data-element="Paper"
                />
                <use
                  href="#t-arrow"
                  transform="translate(178 79) rotate(24)"
                  fill="url(#t-dots)"
                />
                <use
                  href="#t-arrow"
                  transform="translate(151 66) rotate(18)"
                  data-element="Paper"
                />
                <use
                  href="#t-arrow"
                  transform="translate(125 56) rotate(13)"
                  data-element="Tint"
                />
                <use
                  href="#t-arrow"
                  transform="translate(98 49) rotate(7)"
                  data-element="Paper"
                />
                <use
                  href="#t-arrow"
                  transform="translate(71 46) rotate(2)"
                  data-element="Ink"
                />
              </g>
              <g transform="translate(40 45) rotate(-5)">
                <use href="#t-arrow" data-element="Paint" />
                <path
                  d="m16 27 15 65m2 9 2 9"
                  data-element="Shine"
                  strokeLinecap="round"
                  strokeWidth="4"
                />
              </g>
              <g strokeLinecap="round" strokeWidth="5">
                <path d="M26 32 12 21M43 24 40 7M19 48 4 48" />
              </g>
            </g>
            <use
              href="#t-glint"
              transform="translate(222 38) scale(1.48)"
              data-element="Star"
              strokeWidth="2.2"
            />
            <use href="#t-glint" x="51" y="226" data-element="Spark" />
            <use
              href="#t-glint"
              transform="translate(28 204) scale(.5)"
              data-element="Ink"
            />
            <use
              href="#t-glint"
              transform="translate(252 65) scale(.54)"
              data-element="Ink"
            />
          </svg>
        </Drawing>
      </Lead>
      <Deck>
        <Deck.Intro>Tasty is a styling engine for design systems.</Deck.Intro>{' '}
        You decide which states win. Your AI agent can look up tokens, edit one
        state and inspect the CSS Tasty generates.
      </Deck>
    </Billboard>
  );
}
