import { tasty } from '@tastyle/react';
import { Counter } from './counter';

const Page = tasty({ as: 'main', styles: { padding: '3step' } });

export default function Home() {
  return (
    <Page>
      <Counter />
    </Page>
  );
}
