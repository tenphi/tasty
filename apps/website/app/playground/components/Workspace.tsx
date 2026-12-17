'use client';

import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { tasty } from '@tenphi/tasty';
import { useSplitter } from '@uniaria/react/splitter';
import { Panel } from './primitives';

const mobile = window.matchMedia('(width < 768px)');

function subscribe(onChange: () => void) {
  mobile.addEventListener('change', onChange);
  return () => mobile.removeEventListener('change', onChange);
}

function savedSize(key: string, fallback: number) {
  try {
    const size = Number(localStorage.getItem(key));
    if (size >= 20 && size <= 80) return size;
  } catch {
    // Storage can be disabled in an embedded playground.
  }
  return fallback;
}

function usePanelSplit(
  key: string,
  fallback: number,
  orientation: 'horizontal' | 'vertical',
) {
  const [size, setSize] = useState(() => savedSize(key, fallback));

  useEffect(() => {
    function restore(event: StorageEvent) {
      if (event.key === key) setSize(savedSize(key, fallback));
    }
    window.addEventListener('storage', restore);
    return () => window.removeEventListener('storage', restore);
  }, [key, fallback]);

  const split = useSplitter({
    orientation,
    panels: [
      { key: 'first', minSize: 20, maxSize: 80 },
      { key: 'second', minSize: 20, maxSize: 80 },
    ],
    layout: { first: size, second: 100 - size },
    onLayoutChange: (layout) => setSize(layout?.first ?? fallback),
    onLayoutCommit: ({ first }) => {
      try {
        localStorage.setItem(key, String(first));
      } catch {
        // The layout still works for this session.
      }
    },
  });
  return { split, size };
}

const Rows = tasty({
  styles: {
    position: 'relative',
    flexGrow: 1,
    flexBasis: 0,
    height: 'min 0',
    overflow: 'hidden',
    display: { '': 'flex', '@mobile': 'grid' },
    gridColumns: 'minmax(0, 1fr)',
    gridRows: 'minmax(0, 3fr) $panel-header-height minmax(0, 2fr)',
    containerType: 'size',
    PreviewFrame: {
      pointerEvents: { '': 'auto', 'dragging | :has([data-dragging])': 'none' },
    },
  },
});

const Top = tasty({
  styles: { display: { '': 'flex', '@mobile': 'contents' } },
});

const Columns = tasty(Top, {
  styles: {
    width: '100%',
    height: '100%',
  },
});

const Output = tasty({
  styles: {
    display: { '': 'grid', '@mobile': 'contents' },
    hide: { '': false, 'outputHidden & !@mobile': true },
    gridColumns: '($left-col, 50%) minmax(0, 1fr)',
    gridRows: 'minmax(0, 1fr)',
  },
});

// Extend the column handle over both rows so the two editors stay aligned.
const Handle = tasty({
  styles: {
    position: 'relative',
    flexShrink: 0,
    zIndex: 2,
    width: { '': '100%', 'orientation=horizontal': '1bw' },
    height: { '': '1bw', 'orientation=horizontal': '100cqh' },
    margin: { '': '-1bw top', 'orientation=horizontal': '-1bw left' },
    cursor: { '': 'row-resize', 'orientation=horizontal': 'col-resize' },
    outline: 'none',
    fill: {
      '': '#border',
      'hovered | dragging | focus-visible': '#accent-text',
    },
    shadow: {
      '': 'none',
      'hovered | dragging | focus-visible': '0 0 0 1bw #accent-text',
    },
    HitArea: {
      $: '&::before',
      content: '""',
      position: 'absolute',
      inset: {
        '': '0, -0.625x top bottom',
        'orientation=horizontal': '0, -0.625x left right',
      },
    },
  },
});

interface Props {
  source: ReactNode;
  preview: ReactNode;
  mobileToolbar: ReactNode;
  output: ReactNode;
  showOutput: boolean;
  previewHidden: boolean;
}

export default function Workspace({
  source,
  preview,
  output,
  mobileToolbar,
  showOutput,
  previewHidden,
}: Props) {
  const compact = useSyncExternalStore(subscribe, () => mobile.matches);
  const { split: rows } = usePanelSplit('playground:topHeight', 70, 'vertical');
  const { split: columns, size: leftWidth } = usePanelSplit(
    'playground:leftWidth',
    50,
    'horizontal',
  );

  // On phones the output picker replaces both splitters. Keep the editors and
  // iframe mounted across breakpoints so switching layouts preserves edits.
  return (
    <Rows {...(!compact && rows.parts.root)}>
      <Top {...(!compact && rows.getItemProps('panel', 'first'))}>
        <Columns {...(!compact && columns.parts.root)}>
          <Panel {...(!compact && columns.getItemProps('panel', 'first'))}>
            {source}
          </Panel>
          {!compact && (
            <Handle
              {...columns.getItemProps('handle', 'first')}
              aria-label="Resize columns"
            />
          )}
          {compact && mobileToolbar}
          <Panel
            {...(!compact && columns.getItemProps('panel', 'second'))}
            mods={{ mobileHidden: previewHidden }}
          >
            {preview}
          </Panel>
        </Columns>
      </Top>
      {!compact && showOutput && (
        <Handle
          {...rows.getItemProps('handle', 'first')}
          aria-label="Resize rows"
        />
      )}
      <Output
        {...(!compact && rows.getItemProps('panel', 'second'))}
        mods={{ outputHidden: !showOutput }}
        tokens={{ '$left-col': `${leftWidth}%` }}
      >
        {output}
      </Output>
    </Rows>
  );
}
