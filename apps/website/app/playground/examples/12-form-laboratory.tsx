// Crack the code. A partial match is both focused and invalid.
// Change the red border rule to just @wrong. Now leave the field.
import { tasty } from '@tenphi/tasty';

const Vault = tasty({
  as: 'label',
  styles: {
    recipe: 'stage panel',
    '@wrong': ':has(input:invalid) & !:has(input:placeholder-shown)',
    '@open': ':has(input:valid)',
    '$border-width': '2px',
    border: {
      '': '#border',
      ':focus-within': '#accent-text',
      '@wrong & :focus-within': '#danger-accent-text',
      '@open': '#success-accent-text',
    },
    fill: { '': '#surface', '@open': '#success-accent-text.06' },
    Title: { preset: 'title' },
    Input: {
      preset: 'display',
      width: '100%',
      padding: '1x',
      radius: '1r',
      textAlign: 'center',
      color: '#text',
      fill: '#text.05',
      border: 'none',
      outline: { '': 'none', ':focus-within': '1ow #accent-text / 0.25x' },
    },
    Hint: { color: '#text-soft', hide: { '': false, '@open': true } },
    Secret: {
      color: '#success-accent-text',
      hide: { '': true, '@open': false },
    },
  },
  elements: { Title: 'strong', Input: 'input', Hint: 'span', Secret: 'span' },
});

export function App() {
  return (
    <Vault>
      <Vault.Title>Secret menu</Vault.Title>
      <Vault.Input
        required
        pattern="314"
        placeholder="···"
        inputMode="numeric"
        maxLength={3}
        autoComplete="off"
      />
      <span aria-live="polite">
        <Vault.Hint>Hint — the first three digits of π.</Vault.Hint>
        <Vault.Secret>Unlocked! One slice of key lime π.</Vault.Secret>
      </span>
    </Vault>
  );
}
