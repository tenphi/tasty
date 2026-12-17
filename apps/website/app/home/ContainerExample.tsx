'use client';

import { useEffect, useRef, useState } from 'react';
import { tasty } from '@tenphi/tasty';
import { useSlider } from '@uniaria/react/slider';
import { useToggleButton } from '@uniaria/react/toggle-button';
import FlavorField, { type Flavor } from './FlavorField';
import {
  Button,
  Caption,
  Copy,
  Heading,
  InlineCode,
  Label,
  Line,
  Lines,
  Link,
  Pair,
  Panel,
  Row,
  Subheading,
} from './ui';

const Section = tasty({
  as: 'section',
  styles: {
    padding: '$section-space $edge',
    fill: '#panel',
    border: '#line top',
  },
});

const Intro = tasty(Copy, {
  styles: { width: 'max 36em', margin: '1em top, 2em bottom' },
});

const Controls = tasty(Row, {
  styles: {
    justifyContent: 'space-between',
    gap: 'min(1.7vw, 2.5x)',
    flow: { '': 'row', '@mobile': 'row wrap' },
    preset: 'home-name',
    Measure: { color: '#paint', preset: 'home-output' },
    '$slider-end': '0%',
    Track: {
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      flexGrow: 1,
      flexBasis: { '': 'auto', '@mobile': '100%' },
      order: { '': 0, '@mobile': 1 },
      height: '4x',
      margin: '0 1.25x',
      cursor: 'pointer',
    },
    Rail: { width: '100%', height: '0.625x', fill: '#line', radius: 'round' },
    Fill: {
      position: 'absolute',
      height: '0.625x',
      width: '$slider-end',
      fill: '#paint',
      radius: 'round',
    },
    Thumb: {
      '$slider-position': '0%',
      position: 'absolute',
      inset: '$slider-position left',
      transform: 'translateX(-50%)',
      width: '2.5x',
      height: '2.5x',
      radius: 'round',
      fill: '#paint',
      '$border-width': '2px',
      border: '#paper',
      shadow: '0 0.25x 0 #control-shadow',
      outline: {
        '': 'none',
        '@own(hovered | dragging)': '1ow #paint.3',
        '@own(focus-visible)': '1ow #ink / 0.25x',
      },
    },
    Buttons: { display: 'flex', gap: '0.1em' },
  },
  elements: { Measure: 'span', Rail: 'div', Buttons: 'div' },
});

const Size = tasty(Button, {
  styles: { preset: 'home-size', padding: '0.6em 0.8em' },
});

function WidthPreset({
  size,
  width,
  onSelect,
}: {
  size: number;
  width: number;
  onSelect: (value: number) => void;
}) {
  const { parts } = useToggleButton({
    isSelected: width === size,
    onSelectedChange: () => onSelect(size),
  });

  return <Size {...parts.root}>{size}</Size>;
}

const Stage = tasty({
  styles: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    height: 'clamp(17x, 17vw, 23x)',
    margin: '1.5x 0',
    image:
      'repeating-linear-gradient(135deg, #clear 0 0.625x, #line 0.625x 0.75x)',
    border: '#line top bottom',
  },
});

const Container = tasty({
  styles: {
    containerType: 'inline-size',
    '$demo-width': '70x',
    $scale: '1',
    width: '$demo-width',
    flexShrink: 0,
    alignContent: 'center',
    fill: '#paper+#paint.16',
    shadow: 'inset 1bw 0 #paint, inset -1bw 0 #paint',
    // Scaling after layout avoids rounding a threshold like 640px down to
    // 639.98px on a phone, which would change the result of the query.
    transform: 'scale($scale)',
    height: '(100% / $scale)',
    '$home-field-font-size': 'min(3.5x, (2x / $scale))',
    '$home-name-font-size': 'min(3.5x, (2x / $scale))',
  },
});

const Layout = tasty({
  styles: {
    '@roomy': '@(w >= 640px)',
    display: 'flex',
    flow: { '': 'column', '@roomy': 'row' },
    gap: { '': '1.5x', '@roomy': '3x' },
    justifyContent: 'center',
    alignItems: 'center',
    preset: 'home-name',
    Field: {
      width: { '': '(100% - 2x)', '@(w >= 480px)': '40x' },
      flexShrink: 0,
      radius: '4em',
      border: '#paint',
      fill: '#field',
    },
  },
});

const Readout = tasty(Row, {
  styles: {
    justifyContent: 'space-between',
    flow: 'row wrap',
    color: '#secondary',
    preset: 'home-note',
    margin: 'clamp(3x, 3.3vw, 5x) bottom',
  },
});

const Explanation = tasty(Pair, {
  styles: { alignItems: 'start' },
});

