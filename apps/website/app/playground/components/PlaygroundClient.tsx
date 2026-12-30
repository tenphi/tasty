'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { tasty, useKeyframes } from '@tastyle/react';
import type { WebContainer } from '@webcontainer/api';
import { useToggleButton } from '@uniaria/react/toggle-button';
import { useButton } from '@uniaria/react/button';
import {
  IconRefresh,
  IconLink,
  IconArrowBackUp,
  IconDownload,
  IconToggleLeft,
  IconToggleRight,
} from '@tabler/icons-react';
import Workspace from './Workspace';
import CodeEditor from './CodeEditor';
import type { CodeEditorHandle } from './CodeEditor';
import OutputPanel from './OutputPanel';
import CssOutputPanel from './CssOutputPanel';
import {
  Panel,
  PanelHeaderBar,
  HeaderLabel,
  MobilePanelSelect,
  PreviewFrame,
  Toolbar,
  ToolbarSpacer,
  ToolbarButton,
  ExampleSelect,
  ModifiedBadge,
  CopiedToast,
} from './primitives';
import {
  DEFAULT_CONFIG,
  getSourceFiles,
  fetchPlaygroundSnapshot,
  PREVIEW_SCRIPT,
  SETUP_BINS_SCRIPT,
} from '../lib/project-files';
import { downloadProject } from '../lib/download-project';
import { prettifyCSS } from '../lib/prettify-css';
import { prettifyHTML } from '../lib/prettify-html';
import { splitCSS, type CssSections } from '../lib/reorder-css';
import {
  decodeHash,
  updateHashDebounced,
  upgradeHash,
  isStateModified,
  EXAMPLES,
  findExample,
  type PlaygroundState,
} from '../lib/hash-state';
import { PREVIEWS } from '../lib/previews';

type BootPhase =
  'coi-registering' | 'booting' | 'mounting' | 'starting' | 'ready' | 'error';

const PHASE_LABELS: Record<BootPhase, string> = {
  'coi-registering': 'Enabling cross-origin isolation\u2026',
  booting: 'Booting WebContainer\u2026',
  mounting: 'Mounting project files\u2026',
  starting: 'Starting dev server\u2026',
  ready: 'Ready!',
  error: 'Something went wrong.',
};

const PlaygroundWrap = tasty({
  styles: {
    display: 'flex',
    flow: 'column',
    height: '(100dvh - $header-height)',
    overflow: 'hidden',
  },
});

const OutputToggleButton = tasty(ToolbarButton, {
  styles: {
    hide: { _: false, '@mobile': true },
    fill: {
      _: '#clear',
      hovered: '#surface-3',
      selected: '#accent-text.10',
      'selected & hovered': '#accent-text.15',
    },
    color: { _: '#text-soft', hovered: '#text', selected: '#accent-text-3' },
  },
});

const ReloadButton = tasty(ToolbarButton, {
  styles: { padding: '0.5x 1x', alignSelf: 'center' },
});

function Reload({ onPress }: { onPress: () => void }) {
  const { parts } = useButton({ onPress });
  return (
    <ReloadButton
      {...parts.root}
      aria-label="Reload preview"
      title="Reload preview"
    >
      <IconRefresh size={16} />
    </ReloadButton>
  );
}

const Overlay = tasty({
  styles: {
    position: 'absolute',
    inset: { _: '0, $panel-header-height top', '@mobile': 0 },
    display: 'flex',
    flow: 'column',
    placeItems: 'center',
    placeContent: 'center',
    fill: '#surface-2',
    color: '#text',
    zIndex: 10,
    gap: '1x',
  },
});

const Spinner = tasty({
  styles: {
    width: '4x',
    height: '4x',
    '$border-width': '3px',
    border: '#border, #accent-text top',
    radius: 'round',
    '$spin-duration': '0.8s',
    animation: {
      _: 'spin $spin-duration linear infinite',
      '@reduce-motion': 'none',
    },
  },
});

const StatusText = tasty({
  as: 'p',
  styles: {
    preset: 't3',
    color: '#text-soft',
    margin: 0,
  },
});

