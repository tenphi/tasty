import { tasty } from '@tenphi/tasty';
import { useState } from 'react';

const Field = tasty({
  modProps: {
    isInvalid: Boolean,
    isDisabled: Boolean,
    isFilled: Boolean,
    isFocused: Boolean,
  },
  styles: {
    display: 'flex',
    flow: 'column',
    position: 'relative',
    width: 'max 42.5x',
    gap: '0.5x',
    transition: 'theme',

    Label: {
      preset: 't3',
      position: 'absolute',
      inset: '2x top, 2x left',
      color: {
        '': '#text-soft',
        'isFilled | isFocused': '#accent-text',
        isInvalid: '#danger-accent-text',
        isDisabled: '#text-soft.5',
      },
      transform: {
        '': 'translateY(0)',
        'isFilled | isFocused': 'translateY(-1.75x) scale(0.85)',
      },
      transformOrigin: 'left top',
      transition: 'translate, scale, theme',
    },
    Input: {
      $: '>',
      padding: '2.5x 2x 1x',
      preset: 't2',
      radius: '1r',
      '$border-width': '2px',
      border: {
        '': '#border',
        isFocused: '#accent-text',
        isInvalid: '#danger-accent-text',
        isDisabled: '#border.5',
      },
      outline: { '': 'none', isFocused: '1ow #accent-text / 0.25x' },
      fill: { '': '#surface', isDisabled: '#accent-text.03' },
      color: { '': '#text', isDisabled: '#text-soft' },
      transition: 'theme',
      cursor: { '': 'auto', isDisabled: 'not-allowed' },
    },
    Helper: {
      preset: 't3',
      color: '#text-soft',
      padding: '0 2x',
    },
    Error: {
      preset: 't3',
      color: '#danger-accent-text',
      padding: '0 2x',
    },
  },
  elements: {
    Label: 'label',
    Input: { as: 'input' },
    Helper: 'span',
    Error: 'span',
  },
});

const Layout = tasty({
  styles: {
    display: 'flex',
    flow: 'column',
    gap: '3x',
    align: 'center',
    padding: '4x',
  },
});

const Row = tasty({
  styles: { display: 'flex', flow: 'row wrap', gap: '1x', align: 'center' },
});

const Toggle = tasty({
  as: 'button',
  modProps: { isActive: Boolean },
  styles: {
    display: 'inline-grid',
    placeItems: 'center',
    padding: '0.75x 1.5x',
    radius: 'round',
    cursor: 'pointer',
    preset: 't3',
    transition: 'theme',
    border: true,
    fill: { '': '#surface', isActive: '#accent-text.10' },
    color: { '': '#text-soft', isActive: '#accent-text' },
  },
});

export const App = () => {
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [disabled, setDisabled] = useState(false);
  const [focused, setFocused] = useState(false);
  const filled = value.length > 0;

  return (
    <Layout>
      <Field
        isInvalid={invalid}
        isDisabled={disabled}
        isFilled={filled}
        isFocused={focused}
      >
        <Field.Label htmlFor="email">Email address</Field.Label>
        <Field.Input
          id="email"
          type="email"
          aria-invalid={invalid}
          aria-describedby="email-note"
          value={value}
          disabled={disabled}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            setValue(e.target.value)
          }
        />
        {invalid ? (
          <Field.Error id="email-note">Please enter a valid email</Field.Error>
        ) : (
          <Field.Helper id="email-note">
            We&apos;ll never share your email
          </Field.Helper>
        )}
      </Field>
      <Row>
        <Toggle
          aria-pressed={invalid}
          isActive={invalid}
          onClick={() => setInvalid((v) => !v)}
        >
          Invalid {invalid ? '✓' : ''}
        </Toggle>
        <Toggle
          aria-pressed={disabled}
          isActive={disabled}
          onClick={() => setDisabled((d) => !d)}
        >
          Disabled {disabled ? '✓' : ''}
        </Toggle>
      </Row>
    </Layout>
  );
};
