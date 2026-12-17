import { tasty } from '@tenphi/tasty';
import NextLink from 'next/link';
import {
  Copy,
  GetStarted,
  Heading,
  InlineCode,
  Label,
  Link,
  More,
  Row,
  Spread,
  Subheading,
} from './ui';

const Agent = tasty({
  styles: {
    border: '#line top',
    margin: '1.5em top',
    padding: '1.5em top',
  },
});

const Tools = tasty({
  as: 'dl',
  styles: {
    display: 'grid',
    gridColumns: 'max-content 1fr',
    gap: '0.75em 1.4em',
    margin: '1.5em top',
    preset: 'home-note',
    alignItems: 'baseline',
    Command: { color: '#paint' },
    Task: { margin: 0 },
  },
  elements: { Command: 'dt', Task: 'dd' },
});

export function Workflows() {
  return (
    <Spread id="guardrails">
      <div>
        <Label>05 / Human + AI</Label>
        <Heading>
          The next prompt
          <br />
          can be shorter.
        </Heading>
        <Copy>
          Your team already named the colors, defined the spacing and decided
          how errors look. Give your agent access to those decisions.
        </Copy>
        <More href="https://github.com/tenphi/tasty#ai-coding-agents">
          Set up your agent ↗
        </More>
      </div>
      <div>
        <Subheading>For you</Subheading>
        <Copy>
          TypeScript suggests your tokens and presets. The{' '}
          <Link href="https://github.com/tenphi/eslint-plugin-tasty">
            ESLint and oxlint plugin
          </Link>{' '}
          catches a typo like <InlineCode>#dangre</InlineCode> in the editor and
          CI.
        </Copy>
        <Agent>
          <Subheading>For your agent</Subheading>
          <Copy>
            Tasty ships an <Link href="/docs/ai-agents">agent brief</Link> and
            tools to read your project’s config, preview generated CSS and check
            that your lint rules match.
          </Copy>
          <Tools>
            <Tools.Command>
              <InlineCode>tasty:config</InlineCode>
            </Tools.Command>
            <Tools.Task>Find a token</Tools.Task>
            <Tools.Command>
              <InlineCode>tasty:styles</InlineCode>
            </Tools.Command>
            <Tools.Task>Inspect the CSS</Tools.Task>
            <Tools.Command>
              <InlineCode>tasty:config-sync</InlineCode>
            </Tools.Command>
            <Tools.Task>Check for drift</Tools.Task>
          </Tools>
        </Agent>
      </div>
    </Spread>
  );
}

const Production = tasty(Spread, {
  styles: { border: '#line top', alignItems: 'start' },
});

const Details = tasty({
  as: 'details',
  styles: {
    border: { '': '#ink top', ':last-child': '#ink top bottom' },
    padding: { '': 0, '[open]': '1.4em bottom' },
    Summary: {
      display: 'flex',
      justifyContent: 'space-between',
      gap: '1em',
      alignItems: 'center',
      cursor: 'pointer',
      preset: 'home-summary',
      padding: '0.8em 0',
      listStyle: 'none',
    },
    Plus: { hide: { '': false, '[open]': true } },
    Minus: { hide: { '': true, '[open]': false } },
  },
  elements: { Summary: 'summary', Plus: 'span', Minus: 'span' },
});

function Summary({ children }: { children: string }) {
  return (
    <Details.Summary>
      {children}
      <Details.Plus aria-hidden>+</Details.Plus>
      <Details.Minus aria-hidden>−</Details.Minus>
    </Details.Summary>
  );
}

export function Shipping() {
  return (
    <Production id="in-the-wild">
      <div>
        <Label>06 / In production</Label>
        <Heading>
          Your rules.
          <br />
          Any framework.
        </Heading>
        <Copy>
          Write state maps once. Generate CSS as a separate build step, or use
          Tasty’s component API in React.
        </Copy>
        <Copy>
          Tasty powers 100+ components in{' '}
          <Link href="https://github.com/cube-js/cube-ui-kit">Cube UI Kit</Link>
          , the design system behind{' '}
          <Link href="https://cube.dev/product/cube-cloud">Cube Cloud</Link>.
        </Copy>
        <More href="/docs/runtime-benchmarks">Runtime benchmarks ↗</More>
      </div>
      <div>
        <Details open>
          <Summary>At build time · Any framework</Summary>
          <Copy>
            Generate CSS in a standalone Node build with{' '}
            <InlineCode>@tenphi/tasty/zero</InlineCode>. Use the stylesheet and
            class names in any framework or plain HTML. No React or styling
            runtime required.
          </Copy>
          <Copy>
            Using a bundler?{' '}
            <Link href="/docs/tasty-static">
              <InlineCode>tastyStatic()</InlineCode>
            </Link>{' '}
            extracts CSS as you build.
          </Copy>
          <More href="/docs/tasty-static-setup#programmatic-api">
            Generate CSS at build time ↗
          </More>
        </Details>
        <Details>
          <Summary>React in the browser</Summary>
          <Copy>
            Use <InlineCode>tasty()</InlineCode> for components that take styles
            at runtime. Identical styles share a class, and Tasty generates CSS
            as components render.
          </Copy>
          <More href="/docs/react-api">Explore the React API ↗</More>
        </Details>
        <Details>
          <Summary>Streaming SSR &amp; Server Components</Summary>
          <Copy>
            Stream styles with your HTML in Next.js or Astro. Components that
            render only on the server can ship without a client styling runtime.
          </Copy>
          <More href="/docs/ssr">Read the SSR guide ↗</More>
        </Details>
      </div>
    </Production>
  );
}

const Closing = tasty({
  as: 'section',
  styles: {
    fill: '#paper+#paint.16',
    textAlign: 'center',
    padding: '$section-space $edge',
    preset: 'home-note',
  },
});
const Invitation = tasty(Heading, {
  styles: { preset: 'home-close', Dot: { color: '#paint' } },
  elements: { Dot: 'span' },
});
const Actions = tasty(Row, {
  styles: {
    preset: 'home-cta',
    justifyContent: 'center',
    flow: 'row wrap',
    gap: 'min(4vw, 5x)',
    margin: 'min(4vw, 5x) top, min(3vw, 3x) bottom',
  },
});
const PlaygroundLink = tasty({
  as: NextLink,
  styles: {
    color: { '': '#ink', ':hover': '#paint' },
    textDecoration: 'underline',
    textUnderlineOffset: '0.22em',
  },
});

const Install = tasty(InlineCode, {
  styles: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.7em',
    padding: '0.65em 1em',
    border: '#ink',
    radius: '1r',
    fill: '#paper',
    Prompt: { color: '#paint', userSelect: 'none' },
    Command: { userSelect: 'all' },
  },
  elements: { Prompt: 'span', Command: 'span' },
});

export function CallToAction() {
  return (
    <Closing>
      <Invitation>
        Bring your trickiest
        <br />
        component<Invitation.Dot>.</Invitation.Dot>
      </Invitation>
      <Actions>
        <GetStarted />
        <PlaygroundLink href="/playground">Open playground ↗</PlaygroundLink>
      </Actions>
      <Install>
        <Install.Prompt aria-hidden="true">$</Install.Prompt>
        <Install.Command>pnpm add @tenphi/tasty</Install.Command>
      </Install>
    </Closing>
  );
}
