import { Suspense } from 'react';
import { tasty } from '@tastyle/react';
import { Counter } from './counter';
import { Trigger } from './trigger';

const Page = tasty({ as: 'main', styles: { padding: '3step' } });
const Tile = tasty({ styles: { padding: '9step' } });
const Button = tasty({ as: 'button', styles: { padding: '7step' } });

async function Content() {
  await new Promise((resolve) => setTimeout(resolve, 50));
  return <Tile>Content</Tile>;
}

export default function Home() {
  return (
    <Page>
      <Counter />
      <Trigger render={<Button />}>Open</Trigger>
      <Suspense fallback={<Tile>Loading</Tile>}>
        <Content />
      </Suspense>
    </Page>
  );
}
