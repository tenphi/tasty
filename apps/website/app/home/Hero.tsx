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
    Heart: {
      display: 'inline-block',
      width: '0.91em',
      verticalAlign: '-0.04em',
      transform: 'rotate(-9deg)',
      svgFill: '#danger',
    },
    Glint: { stroke: '#paper' },
    Decision: {
      display: 'block',
      preset: 'home-decision',
      whiteSpace: { '': 'nowrap', '@phone': 'normal' },
      width: { '': 'auto', '@phone': '62vw' },
    },
    AI: { color: '#paint' },
    Wins: { position: 'relative' },
    Stroke: {
      display: 'flex',
      position: 'absolute',
      color: '#danger',
      inset: '0.025em left, -0.05em bottom',
      width: '100%',
      height: '0.18em',
    },
  },
  elements: {
    Heart: 'svg',
    AI: 'span',
    Decision: 'span',
    Wins: 'span',
    Stroke: 'span',
  },
});

const Drawing = tasty({
  styles: {
    position: 'absolute',
    inset: { '': '-0.05em top, 0 right', '@phone': '0 bottom, -1vw right' },
    width: { '': 'min(26.3vw, clamp(33x, 36vh, 40x))', '@phone': '27vw' },
    pointerEvents: 'none',
    Artwork: { overflow: 'visible' },
    Paper: { svgFill: '#paper' },
    Ink: { svgFill: '#ink' },
    Paint: { svgFill: '#paint' },
    Tint: { svgFill: '#paper+#paint.16' },
    Spark: { svgFill: '#danger' },
    Star: { svgFill: '#danger', stroke: '#ink' },
    Outline: { stroke: '#ink' },
    Shine: { stroke: '#knockout' },
    // Each nested step adds the same movement, so the tip travels farthest.
    Step: {
      $spread: { '': '-4.4%', '@phone': '-2.9%' },
      transition:
        'transform ($transition * 5) cubic-bezier(0.2, 0.9, 0.26, 1.15)',
      transform: {
        '': 'none',
        '@root(:has([data-element="HoverColor"] [data-hovered])) & !@reduce-motion':
          'translate($spread, -1.6%) rotate(-1.25deg)',
      },
    },
  },
});

const Deck = tasty(Copy, {
  styles: {
    preset: 'home-deck',
    textWrap: 'pretty',
    width: {
      '': 'max min(62vw, 96x)',
      '@phone': '100%',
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
        <Title aria-label="CSS loves AI. You decide what wins.">
          CSS{' '}
          <Title.Heart viewBox="0 0 94 86" aria-hidden="true">
            <path d="M46 83C38 77 5 51 3 28C1 12 10 3 22 3C34 2 43 12 47 23C55 8 65 1 77 4C92 8 94 24 88 37C81 54 62 72 49 83Q48 85 46 83Z" />
            <path
              data-element="Glint"
              d="M14 28Q12 16 22 14M16 36L17 38"
              strokeWidth="4"
              strokeLinecap="round"
              fill="none"
            />
          </Title.Heart>{' '}
          <Title.AI>AI.</Title.AI>{' '}
          <Title.Decision>
            You decide what{' '}
            <Title.Wins>
              wins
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
            </Title.Wins>
            .
          </Title.Decision>
        </Title>
        <Drawing>
          <svg
            aria-hidden="true"
            width="100%"
            data-element="Artwork"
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
              <g transform="translate(178 79) rotate(24)">
                <use href="#t-arrow" data-element="Paper" />
                <use href="#t-arrow" fill="url(#t-dots)" />
              </g>
              <g data-element="Step">
                <use
                  href="#t-arrow"
                  transform="translate(151 66) rotate(18)"
                  data-element="Paper"
                />
                <g data-element="Step">
                  <use
                    href="#t-arrow"
                    transform="translate(125 56) rotate(13)"
                    data-element="Tint"
                  />
                  <g data-element="Step">
                    <use
                      href="#t-arrow"
                      transform="translate(98 49) rotate(7)"
                      data-element="Paper"
                    />
                    <g data-element="Step">
                      <use
                        href="#t-arrow"
                        transform="translate(71 46) rotate(2)"
                        data-element="Ink"
                      />
                      <g data-element="Step">
                        <g transform="translate(40 45) rotate(-5)">
                          <use href="#t-arrow" data-element="Paint" />
                          <path
                            d="m16 27 15 65m2 9 2 9"
                            data-element="Shine"
                            strokeLinecap="round"
                            strokeWidth="4"
                          />
                        </g>
                        <path
                          d="M26 32 12 21M43 24 40 7M19 48 4 48"
                          strokeLinecap="round"
                          strokeWidth="5"
                        />
                      </g>
                    </g>
                  </g>
                </g>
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
        <Deck.Intro>
          Tasty is an AI-ready, runtime-capable styling engine for design
          systems.
        </Deck.Intro>{' '}
        Define how your components behave. Give developers and AI agents the
        freedom to extend them while preserving your decisions.
      </Deck>
    </Billboard>
  );
}