const ErrorText = tasty({
  as: 'p',
  styles: {
    preset: 't3',
    color: '#coral-accent-text-2',
    margin: 0,
    textAlign: 'center',
    textWrap: 'balance',
  },
});

const WarmingBadge = tasty({
  styles: {
    position: 'absolute',
    inset: '1x right bottom',
    display: 'inline-flex',
    flow: 'row',
    placeItems: 'center',
    gap: '0.5x',
    fill: '#surface-2.9',
    color: '#text',
    radius: '1r',
    padding: '0.5x 1x',
    preset: 't4',
    zIndex: 11,
    border: '#border',
    pointerEvents: 'none',
  },
});

const WarmingSpinner = tasty(Spinner, {
  styles: {
    width: '1.5x',
    height: '1.5x',
    '$border-width': '2px',
  },
});

type MobilePanel = 'preview' | 'css' | 'html';

function canHydrateSlug(slug: string, isModified: boolean) {
  return (
    !isModified && !!findExample(slug) && PREVIEWS[slug]?.liveOnly === false
  );
}

function getInitialState() {
  const state = decodeHash(
    typeof window === 'undefined' ? '' : window.location.hash,
  );
  const isolated = typeof window !== 'undefined' && window.crossOriginIsolated;
  const preview =
    isolated && canHydrateSlug(state.slug, state.isModified)
      ? PREVIEWS[state.slug]
      : undefined;
  const phase: BootPhase = !isolated
    ? 'coi-registering'
    : preview
      ? 'ready'
      : 'booting';

  return { ...state, preview, phase };
}

const LessonNumber = tasty({
  as: 'span',
  styles: { preset: 'code', color: '#accent-text' },
});

const LessonTopic = tasty({
  as: 'span',
  styles: {
    hide: { _: false, '@tablet': true },
    margin: '1x left',
    color: '#text-soft',
    preset: 't3',
    whiteSpace: 'nowrap',
    Hook: { preset: 'code', color: '#accent-text' },
  },
  elements: { Hook: 'code' },
});

const EXAMPLE_OPTIONS = EXAMPLES.map((e, index) => ({
  value: e.slug,
  label: e.label,
  detail: e.hook ? `${e.topic} · ${e.hook}` : e.topic,
  icon: (
    <LessonNumber aria-hidden>
      {e.slug === 'blank' ? '＋' : String(index + 1).padStart(2, '0')}
    </LessonNumber>
  ),
}));

