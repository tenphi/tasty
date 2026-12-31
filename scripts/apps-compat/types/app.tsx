import { Card } from '@acme/ui';

export const valid = <Card padding="2x">Card</Card>;

// When the types of a package are not found, props are `any` and nothing fails.
// @ts-expect-error A style value, from `@tastyle/core`.
export const invalidStyle = <Card padding={() => 1}>Card</Card>;
// @ts-expect-error An attribute, from `@types/react`.
export const invalidAttribute = <Card title={1}>Card</Card>;
