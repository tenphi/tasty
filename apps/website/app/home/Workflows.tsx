import { tasty } from '@tastyle/react';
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
        <More href="/docs/agents">Set up your agent ↗</More>
      </div>
      <div>
        <Subheading>For you</Subheading>
        <Copy>
          TypeScript suggests your tokens and presets. The{' '}
          <Link href="https://github.com/tenphi/tasty/tree/main/packages/eslint-plugin">
            ESLint and oxlint plugin
          </Link>{' '}
          catches a typo like <InlineCode>#dangre</InlineCode> in the editor and
          CI.
        </Copy>
        <Agent>
          <Subheading>For your agent</Subheading>
          <Copy>
            Tasty installs its own guides for agents, plus tools to read your
            project’s config, preview generated CSS and check that your lint
            rules match.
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
  styles: {
    border: '#line top',
    alignItems: 'start',
    gridColumns: { '!@mobile': 'minmax(0, 46fr) minmax(0, 48fr)' },
  },
});

const Ways = tasty(Subheading, {
  styles: { textWrap: 'balance', margin: '1em bottom' },
});

const Details = tasty({
  as: 'details',
  styles: {
    border: { _: '#ink top', ':last-child': '#ink top bottom' },
    padding: { _: 0, '[open]': '1.4em bottom' },
    Summary: {
      display: 'flex',
      justifyContent: 'space-between',
      gap: '1em',
      alignItems: 'baseline',
      cursor: 'pointer',
      preset: 'home-summary',
      padding: '0.8em 0',
      listStyle: 'none',
    },
    Description: {
      display: 'block',
      preset: 'home-body',
      color: '#secondary',
      margin: '0.25em top',
    },
    Plus: { hide: { _: false, '[open]': true } },
    Minus: { hide: { _: true, '[open]': false } },
  },
  elements: {
    Summary: 'summary',
    Description: 'span',
    Plus: 'span',
    Minus: 'span',
  },
});

function Summary({ title, children }: { title: string; children: string }) {
  return (
    <Details.Summary>
      <span>
        {title}
        <Details.Description>{children}</Details.Description>
      </span>
      <Details.Plus aria-hidden>+</Details.Plus>
      <Details.Minus aria-hidden>−</Details.Minus>
    </Details.Summary>
  );
}

export function Shipping() {
  return (
    <Production id="in-the-wild">
      <div>
        <Label>06 / Runtime capability</Label>
        <Heading>Generate CSS when you know what it should be.</Heading>
        <Copy>
          Some decisions are known before you build. Others depend on a request,
          a customer or a component you haven’t designed yet. Tasty lets you
          choose where those decisions become CSS.
        </Copy>
        <More href="/docs/runtime-benchmarks">Runtime benchmarks ↗</More>
      </div>
      <div>
        <Ways>One styling language. Three ways to ship it.</Ways>
        <Details>
          <Summary title="At build time">
            Ship ordinary CSS. Use it with any framework.
          </Summary>
          <Copy>
            Generate a stylesheet and class names in Node with{' '}
            <InlineCode>@tastyle/compiler/zero</InlineCode>, or let your bundler
            extract CSS with{' '}
            <Link href="/docs/tasty-static">
              <InlineCode>tastyStatic()</InlineCode>
            </Link>
            . The result works even in plain HTML.
          </Copy>
          <More href="/docs/node">Generate CSS at build time ↗</More>
        </Details>
        <Details>
          <Summary title="On the server">
            Generate styles for each request and stream them with your HTML.
          </Summary>
          <Copy>
            Choose a customer’s theme when the request arrives. In Next.js or
            Astro, components that render only on the server can ship without a
            client styling runtime.
          </Copy>
          <More href="/docs/server">Read the SSR guide ↗</More>
        </Details>
        <Details>
          <Summary title="In the browser">
            Keep composition open for decisions only your application can make.
          </Summary>
          <Copy>
            Let people combine components in a dashboard editor. As React
            renders each combination, <InlineCode>tasty()</InlineCode> generates
            CSS and reuses the same class for identical styles.
          </Copy>
          <More href="/docs/react-api">Explore the React API ↗</More>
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
    color: { _: '#ink', ':hover': '#paint' },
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
        <Install.Command>pnpm add @tastyle/react</Install.Command>
      </Install>
    </Closing>
  );
}
