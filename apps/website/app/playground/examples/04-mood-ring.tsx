// Drag the slider or use the arrow keys. Watch the face tilt.
// Double the multiplier for $tilt and inspect the HTML output.
import { useState } from 'react';
import { tasty } from '@tenphi/tasty';
import { useSlider } from '@uniaria/react/slider';

const Face = tasty({
  styles: {
    $tilt: '0deg',
    transform: 'rotate($tilt)',
    width: 'clamp(12x, 32vw, 18x)',
    aspectRatio: '1',
    radius: 'round',
    fill: { '': '#accent-surface', lively: '#danger-accent-surface' },
    color: '#accent-surface-text',
    display: 'grid',
    placeContent: 'center',
    preset: 'title',
    Smile: {
      textAlign: 'center',
      transform: { '': 'rotate(180deg)', lively: 'none' },
    },
  },
  elements: { Smile: 'div' },
});

const Dial = tasty({
  styles: {
    recipe: 'stage panel',
    justifyItems: 'center',
    gap: '3x',
    Label: { preset: 'title' },
    Output: { preset: 'label' },
    Track: {
      position: 'relative',
      display: 'grid',
      alignItems: 'center',
      height: '4x',
      width: '(100% - 3x)',
      cursor: 'pointer',
    },
    Rail: {
      height: '1x',
      radius: 'round',
      image: 'linear-gradient(90deg, #accent-surface, #danger-accent-surface)',
    },
    Thumb: {
      '$slider-position': '0%',
      position: 'absolute',
      inset: '$slider-position left',
      transform: 'translateX(-50%)',
      radius: 'round',
      width: '3x',
      height: '3x',
      '$border-width': '2px',
      border: '#text',
      fill: '#surface',
      outline: { '': 'none', '@own(focus-visible)': '1ow #accent-text / 0.5x' },
    },
  },
  elements: { Rail: 'div' },
});

export function App() {
  const [mood, setMood] = useState(7);
  const { parts } = useSlider({
    minValue: 0,
    maxValue: 10,
    value: mood,
    onValueChange: (value) => {
      if (typeof value === 'number') setMood(value);
    },
  });

  return (
    <Dial {...parts.root}>
      <span {...parts.label}>Energy level</span>
      <Face
        tokens={{ $tilt: `${(mood - 5) * 6}deg` }}
        mods={{ lively: mood >= 5 }}
        aria-hidden
      >
        •&ensp;•<Face.Smile>◡</Face.Smile>
      </Face>
      <div {...parts.track}>
        <Dial.Rail />
        <div {...parts.thumb}>
          <input {...parts.input} />
        </div>
      </div>
      <span>
        <output {...parts.output} /> / 10
      </span>
    </Dial>
  );
}
