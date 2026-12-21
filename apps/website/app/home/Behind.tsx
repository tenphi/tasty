import { tasty } from '@tenphi/tasty';
import CubeLogo from './CubeLogo';
import { Copy, Heading, Label, Link, Pair, Row, Subheading } from './ui';

const Credits = tasty({
  as: 'section',
  styles: {
    border: '#line top',
    padding: '$section-space $edge',
    Dot: { color: '#paint' },
  },
  elements: { Dot: 'span' },
});

const Story = tasty(Pair, {
  styles: { alignItems: 'start', gap: { '@mobile': '5x' } },
});

const Creator = tasty(Row, {
  styles: {
    gap: { '': '1em', '@phone': '0.75em' },
    margin: '2em top',
    Byline: { preset: 'home-label', margin: '0.5em bottom' },
    Handle: { preset: 'home-note', color: '#secondary', margin: '0.6em top' },
  },
  elements: { Byline: 'div', Handle: 'div' },
});

const Profile = tasty(Link, {
  styles: { textDecoration: { '': 'none', ':hover': 'underline' } },
});

const Portrait = tasty({
  styles: {
    width: 'clamp(9x, 9vw, 14x)',
    aspectRatio: '1',
    flexShrink: 0,
    position: 'relative',
    fill: '#paper+#paint.18',
    border: '#ink',
    radius: '48% 52% 43% 57%',
    padding: '0.2em',
    transform: 'rotate(-6deg)',
    Face: {
      display: 'block',
      width: '100%',
      height: '100%',
    },
    Spark: {
      position: 'absolute',
      inset: '-0.3em right, -0.3em top',
      width: '29%',
      svgFill: '#danger',
      stroke: '#ink',
    },
  },
  elements: { Face: 'img', Spark: 'svg' },
});

const Article = tasty({
  as: 'article',
  styles: {
    margin: '1.25em top',
    padding: '1.25em top',
    border: '#line top',
    Time: { preset: 'home-label', color: '#secondary', margin: '0.6em bottom' },
    Title: { margin: 0, preset: 'home-summary', textWrap: 'balance' },
  },
  elements: { Time: 'div', Title: 'h4' },
});

const ArticleLink = tasty({
  as: 'a',
  styles: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '1em',
    justifyContent: 'space-between',
    color: { '': '#ink', ':hover': '#paint' },
    textDecoration: 'none',
    Arrow: { color: '#paint' },
  },
  elements: { Arrow: 'span' },
});

function Essay({
  href,
  title,
  minutes,
  children,
}: {
  href: string;
  title: string;
  minutes: number;
  children: string;
}) {
  return (
    <Article>
      <Article.Time>{minutes} min read</Article.Time>
      <Article.Title>
        <ArticleLink href={href}>
          {title}
          <ArticleLink.Arrow aria-hidden="true">↗</ArticleLink.Arrow>
        </ArticleLink>
      </Article.Title>
      <Copy>{children}</Copy>
    </Article>
  );
}

const Sponsor = tasty(Pair, {
  styles: {
    border: '#ink top',
    margin: 'min(6vw, 8x) top',
    padding: '2em top',
    gap: { '@mobile': '2x' },
  },
});

const SponsorCredit = tasty(Row, {
  styles: { preset: 'home-label', gap: '1.5em' },
});

const SponsorLink = tasty({
  as: 'a',
  styles: { color: { '': '#ink', ':hover': '#paint' } },
});

export default function BehindTasty() {
  return (
    <Credits id="behind-tasty">
      <Label>07 / Behind Tasty</Label>
      <Story>
        <div>
          <Heading>
            Years in the making.
            <br />
            Still evolving<Credits.Dot>.</Credits.Dot>
          </Heading>
          <Creator>
            <Portrait aria-hidden="true">
              <Portrait.Face src="/andrey-yamanov.svg" alt="" />
              <Portrait.Spark viewBox="0 0 32 32">
                <path
                  d="M15 1Q17 14 31 16Q18 17 16 31Q14 18 1 17Q14 14 15 1Z"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              </Portrait.Spark>
            </Portrait>
            <div>
              <Creator.Byline>Created by</Creator.Byline>
              <Subheading>
                <Profile href="https://tenphi.me/">
                  Andrey Yamanov <span aria-hidden="true">↗</span>
                </Profile>
              </Subheading>
              <Creator.Handle>@tenphi</Creator.Handle>
            </div>
          </Creator>
          <Copy>
            Principal UX/UI Engineer at Cube Dev. Creator of{' '}
            <Link href="https://github.com/tenphi/glaze">Glaze</Link>,{' '}
            <Link href="https://uniaria.tenphi.me/">UniAria</Link> and{' '}
            <Link href="https://harnesspm.tenphi.me/">harnesspm</Link>.
          </Copy>
        </div>
        <div>
          <Subheading>The thinking behind Tasty</Subheading>
          <Essay
            title="Why I spent years trying to make CSS states predictable"
            href="https://tenphi.me/blog/why-i-spent-years-trying-to-make-css-states-predictable/"
            minutes={8}
          >
            How a seemingly simple problem with hover and disabled states grew
            into a styling engine.
          </Essay>
          <Essay
            title="Runtime CSS-in-JS deserves a rehearing"
            href="https://tenphi.me/blog/runtime-css-in-js-deserves-a-rehearing/"
            minutes={18}
          >
            Why keeping composition open can be worth the cost, and when to
            generate CSS earlier.
          </Essay>
        </div>
      </Story>
      <Sponsor>
        <SponsorCredit>
          Sponsored by
          <SponsorLink href="https://cube.dev/" aria-label="Cube">
            <CubeLogo />
          </SponsorLink>
        </SponsorCredit>
        <div>
          <Copy>
            Tasty grew alongside{' '}
            <Link href="https://github.com/cube-js/cube-ui-kit">
              Cube UI Kit
            </Link>
            , a design system of more than 100 components powering{' '}
            <Link href="https://cube.dev/product/cube-cloud">Cube Cloud</Link>.
          </Copy>
        </div>
      </Sponsor>
    </Credits>
  );
}
