'use client';

import {
  useState,
  useEffect,
  useCallback,
  useRef,
  useSyncExternalStore,
} from 'react';
import { tasty, useKeyframes } from '@tenphi/tasty';
import type { WebContainer } from '@webcontainer/api';
import { useToggleButton } from '@uniaria/react/toggle-button';
import { useMove } from '@react-aria/interactions';
import {
  IconRefresh,
  IconLink,
  IconArrowBackUp,
  IconDownload,
  IconToggleLeft,
  IconToggleRight,
} from '@tabler/icons-react';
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
  OutputSection,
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
import { prettifyHTML } from '../lib/prettify-html';
import { splitCSS, type CssSections } from '../lib/reorder-css';
import {
  decodeHash,
  updateHashDebounced,
  isStateModified,
  EXAMPLES,
  findExample,
  type PlaygroundState,
} from '../lib/hash-state';
import { PREVIEWS } from '../lib/previews';

type BootPhase =
  | 'coi-check'
  | 'coi-registering'
  | 'booting'
  | 'mounting'
  | 'starting'
  | 'ready'
  | 'error';

const PHASE_LABELS: Record<BootPhase, string> = {
  'coi-check': 'Checking cross-origin isolation\u2026',
  'coi-registering': 'Enabling cross-origin isolation\u2026',
  booting: 'Booting WebContainer\u2026',
  mounting: 'Mounting project files\u2026',
  starting: 'Starting dev server\u2026',
  ready: 'Ready!',
  error: 'Something went wrong.',
};

function useLocalStorage<T>(
  key: string,
  defaultValue: T,
): [T, (value: T | ((prev: T) => T)) => void] {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const handler = (e: StorageEvent) => {
        if (e.key === key) onStoreChange();
      };
      window.addEventListener('storage', handler);
      return () => window.removeEventListener('storage', handler);
    },
    [key],
  );

  const getSnapshot = useCallback(() => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }, [key]);

  const raw = useSyncExternalStore(subscribe, getSnapshot, () => null);
  const value: T = raw !== null ? (JSON.parse(raw) as T) : defaultValue;

  const setValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      const current =
        localStorage.getItem(key) !== null
          ? (JSON.parse(localStorage.getItem(key)!) as T)
          : defaultValue;
      const resolved = next instanceof Function ? next(current) : next;
      localStorage.setItem(key, JSON.stringify(resolved));
      window.dispatchEvent(
        new StorageEvent('storage', {
          key,
          newValue: JSON.stringify(resolved),
        }),
      );
    },
    [key, defaultValue],
  );

  return [value, setValue];
}

const PlaygroundWrap = tasty({
  styles: {
    display: 'flex',
    flow: 'column',
    height: '(100dvh - $header-height)',
    overflow: 'hidden',
  },
});

const PlaygroundGrid = tasty({
  styles: {
    display: 'grid',
    gridColumns: {
      '': '($left-col, 50%) minmax(0, 1fr)',
      '@mobile': '1fr',
    },
    gridRows: {
      '': '($top-row, 70%) minmax(0, 1fr)',
      outputHidden: '1fr',
      'outputHidden & @mobile': '1fr 1fr',
    },
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    height: 'min 0',
    overflow: 'hidden',
    position: 'relative',
  },
});

const OutputPanelsWrapper = tasty({
  styles: {
    display: 'contents',
    hide: {
      '': false,
      hidden: true,
      'hidden & @mobile': false,
    },
  },
});

const OutputToggleButton = tasty({
  as: 'button',
  styles: {
    display: 'inline-flex',
    hide: {
      '': false,
      '@mobile': true,
    },
    placeItems: 'center',
    placeContent: 'center',
    gap: '0.5x',
    padding: '0.5x 1.5x',
    fill: {
      '': '#clear',
      'hovered | selected': '#surface-3',
    },
    color: {
      '': '#text-soft',
      'hovered | selected': '#text',
    },
    border: 'none',
    cursor: 'pointer',
    radius: '$button-radius',
    transition: 'theme',
    preset: 'label',
    flexShrink: 0,
    whiteSpace: 'nowrap',
  },
});

