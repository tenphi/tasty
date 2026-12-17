'use client';

import { useState } from 'react';
import { useTabs } from '@uniaria/react/tabs';
import { renderStyles, mergeStyles, tasty, useStyles } from '@tenphi/tasty';
import Handoff, { edits, type Accent, type BriefProps } from './Brief';
import FlavorField, { fieldBorderWidth, type Flavor } from './FlavorField';
import {
  Button,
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
  Row,
  Spread,
} from './ui';

const fill = {
  '': '#field',
  hovered: '#ink.08',
  'focus-within': '#focus',
  invalid: '#danger',
  disabled: '#panel',
};
type State = keyof typeof fill;
const controls = {
  hovered: 'Hover',
  'focus-within': 'Focus',
  disabled: 'Disabled',
};
const names = { ...controls, invalid: 'Invalid', '': 'Default' };
const states = Object.keys(fill) as State[];

const Examples = tasty({
  as: 'section',
  styles: {
    display: 'grid',
    gridColumns: {
      '': 'repeat(2, minmax(0, 1fr))',
      '@phone': 'minmax(0, 1fr)',
    },
    border: '#ink top bottom',
  },
});

const Sample = tasty({
  styles: {
    '#result': {
      '': '#border',
      'result=hovered': '#paint',
      'result=focus-within': '#focus',
      'result=invalid': '#danger',
      'result=disabled': '#muted',
    },
    padding: {
      '': '$demo-space min(5.15vw, 8x) $demo-space $edge',
      ':last-child': '$demo-space $edge $demo-space min(5.15vw, 8x)',
      '@phone': '4vw $edge',
    },
    fill: { '': '#paper+#result.09', 'result=invalid': '#error-panel' },
    border: {
      '': 0,
      ':last-child': '#ink left',
      ':last-child & @phone': '#ink top',
    },
    transition: { '': 'fill', '@reduce-motion': 'none' },
    Note: {
      color: { '': '#secondary', 'result=invalid': '#error' },
      margin: 'clamp(1x, 1vw, 1.5x) top',
      preset: 'home-note',
    },
  },
  elements: { Note: 'div' },
});

const SampleHeading = tasty(Row, {
  styles: {
    preset: 'home-name',
    justifyContent: 'space-between',
    margin: 'clamp(1x, 1vw, 1.5x) bottom',
    Flags: {
      preset: 'home-state',
      display: 'flex',
      alignItems: 'center',
      gap: '0.55em',
    },
    Dot: {
      fill: '#result',
      radius: 'round',
      width: '0.75em',
      height: '0.75em',
    },
  },
  elements: { Flags: 'span', Dot: 'span' },
});

const Tools = tasty(Row, {
  styles: {
    justifyContent: 'space-between',
    flow: { '': 'row', '@phone': 'column' },
    alignItems: { '': 'center', '@phone': 'start' },
    padding: 'clamp(1.5x, 1.55vw, 3x) $edge',
    border: '#line bottom',
    preset: 'home-name',
    Options: {
      display: 'flex',
      gap: 'min(2.8vw, 4x)',
      justifyContent: 'space-between',
      width: { '': 'auto', '@phone': '100%' },
    },
  },
  elements: { Options: 'div' },
});

const Explanation = tasty(Spread, {
  styles: { alignItems: 'start' },
});

const views = [
  { key: 'states', textValue: 'State map' },
  { key: 'css', textValue: 'Generated CSS' },
];

const Tabs = tasty(Row, {
  styles: {
    gap: '0.5em',
    padding: '0 0.55em',
    border: '#line bottom',
    fill: '#panel',
  },
});

const Tab = tasty(Button, {
  styles: {
    preset: 'home-link',
    padding: '0.85em 0.75em',
    radius: 0,
    fill: { '': '#clear', hovered: '#paint.08' },
    textDecoration: 'none',
    color: {
      '': '#secondary',
      selected: '#ink',
      hovered: '#ink',
    },
    outline: { '': 'none', 'focus-visible': '1ow #ink / -1ow' },
    shadow: { '': 'none', selected: 'inset 0 -0.375x #ink' },
  },
});

function marker(state: State, active: boolean) {
  return {
    active,
    invalid: state === 'invalid',
    focus: state === 'focus-within',
    neutral: state === '' || state === 'disabled',
  };
}

interface InspectorProps {
  accent: Accent;
  winners: State[];
  className: string;
}

function Inspector({ accent, winners, className }: InspectorProps) {
  const hover = edits[accent].fill.hovered;
  const tabs = useTabs({ items: views, defaultValue: 'states' });

  return (
    <Panel {...tabs.parts.root}>
      <Tabs {...tabs.parts.list} aria-label="Inspect the field fill">
        {views.map(({ key, textValue }) => (
          <Tab key={key} {...tabs.getItemProps('tab', key)}>
            {textValue}
          </Tab>
        ))}
      </Tabs>
      <div {...tabs.getItemProps('panel', 'states')}>
        <Caption>
          Field.tsx <Caption.Description>Your component</Caption.Description>
        </Caption>
        <Lines>
          <Line>
            {"'$border-width': "}
            <Line.Value>{`'${fieldBorderWidth}'`}</Line.Value>,
          </Line>
          <Line>{"border: '#ink',"}</Line>
          <Line>{'fill: {'}</Line>
          {states.map((state) => (
            <Line
              key={state}
              mods={marker(
                state,
                state !== 'hovered' && winners.includes(state),
              )}
            >
              {`  ${state === '' || state === 'focus-within' ? `'${state}'` : state}: `}
              <Line.Value>{`'${fill[state]}'`}</Line.Value>,
            </Line>
          ))}
          <Line>{'},'}</Line>
        </Lines>
        <Caption>
          OrderField.tsx <Caption.Description>Agent edit</Caption.Description>
        </Caption>
        <Lines>
          <Line>{'tasty(Field, {'}</Line>
          <Line>{'  styles: {'}</Line>
          <Line mods={{ active: winners.includes('hovered') }}>
            {'    fill: { hovered: '}
            <Line.Value>{`'${hover}'`}</Line.Value>
            {' },'}
          </Line>
          <Line>{'  },'}</Line>
          <Line>{'})'}</Line>
        </Lines>
      </div>
      <div {...tabs.getItemProps('panel', 'css')}>
        <MatchingRules
          className={className}
          accent={accent}
          winners={winners}
        />
      </div>
    </Panel>
  );
}

