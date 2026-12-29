import { type ReactNode, useState } from 'react';
import { tasty } from '@tastyle/react';
import { IconChevronDown } from '@tabler/icons-react';
import Select from '../ui/Select';

// The page prints this value. `2bw` is 2px with any config, while a color alone
// takes `$border-width` only where a config ties `bw` to it, as this site does.
export const fieldBorder = '2bw #ink';

const Field = tasty({
  element: 'Field',
  styles: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    border: fieldBorder,
    color: {
      _: '#ink',
      'invalid | focus-within': '#knockout',
      disabled: '#ink',
    },
    radius: '0.55em',
    preset: 'home-field',
    outline: {
      _: 'none',
      'focus-within': '1ow #focus / 0.5x',
      ':has(Trigger[data-focus-visible])': '1ow #ink / 0.5x',
    },
    opacity: { _: 1, disabled: 0.75 },
    Trigger: {
      display: 'flex',
      alignItems: 'center',
      gap: '0.6em',
      textAlign: 'left',
      width: '100%',
      height: 'max(5.5x, 2.86em)',
      fill: '#clear',
      color: 'inherit',
      border: 0,
      radius: 'inherit',
      appearance: 'none',
      cursor: { _: 'pointer', disabled: 'default' },
      font: true,
      preset: 'home-select',
      padding: { _: '0 2.05em 0 0.72em', branded: '0 2.05em 0 1em' },
      outline: 'none',
    },
    Arrow: {
      position: 'absolute',
      inset: '0.83em right',
      display: 'flex',
      pointerEvents: 'none',
    },
  },
  elements: { Arrow: 'span' },
});

const Scoop = tasty({
  as: 'span',
  styles: {
    color: '#ink',
    width: '1.17em',
    height: '1.17em',
    flexShrink: 0,
    display: 'flex',
    Fruit: {
      svgFill: {
        _: '#pistachio',
        'flavor=cherry': '#cherry',
        'flavor=lemon': '#lemon',
      },
    },
    Chip: {
      svgFill: {
        _: '#pistachio-chip',
        'flavor=cherry': '#cherry-chip',
        'flavor=lemon': '#lemon-chip',
      },
    },
    Glint: { color: '#knockout' },
  },
});

const flavors = {
  Pistachio: 'pistachio',
  'Black cherry': 'cherry',
  'Lemon sorbet': 'lemon',
};
export type Flavor = keyof typeof flavors;
const menu = ['Black sesame', 'Vanilla bean', 'Sweet cream'].map((value) => ({
  value,
  label: value,
}));
const scoops = Object.entries(flavors).map(([value, flavor]) => ({
  value,
  label: value,
  icon: (
    <Scoop aria-hidden="true" mods={{ flavor }}>
      <svg viewBox="0 0 32 32" width="100%" height="100%">
        <path
          d="M2 19C2 10 7 3 16 3S30 10 30 19C30 26 25 29 16 29S2 27 2 19Z"
          data-element="Fruit"
          stroke="currentColor"
          strokeWidth="1.7"
        />
        <path
          d="M7 14Q9 9 14 8"
          data-element="Glint"
          stroke="currentColor"
          opacity=".7"
          fill="none"
          strokeLinecap="round"
          strokeWidth="2"
        />
        <g data-element="Chip">
          <circle cx="10" cy="20" r="2" />
          <circle cx="23" cy="13" r="2.3" />
          <circle cx="19" cy="23" r="1.6" />
        </g>
      </svg>
    </Scoop>
  ),
}));

interface FlavorFieldProps {
  id: string;
  className?: string;
  mods?: Record<string, boolean | string>;
  value?: Flavor;
  onChange?: (flavor: Flavor) => void;
  description?: string;
  renderLabel?: (label: ReactNode) => ReactNode;
  branded?: boolean;
}

export default function FlavorField({
  id,
  className,
  mods,
  value = 'Pistachio',
  onChange,
  description,
  renderLabel,
  branded = false,
}: FlavorFieldProps) {
  const [order, setOrder] = useState(menu[0].value);
  const disabled = Boolean(mods?.disabled);
  return (
    <Select
      id={id}
      label="Flavor"
      description={description}
      disabled={disabled}
      invalid={Boolean(mods?.invalid && !disabled)}
      options={branded ? menu : scoops}
      value={branded ? order : value}
      onChange={branded ? setOrder : (next) => onChange?.(next as Flavor)}
      renderField={(label, trigger) => (
        <>
          {renderLabel ? renderLabel(label) : label}
          <Field
            // eslint-disable-next-line tasty/no-classname-prop -- useStyles isolates the live fill rule so the inspector can show its exact selector.
            className={className}
            mods={{ ...mods, branded }}
          >
            {trigger}
            <Field.Arrow aria-hidden="true">
              <IconChevronDown size="0.9em" stroke={2.6} />
            </Field.Arrow>
          </Field>
        </>
      )}
    >
      {branded ? undefined : (
        <>
          {scoops.find((item) => item.value === value)?.icon}
          {value}
        </>
      )}
    </Select>
  );
}
