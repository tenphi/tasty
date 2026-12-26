import { createRef, forwardRef } from 'react';
import type { ComponentProps } from 'react';
import { configure, tasty, useStyles } from '@tastyle/react';
import { computeStyles } from '@tastyle/core';
import { tastyStatic } from '@tastyle/compiler/static';
import { createServerStyleCollector } from '@tastyle/react/ssr';

configure({ tokens: { $gap: '8px' } });

const Button = tasty({
  as: 'button',
  styleProps: ['padding'],
  styles: { padding: '$gap' },
});

const ref = createRef<HTMLButtonElement>();
const button = (
  <Button
    ref={ref}
    padding="16px"
    disabled
    onClick={(event) => event.currentTarget.focus()}
  >
    Save
  </Button>
);

const Card = tasty({ as: 'section', elements: { Title: 'h2' } });
function Panel({ ref, ...props }: ComponentProps<typeof Card>) {
  return (
    <Card {...props} ref={ref}>
      <Card.Title ref={createRef<HTMLHeadingElement>()} />
    </Card>
  );
}
const panel = <Panel ref={createRef<HTMLElement>()} />;

const Base = forwardRef<HTMLButtonElement, { label: string }>(
  ({ label }, forwardedRef) => <button ref={forwardedRef}>{label}</button>,
);
const Extended = tasty(Base, { styles: { color: 'red' } });
const extended = <Extended label="Save" ref={ref} />;

const styles = useStyles({ display: 'block' });
const computed = computeStyles({ display: 'grid' });
const staticStyles = tastyStatic({ display: 'flex' });
const collector = createServerStyleCollector();

void [button, panel, extended, styles, computed, staticStyles, collector];
