import { Rule } from './rule';

/** Waits, so that several pages render at the same time. */
export default async function Page({ params }) {
  const { name } = await params;
  await new Promise((resolve) => setTimeout(resolve, 50));
  return <Rule name={name} />;
}
