import { tasty } from '@tastyle/react';
import { Copy, Heading, Label, Link, Row } from './ui';

const Experiment = tasty({
  as: 'section',
  styles: {
    fill: '#ink',
    color: '#paper',
    padding: '$section-space $edge',
    '#secondary': '#paper',
  },
});

const Question = tasty(Heading, { styles: { preset: 'home-question' } });
const Report = tasty({
  styles: {
    display: 'grid',
    gridColumns: { _: '55fr 36fr', '@mobile': '1fr' },
    alignItems: 'center',
    gap: 'min(7vw, 10x)',
    margin: 'min(4vw, 6x) 0',
  },
});

const Result = tasty(Row, {
  styles: {
    preset: 'home-result',
    flow: { _: 'column', '@mobile': 'row' },
    alignItems: { _: 'start', '@mobile': 'center' },
    gap: { _: '0.75em', '@mobile': '5vw' },
    Figure: { preset: 'home-stat', color: '#highlight' },
  },
  elements: { Figure: 'span' },
});

const Method = tasty(Row, {
  styles: {
    border: '#paper.35 top',
    padding: 'min(4vw, 4x) top',
    gap: 'min(4vw, 6x)',
    justifyContent: 'space-between',
    flow: { _: 'row', '@mobile': 'column' },
    alignItems: { _: 'center', '@mobile': 'start' },
    Note: {
      preset: 'home-note',
      width: 'max 50em',
      margin: 0,
      textWrap: 'balance',
    },
  },
  elements: { Note: 'p' },
});

const ResultsLink = tasty(Link, {
  styles: {
    color: { _: '#paper', ':hover': '#highlight' },
    preset: 'home-link',
    flexShrink: 0,
  },
});

export default function Benchmark() {
  return (
    <Experiment>
      <Label>04 / Agent benchmark</Label>
      <Question>Can an agent keep the rules?</Question>
      <Report>
        <div>
          <Copy>
            We gave Claude Code a React Aria ComboBox and a visual spec. A fresh
            session then had to rebrand one instance and make it respond to its
            container without editing the original component.
          </Copy>
          <Copy>
            Across Tailwind, Panda and StyleX, the agent wrote extra conditions
            to preserve state priorities in 12 of 18 customizations. With Tasty,
            it could edit the state maps directly.
          </Copy>
        </div>
        <Result>
          <Result.Figure>0</Result.Figure>
          <span>handwritten state guards in 12 Tasty customizations.</span>
        </Result>
      </Report>
      <Method>
        <Method.Note>
          Preliminary results from Tasty’s author, December 2026, with Tasty
          3.24.2. One component, two models, 30 runs.
        </Method.Note>
        <ResultsLink href="https://github.com/tenphi/styling-engine-benchmark/blob/main/RESULTS.md">
          Read the full results ↗
        </ResultsLink>
      </Method>
    </Experiment>
  );
}