const Source = tasty(Panel, { styles: { fill: '#paper' } });
const Motion = tasty({
  as: 'details',
  styles: {
    margin: '1.3em top',
    Summary: { cursor: 'pointer', preset: 'home-link' },
    Example: {
      margin: '1em top',
      radius: '1r',
      fill: '#paper',
      padding: '1em',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
      preset: 'home-code',
      opacity: { '': '1', '@starting': '0' },
      transition: {
        '': 'opacity',
        '@media(prefers-reduced-motion: reduce)': 'none',
      },
    },
  },
  elements: { Summary: 'summary', Example: 'pre' },
});

const maxWidth = 760;

function Preview({ width }: { width: number }) {
  const stage = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [flavor, setFlavor] = useState<Flavor>('Pistachio');

  // Scale the entire viewport on narrow screens. The container still measures
  // the exact selected CSS width, even when it is wider than the phone.
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setScale(Math.min(1, entry.contentRect.width / maxWidth));
    });
    observer.observe(stage.current!);
    return () => observer.disconnect();
  }, []);

  return (
    <Stage ref={stage}>
      <Container
        tokens={{ '$demo-width': `${width}px`, $scale: String(scale) }}
      >
        <Layout>
          <FlavorField id="resize-flavor" value={flavor} onChange={setFlavor} />
        </Layout>
      </Container>
    </Stage>
  );
}

export default function ContainerExample() {
  const [width, setWidth] = useState(560);
  const { parts } = useSlider({
    minValue: 320,
    maxValue: maxWidth,
    value: width,
    onValueChange: (next) => {
      if (typeof next === 'number') setWidth(next);
    },
  });
  const fixed = width >= 480;
  const roomy = width >= 640;

  return (
    <Section id="features" aria-labelledby="container-title">
      <Label>02 / Modern CSS</Label>
      <Heading id="container-title">Give it some room.</Heading>
      <Intro>
        Move the same field from a sidebar to a full page. Its container decides
        when the label moves and how wide the field gets.
      </Intro>
      <Controls {...parts.root}>
        <span {...parts.label}>Container</span>
        <Controls.Measure>
          <output {...parts.output} />
          px
        </Controls.Measure>
        <div {...parts.track}>
          <Controls.Rail />
          <div {...parts.fill} />
          <div {...parts.thumb}>
            <input
              {...parts.input}
              id="demo-width"
              aria-description="Width in pixels"
            />
          </div>
        </div>
        <Controls.Buttons role="group" aria-label="Widths from the benchmark">
          {[400, 560, 720].map((size) => (
            <WidthPreset
              key={size}
              size={size}
              width={width}
              onSelect={setWidth}
            />
          ))}
        </Controls.Buttons>
      </Controls>
      <Preview width={width} />
      <Readout>
        <span aria-live="polite">
          {fixed ? '40x field (320px)' : '1x inset per side'} ·{' '}
          {roomy ? 'Label beside' : 'Label above'}
        </span>
        <Link href="https://github.com/tenphi/styling-engine-benchmark/blob/main/spec/TASK-2.md">
          See the original brief ↗
        </Link>
      </Readout>
      <Explanation mods={{ reverse: true }}>
        <Source>
          <Caption>
            Select.tsx{' '}
            <Caption.Description>Container queries</Caption.Description>
          </Caption>
          <Lines>
            <Line>
              {"'@roomy': "}
              <Line.Value>{"'@(w >= 640px)'"}</Line.Value>,
            </Line>
            <Line>
              display: <Line.Value>'flex'</Line.Value>,
            </Line>
            <Line>{'flow: {'}</Line>
            <Line mods={{ active: !roomy }}>
              {"  '': "}
              <Line.Value>'column'</Line.Value>,
            </Line>
            <Line mods={{ active: roomy }}>
              {"  '@roomy': "}
              <Line.Value>'row'</Line.Value>,
            </Line>
            <Line>{'},'}</Line>
            <Line>{'Field: { width: {'}</Line>
            <Line mods={{ active: !fixed }}>
              {"  '': "}
              <Line.Value>'(100% - 2x)'</Line.Value>,
            </Line>
            <Line mods={{ active: fixed }}>
              {"  '@(w >= 480px)': "}
              <Line.Value>'40x'</Line.Value>,
            </Line>
            <Line>{'} },'}</Line>
          </Lines>
        </Source>
        <div>
          <Subheading>Same syntax as hover.</Subheading>
          <Copy>
            Give a container query a name like <InlineCode>@roomy</InlineCode>.
            Use it here or define it in <InlineCode>configure()</InlineCode> to
            share it across components.
          </Copy>
          <Copy>
            Media queries, <InlineCode>:has()</InlineCode> and{' '}
            <InlineCode>@starting-style</InlineCode> fit the same model. Even a
            motion preference can decide which style wins.
          </Copy>
          <Motion>
            <Motion.Summary>Respect reduced motion</Motion.Summary>
            <Motion.Example>{`opacity: { '': '1', '@starting': '0' },
transition: {
  '': 'opacity',
  '@media(prefers-reduced-motion: reduce)':
    'none',
},`}</Motion.Example>
          </Motion>
        </div>
      </Explanation>
    </Section>
  );
}
