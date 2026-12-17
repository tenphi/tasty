import { tasty } from '@tenphi/tasty';

const GradientCard = tasty({
  styles: {
    display: 'flex',
    flow: 'column',
    gap: '1.5x',
    padding: '4x',
    radius: '2r',
    width: 'max 42.5x',
    '$gradient-angle': '0deg',
    '#glow': '#accent-surface',
    image:
      'linear-gradient($gradient-angle, #accent-surface, #info-accent-surface)',
    color: '#accent-surface-text',
    $transition: { '': '.3s', '@reduce-motion': '0s' },
    transition: 'shadow',
    shadow: {
      '': '0 2x 16x #glow',
      ':hover': '0 3x 24x #glow',
    },
    '@keyframes': {
      rotate: {
        '0%': { '$gradient-angle': '0deg' },
        '100%': { '$gradient-angle': '360deg' },
      },
      pulse: {
        '0%, 100%': { '#glow': '#accent-surface' },
        '50%': { '#glow': '#danger-accent-surface' },
      },
    },
    '$rotate-duration': '6s',
    '$pulse-duration': '4s',
    animation: {
      '': 'rotate $rotate-duration linear infinite, pulse $pulse-duration ease-in-out infinite',
      '@reduce-motion': 'none',
    },

    Title: { preset: 't1m' },
    Body: { preset: 't2', opacity: 0.85 },
  },
  elements: { Title: 'h3', Body: 'p' },
});

const Layout = tasty({
  styles: {
    display: 'grid',
    placeItems: 'center',
    padding: '4x',
    height: 'min 40x',
  },
});

export const App = () => (
  <Layout>
    <GradientCard>
      <GradientCard.Title>Animated Gradient</GradientCard.Title>
      <GradientCard.Body>
        The gradient rotates and the glow color pulses — both powered by
        @property auto-inference and @keyframes.
      </GradientCard.Body>
    </GradientCard>
  </Layout>
);
