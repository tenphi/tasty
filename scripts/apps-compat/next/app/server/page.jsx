import { tasty } from '@tastyle/react';

const Page = tasty({ as: 'main', styles: { padding: '2step' } });

/** No client component of this page uses Tasty. */
export default function Server() {
  return <Page>Server</Page>;
}
