// Guess first, then open a question. Notice which answer closes.
// Change the expanded color in Trigger. What else inherits it?
import { tasty } from '@tenphi/tasty';
import { OwnerProvider } from '@uniaria/react';
import { useDisclosure } from '@uniaria/react/disclosure';
import { useDisclosureGroup } from '@uniaria/react/disclosure-group';

const Quiz = tasty({
  styles: {
    recipe: 'stage panel',
    gap: '1x',
    Title: { preset: 'title', padding: '1x bottom' },
  },
  elements: { Title: 'strong' },
});

const Question = tasty({
  styles: {
    border: '#border top',
    Heading: { margin: 0 },
    Trigger: {
      recipe: 'row',
      justifyContent: 'space-between',
      width: '100%',
      border: 'none',
      cursor: 'pointer',
      padding: '1.5x 0',
      preset: 'control',
      textAlign: 'left',
      color: { '': '#text', expanded: '#accent-text' },
      fill: { '': '#clear', '@own(hovered)': '#accent-text.06' },
      outline: {
        '': 'none',
        '@own(focus-visible)': '1ow #accent-text / 0.25x',
      },
    },
    Plus: {
      transform: { '': 'none', expanded: 'rotate(45deg)' },
      preset: 't1m',
    },
    Panel: { preset: 't3', color: '#text-soft' },
  },
  elements: { Heading: 'h3', Plus: 'span' },
});

function Riddle({ title, answer }: { title: string; answer: string }) {
  const { parts } = useDisclosure({ value: title });
  return (
    <Question {...parts.root}>
      <Question.Heading>
        <button {...parts.trigger}>
          {title}
          <Question.Plus aria-hidden>+</Question.Plus>
        </button>
      </Question.Heading>
      <div {...parts.panel}>{answer}</div>
    </Question>
  );
}

export function App() {
  const quiz = useDisclosureGroup({});
  return (
    <Quiz {...quiz.parts.root}>
      <Quiz.Title>Pop quiz</Quiz.Title>
      <OwnerProvider owner={quiz}>
        <Riddle
          title="Two states match. Who wins?"
          answer="For one property, the last matching entry in its state map wins."
        />
        <Riddle
          title="How much is 3x?"
          answer="Three times $gap. In this playground that’s 3 × 8px, or 24px."
        />
        <Riddle
          title="What does #accent-text.12 mean?"
          answer="The accent text color at 12% opacity. Try it in the hover rule."
        />
      </OwnerProvider>
    </Quiz>
  );
}