const ReloadButton = tasty({
  as: 'button',
  styles: {
    display: 'inline-flex',
    placeItems: 'center',
    placeContent: 'center',
    padding: '0.5x',
    fill: '#clear',
    color: {
      '': '#text-soft',
      ':hover': '#text',
    },
    border: 'none',
    cursor: 'pointer',
    radius: '0.5r',
    transition: 'theme',
  },
});

const Overlay = tasty({
  styles: {
    position: 'absolute',
    inset: { '': '0, $panel-header-height top', '@mobile': 0 },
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
      '': 'spin $spin-duration linear infinite',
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
    color: '#coral-accent-text',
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
    fill: '#surface-2',
    fillOpacity: 0.9,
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

// Keep the first movement over the preview iframe in the same document.
function captureDrag(event: React.PointerEvent<HTMLDivElement>) {
  event.currentTarget.setPointerCapture(event.pointerId);
}

const ResizeHandle = tasty({
  styles: {
    position: 'absolute',
    inset: '0 top bottom, ($left-col, 50%) left',
    width: '1.125x',
    margin: '-0.5x left',
    cursor: 'col-resize',
    touchAction: 'none',
    zIndex: 20,
    display: 'flex',
    hide: {
      '': false,
      '@mobile': true,
    },
    placeItems: 'center',
    placeContent: 'center',
    Indicator: {
      width: {
        '': '1bw',
        'dragging | :hover': '0.375x',
      },
      height: '100%',
      fill: {
        '': '#border',
        'dragging | :hover': '#accent-text',
      },
      $transition: { '': '0.15s', '@reduce-motion': '0s' },
      transition: 'fill, width',
      radius: 'round',
    },
  },
  elements: {
    Indicator: 'div',
  },
});

const DragOverlay = tasty({
  styles: {
    position: 'absolute',
    inset: 0,
    zIndex: 15,
    cursor: { '': 'col-resize', vertical: 'row-resize' },
  },
});

const VerticalResizeHandle = tasty({
  styles: {
    position: 'absolute',
    inset: '0 left right, ($top-row, 70%) top',
    height: '1.125x',
    margin: '-0.5x top',
    cursor: 'row-resize',
    touchAction: 'none',
    zIndex: 20,
    display: 'flex',
    hide: {
      '': false,
      '@mobile': true,
    },
    placeItems: 'center',
    placeContent: 'center',
    Indicator: {
      height: {
        '': '1bw',
        'dragging | :hover': '0.375x',
      },
      width: '100%',
      fill: {
        '': '#border',
        'dragging | :hover': '#accent-text',
      },
      $transition: { '': '0.15s', '@reduce-motion': '0s' },
      transition: 'fill, height',
      radius: 'round',
    },
  },
  elements: {
    Indicator: 'div',
  },
});

type MobilePanel = 'preview' | 'css' | 'html';

function getInitialState(): PlaygroundState {
  if (typeof window === 'undefined') {
    return {
      slug: EXAMPLES[0].slug,
      code: EXAMPLES[0].code,
      config: DEFAULT_CONFIG,
      isModified: false,
    };
  }

  return decodeHash(window.location.hash);
}

const EXAMPLE_OPTIONS = EXAMPLES.map((e) => ({
  value: e.slug,
  label: e.label,
}));

export default function PlaygroundClient() {
  useKeyframes(
    {
      from: { transform: 'rotate(0deg)' },
      to: { transform: 'rotate(360deg)' },
    },
    { name: 'spin' },
  );

  const initialState = useRef(getInitialState());

  const [phase, setPhase] = useState<BootPhase>('coi-check');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<
    'hydrated' | 'warming' | 'live'
  >('hydrated');
  const [previewSrc, setPreviewSrc] = useState('');
  const [cssSections, setCssSections] = useState<CssSections>({
    elements: '',
    tokens: '',
    utility: '',
  });
  const [htmlOutput, setHtmlOutput] = useState('');
  const [mobilePanel, setMobilePanel] = useState<MobilePanel>('preview');

  const initDoneRef = useRef(false);

  const [currentSlug, setCurrentSlug] = useState(initialState.current.slug);
  const [isModified, setIsModified] = useState(initialState.current.isModified);
  const [showCopied, setShowCopied] = useState(false);
  const [showOutput, setShowOutput] = useState(true);

  const codeRef = useRef(initialState.current.code);
  const configRef = useRef(initialState.current.config);

  const editorRef = useRef<CodeEditorHandle>(null);
  const wcRef = useRef<WebContainer | null>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const bootStartedRef = useRef(false);
  const teardownRef = useRef(false);
  const previewModeRef = useRef(previewMode);
  useEffect(() => {
    previewModeRef.current = previewMode;
  }, [previewMode]);
  const [leftWidth, setLeftWidth] = useLocalStorage('playground:leftWidth', 50);
  const [isHDragging, setIsHDragging] = useState(false);
  const [topHeight, setTopHeight] = useLocalStorage('playground:topHeight', 70);
  const [isVDragging, setIsVDragging] = useState(false);

  const copiedTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  const { moveProps: hMoveProps } = useMove({
    onMoveStart() {
      setIsHDragging(true);
    },
    onMove(e) {
      const grid = gridRef.current;
      if (!grid) return;
      const gridWidth = grid.getBoundingClientRect().width;
      const deltaPercent = (e.deltaX / gridWidth) * 100;
      setLeftWidth((prev) => Math.min(80, Math.max(20, prev + deltaPercent)));
    },
    onMoveEnd() {
      setIsHDragging(false);
    },
  });

  const { moveProps: vMoveProps } = useMove({
    onMoveStart() {
      setIsVDragging(true);
    },
    onMove(e) {
      const grid = gridRef.current;
      if (!grid) return;
      const gridHeight = grid.getBoundingClientRect().height;
      const deltaPercent = (e.deltaY / gridHeight) * 100;
      setTopHeight((prev) => Math.min(80, Math.max(20, prev + deltaPercent)));
    },
    onMoveEnd() {
      setIsVDragging(false);
    },
  });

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

  const canHydrateSlug = useCallback(
    (slug: string, isModified: boolean) =>
      !isModified &&
      !!findExample(slug) &&
      !!PREVIEWS[slug] &&
      !PREVIEWS[slug].liveOnly,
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
    if (typeof window === 'undefined' || initDoneRef.current) return;
    initDoneRef.current = true;

    const win = window as Window &
      typeof globalThis & {
        chrome?: unknown;
        netscape?: unknown;
        coi?: { coepCredentialless: () => boolean; quiet: boolean };
      };

    const supportsCredentialless =
      typeof win.chrome !== 'undefined' || typeof win.netscape !== 'undefined';

    if (!window.crossOriginIsolated) {
      setPhase('coi-registering');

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
      return;
    }

    // Cross-origin isolation is active — decide hydrated vs live.
    const initial = initialState.current;

    if (canHydrateSlug(initial.slug, initial.isModified)) {
      showHydrated(initial.slug);
    } else {
      setPreviewMode('live');
      void bootWebContainer();
    }
  }, [bootWebContainer, canHydrateSlug, showHydrated]);

  useEffect(() => {
    teardownRef.current = false;

    // Fast Refresh recovery: if we were unmounted while warming or live, the
    // WebContainer was torn down. Restart it now to restore the session.
    if (
      previewModeRef.current === 'warming' ||
      previewModeRef.current === 'live'
    ) {
      bootStartedRef.current = false;
      void bootWebContainer();
    }

    return () => {
      teardownRef.current = true;
      wcRef.current?.teardown();
      wcRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      if (event.data?.type === 'tasty-playground-update') {
        // Only mirror the live WebContainer preview's postback into the output
        // panels. While hydrated/warming, the panels are sourced from the
        // prebuilt preview data (and the dev server hasn't taken over yet).
        if (previewModeRef.current !== 'live') return;
        setCssSections(splitCSS(event.data.css || ''));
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
    function handleHashChange() {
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
  }, [bootWebContainer, canHydrateSlug, showHydrated, writeAllFilesToWC]);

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
    [bootWebContainer, canHydrateSlug, showHydrated, writeAllFilesToWC],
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
        <ModifiedBadge mods={{ visible: isModified }}>(modified)</ModifiedBadge>
        {isModified && (
          <ToolbarButton
            onClick={handleReset}
            aria-label="Reset to original"
            title="Reset to original"
          >
            <IconArrowBackUp size={14} />
            <ToolbarButton.Text>Reset</ToolbarButton.Text>
          </ToolbarButton>
        )}
        <ToolbarSpacer />
        <CopiedToast mods={{ visible: showCopied }}>Copied!</CopiedToast>
        <OutputToggleButton
          {...outputToggle.parts.root}
          aria-label="Output panels"
          title={showOutput ? 'Hide output panels' : 'Show output panels'}
        >
          {showOutput ? (
            <IconToggleRight size={14} />
          ) : (
            <IconToggleLeft size={14} />
          )}
          Output
        </OutputToggleButton>
        <ToolbarButton
          onClick={handleCopyLink}
          aria-label="Copy link"
          title="Copy link to clipboard"
        >
          <IconLink size={14} />
          <ToolbarButton.Text>Share</ToolbarButton.Text>
        </ToolbarButton>
        <ToolbarButton
          onClick={handleDownload}
          aria-label="Download project"
          title="Download as zip"
        >
          <IconDownload size={14} />
          <ToolbarButton.Text>Download</ToolbarButton.Text>
        </ToolbarButton>
      </Toolbar>
      <PlaygroundGrid
        ref={gridRef}
        tokens={{ '$left-col': `${leftWidth}%`, '$top-row': `${topHeight}%` }}
        mods={{ outputHidden: !showOutput }}
      >
        {(isHDragging || isVDragging) && (
          <DragOverlay mods={{ vertical: isVDragging }} />
        )}
        <ResizeHandle
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize columns"
          aria-valuenow={Math.round(leftWidth)}
          aria-valuemin={20}
          aria-valuemax={80}
          tabIndex={0}
          mods={{ dragging: isHDragging }}
          onPointerDownCapture={captureDrag}
          {...hMoveProps}
        >
          <ResizeHandle.Indicator />
        </ResizeHandle>
        <Panel>
          <CodeEditor
            ref={editorRef}
            initialCode={initialState.current.code}
            initialConfig={initialState.current.config}
            onCodeChange={handleCodeChange}
            onConfigChange={handleConfigChange}
          />
        </Panel>

        <OutputSection>
          <PanelHeaderBar mods={{ mobile: true }}>
            <MobilePanelSelect
              value={mobilePanel}
              onChange={handleMobilePanelChange}
            />
            {mobilePanel === 'preview' && phase === 'ready' && (
              <ReloadButton onClick={handleReload} aria-label="Reload preview">
                <IconRefresh size={14} />
              </ReloadButton>
            )}
          </PanelHeaderBar>
          <Panel mods={{ mobileHidden: mobilePanel !== 'preview' }}>
            <PanelHeaderBar>
              <HeaderLabel>Preview</HeaderLabel>
              {phase === 'ready' && (
                <ReloadButton
                  onClick={handleReload}
                  aria-label="Reload preview"
                  title="Reload preview"
                >
                  <IconRefresh size={14} />
                </ReloadButton>
              )}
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
              key={previewMode === 'live' ? 'live' : 'static'}
              ref={iframeRef}
              src={previewSrc || 'about:blank'}
              title="Playground preview"
              allow="cross-origin-isolated"
            />
          </Panel>

          {showOutput && (
            <VerticalResizeHandle
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize rows"
              aria-valuenow={Math.round(topHeight)}
              aria-valuemin={20}
              aria-valuemax={80}
              tabIndex={0}
              mods={{ dragging: isVDragging }}
              onPointerDownCapture={captureDrag}
              {...vMoveProps}
            >
              <VerticalResizeHandle.Indicator />
            </VerticalResizeHandle>
          )}

          <OutputPanelsWrapper mods={{ hidden: !showOutput }}>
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
          </OutputPanelsWrapper>
        </OutputSection>
      </PlaygroundGrid>
    </PlaygroundWrap>
  );
}
