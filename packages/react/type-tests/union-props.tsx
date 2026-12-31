// A component whose props are a union, as calendars and accordions have them.
import type { ComponentProps, ReactNode } from 'react';

import { tasty } from '../src/index';

type CalendarProps = { className?: string; children?: ReactNode } & (
  | { mode: 'single'; selected?: Date; onSelect?: (date: Date) => void }
  | {
      mode: 'range';
      selected?: [Date, Date];
      onSelect?: (range: [Date, Date], day: Date) => void;
      min?: number;
    }
  | { mode?: undefined }
);

function BaseCalendar(props: CalendarProps) {
  return <div className={props.className} />;
}

const date = new Date();

const Calendar = tasty({
  as: BaseCalendar,
  styles: { padding: '1x' },
  styleProps: ['padding'],
  modProps: ['isCompact'],
});

<Calendar padding="2x" isCompact id="calendar" />;
<Calendar mode="single" selected={date} onSelect={(day) => day.getTime()} />;
<Calendar
  mode="range"
  min={2}
  selected={[date, date]}
  onSelect={([start], day) => day > start}
/>;
// @ts-expect-error a range has two dates
<Calendar mode="range" selected={date} />;
// @ts-expect-error only a range has a minimum
<Calendar mode="single" min={2} />;

// An extension keeps the union too.
const RangeCalendar = tasty(Calendar, {
  mode: 'range',
  styles: { fill: '#surface' },
  styleProps: ['gap'],
});

<RangeCalendar
  mode="range"
  min={2}
  gap="1x"
  padding="2x"
  selected={[date, date]}
  onSelect={([start], day) => day > start}
/>;
// @ts-expect-error a range has two dates
<RangeCalendar mode="range" selected={date} />;

export function Dates(props: ComponentProps<typeof Calendar>) {
  return <Calendar {...props} isCompact />;
}

// One of several tags has the props that these tags share.
declare const heading: 'h1' | 'h2';
const Heading = tasty({ as: heading, styles: { preset: 'h1' } });

<Heading onClick={(event) => event.currentTarget.align} />;
