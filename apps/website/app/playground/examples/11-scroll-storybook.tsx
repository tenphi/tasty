import { tasty } from '@tenphi/tasty';

const PROSE =
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum. Curabitur pretium tincidunt lacus. Nulla gravida orci a odio. ';

const Layout = tasty({
  styles: {
    display: 'flex',
    flow: 'row wrap',
    gap: '2x',
    padding: '3x',
    align: 'flex-start',
  },
});

const Label = tasty({
  styles: {
    preset: 't3m',
    color: '#text-soft',
    width: '100%',
    textAlign: 'center',
  },
});

const ScrollBox = tasty({
  styles: {
    width: '18x',
    height: 'max 30x',
    padding: '2x',
    radius: '1r',
    fill: '#surface',
    border: true,
    overflow: 'auto',
    flexShrink: 0,
  },
});

const ThinScroll = tasty(ScrollBox, {
  styles: { scrollbar: 'thin' },
});

const HiddenScroll = tasty(ScrollBox, {
  styles: { scrollbar: 'none', fade: '3x top bottom' },
});

const AlwaysScroll = tasty(ScrollBox, {
  styles: {
    scrollbar: 'always #accent-text.30 #accent-text.05',
    fade: '2x bottom',
  },
});

const ClampedBox = tasty({
  styles: {
    width: '18x',
    padding: '2x',
    radius: '1r',
    fill: '#surface',
    border: true,
    flexShrink: 0,
  },
});

const Prose = tasty({
  as: 'p',
  styles: {
    preset: 't3',
    color: '#text-soft',
    textOverflow: { '': 'clip', clamped: 'ellipsis / 3' },
  },
});

export const App = () => (
  <Layout>
    <Label>Thin scrollbar</Label>
    <Label>Hidden + fade</Label>
    <Label>Always + color</Label>
    <Label>Text clamp</Label>

    <ThinScroll>
      <Prose>{PROSE.repeat(3)}</Prose>
    </ThinScroll>

    <HiddenScroll>
      <Prose>{PROSE.repeat(3)}</Prose>
    </HiddenScroll>

    <AlwaysScroll>
      <Prose>{PROSE.repeat(3)}</Prose>
    </AlwaysScroll>

    <ClampedBox>
      <Prose mods={{ clamped: true }}>{PROSE.repeat(2)}</Prose>
    </ClampedBox>
  </Layout>
);