export default function PlaygroundClient() {
  useKeyframes(
    {
      from: { transform: 'rotate(0deg)' },
      to: { transform: 'rotate(360deg)' },
    },
    { name: 'spin' },
  );

  const [initialState] = useState(getInitialState);

  const [phase, setPhase] = useState<BootPhase>(initialState.phase);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<
    'hydrated' | 'warming' | 'live'
  >(initialState.phase === 'booting' ? 'live' : 'hydrated');
  const [previewSrc, setPreviewSrc] = useState(
    initialState.preview ? `/playground/preview/${initialState.slug}.html` : '',
  );
  const [cssSections, setCssSections] = useState<CssSections>(
    initialState.preview?.cssSections ?? {
      elements: '',
      tokens: '',
      utility: '',
    },
  );
  const [htmlOutput, setHtmlOutput] = useState(
    initialState.preview?.htmlOutput ?? '',
  );
  const [mobilePanel, setMobilePanel] = useState<MobilePanel>('preview');

  const registrationStartedRef = useRef(false);

  const [currentSlug, setCurrentSlug] = useState(initialState.slug);
  const lesson = findExample(currentSlug);
  const [isModified, setIsModified] = useState(initialState.isModified);
  const [showCopied, setShowCopied] = useState(false);
  const [showOutput, setShowOutput] = useState(true);

  const codeRef = useRef(initialState.code);
  const configRef = useRef(initialState.config);

  const editorRef = useRef<CodeEditorHandle>(null);
  const wcRef = useRef<WebContainer | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const bootStartedRef = useRef(false);
  const teardownRef = useRef(false);
  const previewModeRef = useRef(previewMode);
  useEffect(() => {
    previewModeRef.current = previewMode;
  }, [previewMode]);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const updateHash = useCallback(() => {
    const example = findExample(currentSlug);

    if (!example) return;

    const state: PlaygroundState = {
      slug: currentSlug,
      code: codeRef.current,
      config: configRef.current,
      isModified: isStateModified(
        {
          code: codeRef.current,
          config: configRef.current,
        },
        example,
      ),
    };

    setIsModified(state.isModified);
    updateHashDebounced(state);
  }, [currentSlug]);

  const writeAllFilesToWC = useCallback(
    async (code: string, config: string) => {
      const wc = wcRef.current;

      if (!wc) return;

      try {
        await Promise.all([
          wc.fs.writeFile('/src/App.tsx', code),
          wc.fs.writeFile('/src/config.ts', config),
        ]);
      } catch (err) {
        console.warn('Failed to write files:', err);
      }
    },
    [],
  );

  const showHydrated = useCallback((slug: string) => {
    const data = PREVIEWS[slug];
    setPreviewSrc(`/playground/preview/${slug}.html`);
    setPreviewMode('hydrated');
    setPhase('ready');
    if (data) {
      setCssSections(data.cssSections);
      setHtmlOutput(data.htmlOutput);
    }
  }, []);

  const bootWebContainer = useCallback(async () => {
    if (bootStartedRef.current) return;
    bootStartedRef.current = true;

    const win = window as Window &
      typeof globalThis & {
        chrome?: unknown;
        netscape?: unknown;
      };
    const supportsCredentialless =
      typeof win.chrome !== 'undefined' || typeof win.netscape !== 'undefined';
    const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
    const coepMode = supportsCredentialless ? 'credentialless' : 'require-corp';

    try {
      setPhase('booting');
      const { WebContainer } = await import('@webcontainer/api');

      if (teardownRef.current) return;

      const [wc, snapshotData] = await Promise.all([
        WebContainer.boot({
          coep: coepMode as 'credentialless' | 'require-corp',
          forwardPreviewErrors: true,
        }),
        fetchPlaygroundSnapshot(),
      ]);

      if (teardownRef.current) return;

      wcRef.current = wc;

      await wc.setPreviewScript(PREVIEW_SCRIPT);

      setPhase('mounting');
      await wc.mount(snapshotData);
      await wc.mount(getSourceFiles(codeRef.current, configRef.current));

      if (teardownRef.current) return;

      const setup = await wc.spawn('node', ['-e', SETUP_BINS_SCRIPT]);
      await setup.exit;

      if (teardownRef.current) return;

      setPhase('starting');
      const devServer = await wc.spawn('npm', ['run', 'dev']);

      devServer.output.pipeTo(
        new WritableStream({
          write(chunk) {
            // eslint-disable-next-line no-console
            console.log('[vite]', chunk);
          },
        }),
      );

      devServer.exit.then((code: number) => {
        if (code !== 0 && !teardownRef.current) {
          console.error('[vite] process exited with code', code);
          setPhase('error');
          setErrorMsg(
            isSafari
              ? 'Safari requires DevTools to be open during initial loading. Open DevTools (\u2325\u2318I), then reload the page. You can close them once the playground is ready.'
              : `Dev server crashed (exit code ${code}). Try reloading the page.`,
          );
        }
      });

      wc.on('server-ready', (_port: number, url: string) => {
        // Capture any edits made while the dev server was warming up so the
        // live preview reflects the very latest code/config, not the snapshot.
        void writeAllFilesToWC(codeRef.current, configRef.current);
        setPreviewSrc(url);
        setPreviewMode('live');
        setPhase('ready');
      });

      wc.on('error', (err: { message: string }) => {
        console.error('[webcontainer]', err.message);
      });
    } catch (err) {
      if (teardownRef.current) return;
      setPhase('error');
      setErrorMsg(
        err instanceof Error ? err.message : 'Unknown error during boot.',
      );
    }
  }, [writeAllFilesToWC]);

  const transitionToLive = useCallback(() => {
    if (bootStartedRef.current) return;
    setPreviewMode('warming');
    void bootWebContainer();
  }, [bootWebContainer]);

  useEffect(() => {
    if (window.crossOriginIsolated || registrationStartedRef.current) return;
    registrationStartedRef.current = true;

    const win = window as Window &
      typeof globalThis & {
        chrome?: unknown;
        netscape?: unknown;
        coi?: { coepCredentialless: () => boolean; quiet: boolean };
      };

    const supportsCredentialless =
      typeof win.chrome !== 'undefined' || typeof win.netscape !== 'undefined';

    win.coi = {
      coepCredentialless: () => supportsCredentialless,
      quiet: true,
    };

    const script = document.createElement('script');
    script.src = '/coi-serviceworker.js';
    script.onerror = () => {
      setPhase('error');
      setErrorMsg(
        'Failed to load cross-origin isolation script. Make sure coi-serviceworker.js is in public/.',
      );
    };
    document.head.appendChild(script);
  }, []);

  useEffect(() => {
    teardownRef.current = false;

    // Boot edited links on first load and restore live sessions after Fast Refresh.
    if (
      previewModeRef.current === 'warming' ||
      previewModeRef.current === 'live'
    ) {
      void bootWebContainer();
    }

    return () => {
      teardownRef.current = true;
      // Strict Mode can replay this effect while the first boot is still pending.
      if (wcRef.current) {
        wcRef.current.teardown();
        wcRef.current = null;
        bootStartedRef.current = false;
      }
    };
  }, [bootWebContainer]);

  useEffect(() => {
    function syncRootStates() {
      const iframe = iframeRef.current;
      if (!iframe?.contentWindow) return;

      const root = document.documentElement;
      iframe.contentWindow.postMessage(
        {
          type: 'tasty-playground-root-states',
          schema: root.dataset.schema || null,
          contrast: root.dataset.contrast || null,
        },
        '*',
      );
    }

    function handleMessage(event: MessageEvent) {
      const frame = iframeRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      if (event.data?.type === 'tasty-playground-update') {
        if (previewModeRef.current === 'live') {
          setCssSections(splitCSS(prettifyCSS(event.data.css || '')));
        } else if (
          frame.getAttribute('src') !==
          `/playground/preview/${event.data.slug}.html`
        ) {
          // Ignore late updates from the last lesson.
          return;
        }
        setHtmlOutput(prettifyHTML(event.data.html || ''));
      } else if (event.data?.type === 'tasty-playground-request-root-states') {
        syncRootStates();
      }
    }

    window.addEventListener('message', handleMessage);

    const rootObserver = new MutationObserver(syncRootStates);
    rootObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-schema', 'data-contrast'],
    });

    return () => {
      window.removeEventListener('message', handleMessage);
      rootObserver.disconnect();
    };
  }, []);

  useEffect(() => {
    async function handleHashChange() {
      await upgradeHash();

      const state = decodeHash(window.location.hash);

      codeRef.current = state.code;
      configRef.current = state.config;
      setCurrentSlug(state.slug);
      setIsModified(state.isModified);

      editorRef.current?.setContent('code', state.code);
      editorRef.current?.setContent('config', state.config);

      if (
        canHydrateSlug(state.slug, state.isModified) &&
        !bootStartedRef.current
      ) {
        showHydrated(state.slug);
      } else if (bootStartedRef.current) {
        // WebContainer already running — push the new files to it (covers
        // dirty->dirty, pristine->dirty, and dirty->pristine transitions).
        void writeAllFilesToWC(state.code, state.config);
      } else {
        // Dirty (or live-only) snapshot and nothing booted yet — boot now.
        setPreviewMode('live');
        void bootWebContainer();
      }
    }

    window.addEventListener('hashchange', handleHashChange);

    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [bootWebContainer, showHydrated, writeAllFilesToWC]);

  const handleCodeChange = useCallback(
    (code: string) => {
      codeRef.current = code;
      const mode = previewModeRef.current;
      if (mode === 'hydrated') {
        transitionToLive();
      } else if (mode === 'live') {
        wcRef.current?.fs
          .writeFile('/src/App.tsx', code)
          .catch((err: unknown) =>
            console.warn('Failed to write App.tsx:', err),
          );
      }
      // warming: the boot path mounts codeRef.current and re-writes it on
      // server-ready, so edits made during warmup are captured automatically.
      updateHash();
    },
    [transitionToLive, updateHash],
  );

  const handleConfigChange = useCallback(
    (config: string) => {
      configRef.current = config;
      const mode = previewModeRef.current;
      if (mode === 'hydrated') {
        transitionToLive();
      } else if (mode === 'live') {
        wcRef.current?.fs
          .writeFile('/src/config.ts', config)
          .catch((err: unknown) =>
            console.warn('Failed to write config.ts:', err),
          );
      }
      updateHash();
    },
    [transitionToLive, updateHash],
  );

  const handleExampleChange = useCallback(
    (slug: string) => {
      const example = findExample(slug);

      if (!example) return;

      editorRef.current?.flushPending();

      codeRef.current = example.code;
      configRef.current = DEFAULT_CONFIG;
      setCurrentSlug(slug);
      setIsModified(false);

      editorRef.current?.setContent('code', example.code);
      editorRef.current?.setContent('config', DEFAULT_CONFIG);

      if (canHydrateSlug(slug, false) && !bootStartedRef.current) {
        showHydrated(slug);
      } else if (bootStartedRef.current) {
        void writeAllFilesToWC(example.code, DEFAULT_CONFIG);
      } else {
        setPreviewMode('live');
        void bootWebContainer();
      }

      const url = new URL(window.location.href);

      url.hash = slug;
      window.history.replaceState(null, '', url.toString());
    },
    [bootWebContainer, showHydrated, writeAllFilesToWC],
  );

  const handleReset = useCallback(() => {
    const example = findExample(currentSlug);

    if (!example) return;

    editorRef.current?.flushPending();

    codeRef.current = example.code;
    configRef.current = DEFAULT_CONFIG;
    setIsModified(false);

    editorRef.current?.setContent('code', example.code);
    editorRef.current?.setContent('config', DEFAULT_CONFIG);

    if (!bootStartedRef.current) {
      // Never booted (pristine the whole time) — swap back to the hydrated
      // static preview. No WebContainer to tear down.
      showHydrated(currentSlug);
    } else {
      // WebContainer is live — push the reset files; the dev server keeps
      // running (HMR will refresh the preview).
      void writeAllFilesToWC(example.code, DEFAULT_CONFIG);
    }

    const url = new URL(window.location.href);

    url.hash = example.slug;
    window.history.replaceState(null, '', url.toString());
  }, [currentSlug, showHydrated, writeAllFilesToWC]);

  const handleCopyLink = useCallback(() => {
    navigator.clipboard.writeText(window.location.href).then(() => {
      setShowCopied(true);
      clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => setShowCopied(false), 1500);
    });
  }, []);

  const handleDownload = useCallback(() => {
    downloadProject(codeRef.current, configRef.current, currentSlug);
  }, [currentSlug]);

  const isLoading = phase !== 'ready' && phase !== 'error';

  const handleReload = useCallback(() => {
    if (iframeRef.current && previewSrc) {
      iframeRef.current.src = previewSrc;
    }
  }, [previewSrc]);

  const handleMobilePanelChange = useCallback((value: string) => {
    setMobilePanel(value as MobilePanel);
  }, []);

  const reset = useButton({ onPress: handleReset });
  const share = useButton({ onPress: handleCopyLink });
  const download = useButton({ onPress: handleDownload });
  const outputToggle = useToggleButton({
    isSelected: showOutput,
    onSelectedChange: setShowOutput,
  });

  return (
    <PlaygroundWrap>
      <Toolbar>
        <ExampleSelect
          value={currentSlug}
          options={EXAMPLE_OPTIONS}
          onChange={handleExampleChange}
        />
        {lesson && !isModified && (
          <LessonTopic>
            {lesson.topic}
            {lesson.hook && (
              <>
                {' '}
                · UniAria <LessonTopic.Hook>{lesson.hook}</LessonTopic.Hook>
              </>
            )}
          </LessonTopic>
        )}
        <ModifiedBadge mods={{ visible: isModified }}>(modified)</ModifiedBadge>
        {isModified && (
          <ToolbarButton
            {...reset.parts.root}
            aria-label="Reset to original"
            title="Reset to original"
          >
            <IconArrowBackUp size={16} />
            <ToolbarButton.Text>Reset</ToolbarButton.Text>
          </ToolbarButton>
        )}
        <ToolbarSpacer />
        <CopiedToast role="status" mods={{ visible: showCopied }}>
          {showCopied ? 'Copied!' : null}
        </CopiedToast>
        <OutputToggleButton
          {...outputToggle.parts.root}
          aria-label="Output panels"
          title={showOutput ? 'Hide output panels' : 'Show output panels'}
        >
          {showOutput ? (
            <IconToggleRight size={16} />
          ) : (
            <IconToggleLeft size={16} />
          )}
          Output
        </OutputToggleButton>
        <ToolbarButton
          {...share.parts.root}
          aria-label="Copy link"
          title="Copy link to clipboard"
        >
          <IconLink size={16} />
          <ToolbarButton.Text>Share</ToolbarButton.Text>
        </ToolbarButton>
        <ToolbarButton
          {...download.parts.root}
          aria-label="Download project"
          title="Download as zip"
        >
          <IconDownload size={16} />
          <ToolbarButton.Text>Download</ToolbarButton.Text>
        </ToolbarButton>
      </Toolbar>
      <Workspace
        showOutput={showOutput}
        previewHidden={mobilePanel !== 'preview'}
        source={
          <CodeEditor
            ref={editorRef}
            initialCode={initialState.code}
            initialConfig={initialState.config}
            onCodeChange={handleCodeChange}
            onConfigChange={handleConfigChange}
          />
        }
        mobileToolbar={
          <PanelHeaderBar mods={{ mobile: true }}>
            <MobilePanelSelect
              value={mobilePanel}
              onChange={handleMobilePanelChange}
            />
            {mobilePanel === 'preview' && phase === 'ready' && (
              <Reload onPress={handleReload} />
            )}
          </PanelHeaderBar>
        }
        preview={
          <>
            <PanelHeaderBar>
              <HeaderLabel>Preview</HeaderLabel>
              {phase === 'ready' && <Reload onPress={handleReload} />}
            </PanelHeaderBar>
            {(previewMode === 'live' && isLoading) || phase === 'error' ? (
              <Overlay>
                {phase === 'error' ? (
                  <ErrorText>{errorMsg || PHASE_LABELS.error}</ErrorText>
                ) : (
                  <>
                    <Spinner />
                    <StatusText>{PHASE_LABELS[phase]}</StatusText>
                  </>
                )}
              </Overlay>
            ) : null}
            {previewMode === 'warming' && phase !== 'error' && (
              <WarmingBadge>
                <WarmingSpinner />
                Activating live preview…
              </WarmingBadge>
            )}
            <PreviewFrame
              // Reusing a static iframe adds a separate browser history entry per lesson.
              key={previewMode === 'live' ? 'live' : previewSrc}
              ref={iframeRef}
              src={previewSrc || 'about:blank'}
              title="Playground preview"
              allow="cross-origin-isolated"
            />
          </>
        }
        output={
          <>
            <Panel mods={{ mobileHidden: mobilePanel !== 'css' }}>
              <CssOutputPanel sections={cssSections} />
            </Panel>

            <Panel mods={{ mobileHidden: mobilePanel !== 'html' }}>
              <OutputPanel
                label="HTML Output"
                value={htmlOutput}
                language="html"
              />
            </Panel>
          </>
        }
      />
    </PlaygroundWrap>
  );
}
