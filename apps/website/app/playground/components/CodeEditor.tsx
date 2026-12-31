'use client';

import {
  useRef,
  useEffect,
  useCallback,
  useImperativeHandle,
  forwardRef,
} from 'react';
import type { EditorView } from '@codemirror/view';
import { EditorTabs } from './primitives';

type TabName = 'code' | 'config';

export interface CodeEditorHandle {
  setContent(tab: TabName, value: string): void;
  /** Report an edit now, not when the typing stops. */
  applyEdits(): void;
}

interface CodeEditorProps {
  initialCode: string;
  initialConfig: string;
  onCodeChange: (code: string) => void;
  onConfigChange: (config: string) => void;
}

const CodeEditor = forwardRef<CodeEditorHandle, CodeEditorProps>(
  function CodeEditor(
    { initialCode, initialConfig, onCodeChange, onConfigChange },
    ref,
  ) {
    const codeContainerRef = useRef<HTMLDivElement>(null);
    const configContainerRef = useRef<HTMLDivElement>(null);
    const codeViewRef = useRef<EditorView | null>(null);
    const configViewRef = useRef<EditorView | null>(null);
    const debounceRef = useRef<{
      code?: ReturnType<typeof setTimeout>;
      config?: ReturnType<typeof setTimeout>;
    }>({});
    const suppressRef = useRef(false);
    // The editors load later, and the page can change the code before.
    const contentRef = useRef({ code: initialCode, config: initialConfig });

    const onCodeChangeRef = useRef(onCodeChange);
    const onConfigChangeRef = useRef(onConfigChange);
    useEffect(() => {
      onCodeChangeRef.current = onCodeChange;
      onConfigChangeRef.current = onConfigChange;
    }, [onCodeChange, onConfigChange]);

    const viewForTab = useCallback((tab: TabName) => {
      switch (tab) {
        case 'code':
          return codeViewRef.current;
        case 'config':
          return configViewRef.current;
      }
    }, []);

    const report = useCallback(
      (tab: TabName) => {
        const view = viewForTab(tab);
        const onChange = tab === 'code' ? onCodeChangeRef : onConfigChangeRef;

        delete debounceRef.current[tab];

        if (view) onChange.current(view.state.doc.toString());
      },
      [viewForTab],
    );

    const reportLater = useCallback(
      (tab: TabName) => {
        if (suppressRef.current) return;

        clearTimeout(debounceRef.current[tab]);
        debounceRef.current[tab] = setTimeout(() => report(tab), 500);
      },
      [report],
    );

    useImperativeHandle(
      ref,
      () => ({
        setContent(tab: TabName, value: string) {
          const view = viewForTab(tab);

          clearTimeout(debounceRef.current[tab]);
          delete debounceRef.current[tab];
          contentRef.current[tab] = value;

          if (!view) return;

          const current = view.state.doc.toString();

          if (current !== value) {
            suppressRef.current = true;
            view.dispatch({
              changes: { from: 0, to: current.length, insert: value },
            });
            suppressRef.current = false;
          }
        },
        applyEdits() {
          for (const tab of ['code', 'config'] as const) {
            if (debounceRef.current[tab] === undefined) continue;

            clearTimeout(debounceRef.current[tab]);
            report(tab);
          }
        },
      }),
      [viewForTab, report],
    );

    useEffect(() => {
      let destroyed = false;

      async function initEditors() {
        const [
          { EditorView, basicSetup },
          { EditorState },
          { javascript },
          { tastyEditorTheme, suppressLezerHighlight },
          { shikiHighlight },
        ] = await Promise.all([
          import('codemirror'),
          import('@codemirror/state'),
          import('@codemirror/lang-javascript'),
          import('../lib/codemirror-theme'),
          import('../lib/shiki-highlight'),
        ]);

        if (destroyed) return;

        if (codeContainerRef.current && !codeViewRef.current) {
          codeViewRef.current = new EditorView({
            state: EditorState.create({
              doc: contentRef.current.code,
              extensions: [
                basicSetup,
                javascript({ jsx: true, typescript: true }),
                EditorView.contentAttributes.of({
                  'aria-label': 'Component code',
                }),
                tastyEditorTheme,
                suppressLezerHighlight,
                shikiHighlight('tsx'),
                EditorView.updateListener.of((update) => {
                  if (update.docChanged) reportLater('code');
                }),
              ],
            }),
            parent: codeContainerRef.current,
          });
        }

        if (configContainerRef.current && !configViewRef.current) {
          configViewRef.current = new EditorView({
            state: EditorState.create({
              doc: contentRef.current.config,
              extensions: [
                basicSetup,
                javascript({ jsx: false, typescript: true }),
                EditorView.contentAttributes.of({
                  'aria-label': 'Tasty configuration',
                }),
                tastyEditorTheme,
                suppressLezerHighlight,
                shikiHighlight('typescript'),
                EditorView.updateListener.of((update) => {
                  if (update.docChanged) reportLater('config');
                }),
              ],
            }),
            parent: configContainerRef.current,
          });
        }
      }

      initEditors();

      const timers = debounceRef.current;

      return () => {
        destroyed = true;
        clearTimeout(timers.code);
        clearTimeout(timers.config);
        codeViewRef.current?.destroy();
        configViewRef.current?.destroy();
        codeViewRef.current = null;
        configViewRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
      <EditorTabs
        label="Playground source"
        items={[
          { key: 'code', label: 'Code', container: codeContainerRef },
          { key: 'config', label: 'Config', container: configContainerRef },
        ]}
      />
    );
  },
);

export default CodeEditor;
