import { canExportDiagram, createDiagramDownload } from './export.js';
import { copyText } from './clipboard.js';
import { useCardPreview } from './card-preview.js';
import { cardDraftKey, canKeepDraft } from './drafts.js';
import { selectSourceLine, SyntaxDiagnostic } from './diagnostics.js';
import { ExportMenu } from './export-menu.js';
import { previewPlaceholderState } from './streaming.js';
import { CopyFeedbackButton, React, button, codeStyle, h, layer, note, pane, quiet, subtle, toolbar, toolbarButton, useCopyFeedback } from './ui.js';
import { diagramViewportHeight } from './viewport.js';

const { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } = React;

// Include the usual zoom toolbar height so switching tabs does not resize the conversation card.
const chatView = { height: `calc(${diagramViewportHeight} + 45px)`, minWidth: 0, maxWidth: '100%', overflow: 'auto' };

export function createFence({ useText, DiagramViewport, Fullscreen, revision, toolbarPreferences, drafts, previewQueue }) {
  return function Card({ code, children, sessionId, streaming, sidebar }) {
    const t = useText();
    const config = useSyncExternalStore(revision.subscribe, revision.snapshot);
    const toolbarMode = useSyncExternalStore(toolbarPreferences.subscribe, toolbarPreferences.snapshot);
    const anchor = useRef(null);
    const [draftKey, setDraftKey] = useState(null);
    const editorId = useId();
    const editor = useRef(null);
    const activeViewButton = useRef(null);
    const diagramContent = useRef(null);
    const previewBody = useRef(null);
    const viewChosen = useRef(false);
    const [jumpLine, setJumpLine] = useState(null);
    const download = useRef(null);
    const downloads = useRef(new Map());
    const [view, setView] = useState('diagram');
    const [draft, setDraft] = useState(null);
    const [fullscreen, setFullscreen] = useState(false);
    const [feedback, setFeedback] = useState(null);
    const copyFeedback = useCopyFeedback();
    const [exporting, setExporting] = useState(false);
    const [approved, setApproved] = useState(null);
    const source = draft ?? code;
    const isSidebar = Boolean(sidebar);
    const backend = sidebar?.backend;
    const serverUrl = backend?.serverUrl;
    const autoServer = Boolean(serverUrl && backend.autoServer);
    const needsConsent = Boolean(serverUrl && !autoServer);
    const allowed = !isSidebar || (backend?.mode && (!needsConsent || (
      approved?.source === source && approved.backend === backend
    )));
    const enabled = view !== 'source' && allowed;
    const action = !isSidebar ? 'render' : autoServer ? 'render-sidebar-auto' : 'render-sidebar';
    const { visible, preview, current, failure, pending, staleWhileStreaming, retry } = useCardPreview({
      anchor, code, draft, streaming, config: isSidebar ? backend : config, enabled,
      previewQueue, action, serverUrl,
    });
    const backendChanged = sidebar && failure?.message === 'sidebar_backend_changed';

    function keepActionFocus(event, fallback = activeViewButton.current) {
      if (event.currentTarget.ownerDocument.activeElement === event.currentTarget) {
        fallback?.focus({ preventScroll: true });
      }
    }

    function renderOnServer(event) {
      keepActionFocus(event);
      setApproved({ source, backend });
      retry();
    }

    function reloadBackend(event) {
      keepActionFocus(event);
      setApproved(null);
      retry();
      sidebar.reload();
    }

    useLayoutEffect(() => {
      if (jumpLine === null || !editor.current) return;
      selectSourceLine(editor.current, jumpLine);
      setJumpLine(null);
    }, [jumpLine, view]);

    useLayoutEffect(() => {
      if (streaming || isSidebar) return;
      // Older hosts may not annotate transcript rows. Those cards keep drafts locally.
      const key = cardDraftKey(anchor.current, sessionId);
      setDraftKey(key);
      setDraft(drafts.get(key, code));
    }, [streaming, code, sessionId, isSidebar]);

    useEffect(() => {
      if (streaming || isSidebar || failure?.message !== 'syntax' || draft !== null || viewChosen.current) return;
      viewChosen.current = true;
      const content = diagramContent.current;
      // Switching views would unmount the native code and preview controls.
      if (!content?.contains(content.ownerDocument.activeElement)) {
        setView(active => active === 'diagram' ? 'edit' : active);
      }
    }, [streaming, isSidebar, failure, draft]);

    useEffect(() => {
      const urls = downloads.current;
      return () => {
        for (const [url, timer] of urls) {
          clearTimeout(timer);
          URL.revokeObjectURL(url);
        }
        urls.clear();
      };
    }, []);

    function chooseView(next) {
      if (streaming && next === 'edit') return;
      viewChosen.current = true;
      if (next === 'source') setApproved(null);
      setView(next);
    }

    function jumpToSource(line) {
      chooseView('edit');
      setJumpLine(line);
    }

    function changeDraft(next) {
      if (streaming) return;
      setApproved(null);
      setDraft(next === code ? null : next);
      drafts.update(draftKey, code, next);
      setFeedback(null);
    }

    async function copySource() {
      copyFeedback.reset();
      setFeedback(null);
      try {
        await copyText(source, anchor.current);
        copyFeedback.announceCopied();
      } catch {
        setFeedback({ message: 'copyFailed', error: true });
      }
    }

    async function exportFile(format) {
      if (exporting || !canExportDiagram(format, current)) return;
      const link = download.current;
      setFeedback(null);
      setExporting(true);
      try {
        const { data, filename } = createDiagramDownload(format, source, current);
        // Keep downloads that need no conversion in the original click handler.
        const blob = data instanceof Blob ? data : await data;
        if (!link.isConnected) return;
        const href = URL.createObjectURL(blob);
        downloads.current.set(href, setTimeout(() => {
          URL.revokeObjectURL(href);
          downloads.current.delete(href);
        }, 30_000));
        link.href = href;
        link.download = filename;
        link.click();
      } catch {
        if (link.isConnected) setFeedback({ message: 'exportFailed', error: true });
      } finally {
        if (link.isConnected) setExporting(false);
      }
    }

    function openFullscreen() {
      viewChosen.current = true;
      setFullscreen(true);
    }

    // Keep streaming in the final card's fixed viewport; raw source remains available through Code.
    const placeholderState = previewPlaceholderState({ preview, failure, streaming, pending, visible, enabled });
    const loadingPreview = placeholderState === 'waiting' || placeholderState === 'streaming' || placeholderState === 'rendering';
    const failedPreview = placeholderState === 'failed';
    const chatDiagram = !isSidebar && view === 'diagram';
    const syntaxFailure = !streaming && view !== 'source' && failure?.message === 'syntax';
    function retryPreview(event) {
      keepActionFocus(event, syntaxFailure ? previewBody.current ?? undefined : undefined);
      retry();
    }
    const diagnostic = syntaxFailure && h(SyntaxDiagnostic, {
      t, diagnostic: failure.diagnostic, source, onJump: jumpToSource,
      onRetry: needsConsent ? undefined : retryPreview,
    });
    const previewPanel = embedded => {
      const fillCard = chatDiagram && !embedded;
      return h('div', { style: embedded ? { ...pane, flex: '1 1 300px' }
        : fillCard ? { display: 'flex', flexDirection: 'column', flex: '1 0 auto' } : undefined },
        staleWhileStreaming && h('div', { style: { padding: 8 } }, note(t('lastPreview'))),
        (preview || (embedded && !isSidebar) || loadingPreview || failedPreview) && h(DiagramViewport, {
          preview, embedded, toolbarMode, onFullscreen: openFullscreen, isSidebar, fillCard, diagnostic, bodyRef: previewBody,
          loading: placeholderState === 'streaming' || placeholderState === 'rendering',
          placeholder: failedPreview && (!fillCard || streaming) ? t(failure.message) : placeholderState === 'waiting' ? t('waitingPreview')
            : placeholderState === 'streaming' ? t('streaming') : placeholderState === 'rendering' ? t('rendering') : null,
          failed: failedPreview,
        }),
        !streaming && pending && preview && h('div', { style: { padding: 8 } }, note(t('updating'))));
    };
    const backendPanel = isSidebar && !backend?.mode && view !== 'source' && h('div', {
      style: { display: 'grid', gap: 6, padding: 8, overflowWrap: 'anywhere' },
    }, backend?.error ? h(React.Fragment, null, note(t(backend.error), true),
      h('div', null, button(t('reload'), { onClick: reloadBackend }))) : note(t('loading')));
    const serverPanel = needsConsent && view !== 'source' && !pending && !current && !backendChanged && h('div', {
      style: { display: 'grid', gap: 6, padding: 8, overflowWrap: 'anywhere' },
    }, note(t('sidebarSendHint', { url: serverUrl })),
    preview && !failure && note(t('lastPreview')),
    h('div', null, button(t('sidebarSend'), { onClick: renderOnServer })));
    const errorPanel = !streaming && view !== 'source' && failure && !syntaxFailure && h('div', { style: { display: 'grid', gap: 6, padding: 8 } },
      note(t(failure.message), true),
      preview && note(t('lastPreview')),
      backendChanged ? h('div', null, button(t('reload'), { onClick: reloadBackend }))
        : !needsConsent && h('div', null, button(t('retry'), { onClick: retryPreview })));

    const codeView = () => draft === null
      ? sidebar ? h('span', { hidden: true, 'data-dsh-plantuml-native-source': '' }) : children
      : h('pre', {
        style: { ...codeStyle, margin: 0, padding: 12, whiteSpace: 'pre',
          ...(isSidebar && { overflow: 'auto', maxHeight: '55vh' }) },
      }, source);

    return h('section', { ref: anchor, 'aria-label': 'PlantUML', 'data-dsh-plantuml-sidebar-card': sidebar ? '' : undefined,
      style: { ...pane, background: layer } },
      (!streaming || !sidebar) && h('div', { style: toolbar },
        h('div', { role: 'group', 'aria-label': 'PlantUML', style: { display: 'flex', gap: 4, flexWrap: 'wrap' } },
          ['diagram', 'source', 'edit'].map(tab => toolbarButton(toolbarMode, t(tab), tab === 'source' ? 'code' : tab, {
            key: tab, ref: view === tab ? activeViewButton : undefined,
            ...(streaming && tab === 'edit' && { disabled: true, title: t('editAfterGeneration') }),
            'aria-pressed': view === tab, onClick: () => chooseView(tab),
          }, view === tab))),
        h('div', { style: { marginInlineStart: 'auto', display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'flex-start', gap: 6 } },
          h(CopyFeedbackButton, {
            mode: toolbarMode, label: t(toolbarMode === 'icons' ? 'copySource' : 'copyShort'), copiedLabel: t('copiedShort'), announcement: t('copied'),
            copied: copyFeedback.copied, disabled: streaming, onClick: () => { void copySource(); },
          }),
          h(ExportMenu, { t, current, exporting, toolbarMode, disabled: streaming, onExport: exportFile })),
        h('a', { ref: download, hidden: true })),
      feedback && h('div', { style: { padding: '4px 8px' } }, note(t(feedback.message), feedback.error)),
      !chatDiagram && errorPanel,
      backendPanel,
      serverPanel,
      view === 'source' && (isSidebar ? codeView()
        : h('div', { style: chatView, tabIndex: 0, role: 'region', 'aria-label': t('source') }, codeView())),
      view === 'diagram' && h('div', { ref: diagramContent,
        style: chatDiagram ? { ...chatView, display: 'flex', flexDirection: 'column' } : undefined },
        chatDiagram && errorPanel,
        (visible || preview || loadingPreview || failedPreview) && previewPanel(false),
        !preview && !loadingPreview && !failedPreview && codeView()),
      view === 'edit' && h('div', { style: { padding: 8, display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 8 } },
        h('div', { style: { ...pane, flex: '1 1 300px' } },
          h('div', { style: toolbar }, h('label', { htmlFor: editorId, style: { fontWeight: 600 } }, t('editor')),
            button(t('restoreOriginal'), { disabled: streaming || draft === null, onClick: () => changeDraft(code) })),
          h('textarea', { ref: editor, id: editorId, 'aria-describedby': `${editorId}-hint`, value: source, readOnly: streaming, spellCheck: false, wrap: 'off',
            onChange: event => changeDraft(event.target.value),
            style: { ...codeStyle, display: 'block', boxSizing: 'border-box', width: '100%', height: 'clamp(210px, 44vh, 430px)',
              resize: 'vertical', padding: 10, border: 0, color: 'inherit', background: layer },
          }), h('div', { id: `${editorId}-hint`, style: { ...quiet, padding: 8, borderTop: `1px solid ${subtle}` } },
            t(draftKey && canKeepDraft(code, source) ? 'sessionDraftHint' : 'draftHint'))),
        previewPanel(true)),
      fullscreen && preview && h(Fullscreen, {
        preview, toolbarMode, failed: Boolean(failure),
        status: streaming ? (staleWhileStreaming ? t('lastPreview') : null)
          : failure ? `${t(failure.message)} ${t('lastPreview')}` : !current ? t('updating') : null,
        close: () => setFullscreen(false),
      }));
  };
}