function orderField(accent: Accent) {
  return mergeStyles({ fill }, edits[accent]);
}

function MatchingRules({ accent, winners, className }: InspectorProps) {
  // Match by token so the hover rule also works inside color-mix().
  const rules = renderStyles(orderField(accent), `.${className}`, {
    doubleSelector: true,
  });
  return (
    <div aria-live="polite">
      <Caption>
        Matching selectors <Caption.Description>CSS</Caption.Description>
      </Caption>
      {[...new Set(winners)].map((state) => {
        const token = state === 'hovered' ? accent : fill[state].slice(1);
        const rule = rules.find((rule) =>
          rule.declarations.includes(`var(--${token}-color)`),
        );
        if (!rule) return null;
        // Whitespace between :not() clauses would turn them into descendant selectors.
        const parts = rule.selector
          .replace(':where(', ':where(\n  ')
          .replace(/\)$/, '\n)')
          .split(/(?=:not\()/);
        return (
          <Lines key={state}>
            <Line mods={marker(state, true)}>
              {parts.map((part, index) => (
                <span key={part}>
                  {index > 0 && <wbr />}
                  {part}
                </span>
              ))}
              {` {\n  ${rule.declarations}\n}`}
            </Line>
          </Lines>
        );
      })}
    </div>
  );
}

export default function StateExample({ accent, onAccent }: BriefProps) {
  const [values, setValues] = useState<Flavor[]>(['Pistachio', 'Black cherry']);
  const [flags, setFlags] = useState({
    hovered: true,
    'focus-within': false,
    disabled: false,
  });
  const { className } = useStyles(orderField(accent));

  // CSS paints the fields. Only the captions and source highlights need
  // the name of the last matching branch.
  const samples = values.map((value) => {
    const mods = {
      ...flags,
      'focus-within': flags['focus-within'] && !flags.disabled,
      invalid: value === 'Black cherry',
    };
    const matches = states.filter((state) => state && mods[state]);
    return {
      value,
      mods,
      result: matches.at(-1) ?? '',
      caption: matches.map((state) => names[state]).join(' + ') || names[''],
    };
  });

  return (
    <>
      <Handoff accent={accent} onAccent={onAccent} />
      <Examples aria-label="Compare field states">
        {samples.map(({ value, mods, result, caption }, index) => {
          const id = `flavor-${index}`;
          return (
            <Sample
              key={id}
              mods={{ result }}
              role="group"
              aria-label={`Example ${index + 1}`}
            >
              <FlavorField
                renderLabel={(label) => (
                  <SampleHeading>
                    {label}
                    <SampleHeading.Flags>
                      <SampleHeading.Dot />
                      {caption}
                    </SampleHeading.Flags>
                  </SampleHeading>
                )}
                id={id}
                className={className}
                mods={mods}
                description={`${id}-note`}
                value={value}
                onChange={(next) =>
                  setValues(
                    values.map((current, i) => (i === index ? next : current)),
                  )
                }
              />
              <Sample.Note id={`${id}-note`} aria-live="polite">
                {mods.disabled
                  ? 'Ordering is paused.'
                  : mods.invalid
                    ? 'Sold out. Pick another flavor.'
                    : 'Available today'}
              </Sample.Note>
            </Sample>
          );
        })}
      </Examples>
      <Tools>
        <strong>Combine states</strong>
        <Tools.Options
          role="group"
          aria-label="Simulate these states on both fields"
        >
          {(Object.keys(controls) as (keyof typeof controls)[]).map((key) => (
            <CheckLabel key={key}>
              <Checkbox
                type="checkbox"
                checked={flags[key]}
                disabled={key === 'focus-within' && flags.disabled}
                onChange={(event) =>
                  setFlags({ ...flags, [key]: event.target.checked })
                }
              />
              {controls[key]}
            </CheckLabel>
          ))}
        </Tools.Options>
      </Tools>
      <Explanation id="under-the-hood">
        <div>
          <Label>01 / State maps</Label>
          <Heading>
            Hover knows
            <br />
            its place.
          </Heading>
          <Copy>
            List the states for a property in order. The last match wins. Tasty
            compiles the map into CSS selectors that exclude each other.
          </Copy>
          <Copy>
            The agent changes just <InlineCode>hovered</InlineCode>. It keeps
            its place in your map, so <InlineCode>invalid</InlineCode> still
            wins on a sold-out flavor.
          </Copy>
          <More href="/docs/dsl#extending-vs-replacing-state-maps">
            Explore state maps ↗
          </More>
        </div>
        <Inspector
          className={className}
          accent={accent}
          winners={samples.map((sample) => sample.result)}
        />
      </Explanation>
    </>
  );
}
