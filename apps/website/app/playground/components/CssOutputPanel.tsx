'use client';

import { useRef, useEffect } from 'react';
import type { EditorView } from '@codemirror/view';
import type { CssSections } from '../lib/reorder-css';
import { EditorTabs } from './primitives';

interface CssOutputPanelProps {
  sections: CssSections;
}

type CssTab = 'elements' | 'tokens' | 'utility';

const TAB_LABELS: Record<CssTab, string> = {
  elements: 'Elements',
  tokens: 'Tokens',
  utility: 'Utility',
};

const ALL_TABS: CssTab[] = ['elements', 'tokens', 'utility'];

export default function CssOutputPanel({ sections }: CssOutputPanelProps) {
  const containerRefs = useRef<Record<CssTab, HTMLDivElement | null>>({
    elements: null,
    tokens: null,
    utility: null,
  });
  const viewRefs = useRef<Record<CssTab, EditorView | null>>({
    elements: null,
    tokens: null,
    utility: null,
  });

  const latestSections = useRef(sections);

  useEffect(() => {
    let destroyed = false;

    async function init() {
      const [{ EditorView, basicSetup }, { EditorState }, { css }] =
        await Promise.all([
          import('codemirror'),
          import('@codemirror/state'),
          import('@codemirror/lang-css'),
        ]);

      const { tastyCodeMirrorTheme } = await import('../lib/codemirror-theme');

      if (destroyed) return;

      for (const tab of ALL_TABS) {
        const container = containerRefs.current[tab];
        if (container && !viewRefs.current[tab]) {
          viewRefs.current[tab] = new EditorView({
            state: EditorState.create({
              doc: latestSections.current[tab],
              extensions: [
                basicSetup,
                css(),
                EditorView.contentAttributes.of({
                  'aria-label': TAB_LABELS[tab] + ' CSS',
                }),
                ...tastyCodeMirrorTheme,
                EditorState.readOnly.of(true),
              ],
            }),
            parent: container,
          });
        }
      }
    }

    init();

    const views = viewRefs.current;

    return () => {
      destroyed = true;
      for (const tab of ALL_TABS) {
        views[tab]?.destroy();
        views[tab] = null;
      }
    };
  }, []);

  useEffect(() => {
    latestSections.current = sections;
    for (const tab of ALL_TABS) {
      const view = viewRefs.current[tab];
      if (!view) continue;
      const current = view.state.doc.toString();
      if (current !== sections[tab]) {
        view.dispatch({
          changes: { from: 0, to: current.length, insert: sections[tab] },
        });
      }
    }
  }, [sections]);

  return (
    <EditorTabs
      label="Generated CSS"
      showLabel
      items={ALL_TABS.map((tab) => ({
        key: tab,
        label: TAB_LABELS[tab],
        container: (el: HTMLDivElement | null) => {
          containerRefs.current[tab] = el;
        },
      }))}
    />
  );
}
