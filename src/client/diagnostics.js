import { copyText } from './clipboard.js';
import { React, CopyFeedbackButton, button, codeStyle, h, layer, note, quiet, subtle, useCopyFeedback } from './ui.js';

const actions = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 8px' };

export function selectSourceLine(editor, line) {
  // A textarea normalizes line endings to LF, so derive offsets from its DOM value.
  const lines = editor.value.split('\n');
  const text = lines[line - 1];
  if (text === undefined) return;
  let start = 0;
  for (let i = 0; i < line - 1; i++) start += lines[i].length + 1;
  editor.focus({ preventScroll: true });
  editor.setSelectionRange(start, start + text.length);
  const lineHeight = Number.parseFloat(getComputedStyle(editor).lineHeight);
  if (Number.isFinite(lineHeight)) editor.scrollTop = (line - 1) * lineHeight - editor.clientHeight / 3;
  editor.scrollLeft = 0;
  editor.scrollIntoView({ block: 'nearest' });
}

export function SyntaxDiagnostic({ t, diagnostic, source, onJump, onRetry }) {
  const [includeSource, setIncludeSource] = React.useState(false);
  const [feedback, setFeedback] = React.useState(null);
  const copyFeedback = useCopyFeedback();
  const disclosure = React.useRef(null);
  const { line, detail } = diagnostic ?? {};
  const location = line ? t('diagnosticLine', { line }) : t('diagnosticNoLine');
  const report = [`PlantUML [syntax]`, t('syntax'), location, detail].filter(Boolean).join('\n');

  async function copy() {
    copyFeedback.reset();
    setFeedback(null);
    try {
      const text = includeSource ? `${report}\n\n${t('editor')}\n${source}` : report;
      await copyText(text, disclosure.current);
      copyFeedback.announceCopied();
    } catch {
      setFeedback('diagnosticCopyFailed');
    }
  }

  return h('div', { style: { display: 'grid', gap: 6, padding: '10px 12px', minWidth: 0, fontSize: 13, lineHeight: 1.45 } },
    h('p', { role: 'alert', style: {
      display: 'flex', alignItems: 'center', gap: 6, margin: 0, fontSize: 14, fontWeight: 600,
      color: 'var(--dsw-alias-state-error-primary)',
    } }, h('svg', {
      width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
      'aria-hidden': true, focusable: false, style: { flexShrink: 0 },
    }, h('circle', { cx: 8, cy: 8, r: 6.5 }), h('path', { d: 'M8 4.5v4m0 2.25v.5', strokeLinecap: 'round' })), t('syntaxTitle')),
    (line || onRetry) && h('div', { style: actions },
      line ? button(t('goToLine', { line }), { onClick: () => onJump(line), style: { padding: '3px 8px' } }, true) : null,
      onRetry && button(t('retry'), { onClick: onRetry, style: { padding: '3px 8px' } })),
    h('details', { ref: disclosure, style: { minWidth: 0 } },
      h('summary', { style: { ...quiet, cursor: 'pointer', width: 'fit-content', maxWidth: '100%' } }, t('diagnosticDetails')),
      h('div', { style: { display: 'grid', gap: 6, minWidth: 0, paddingTop: 6 } },
        !line && h('p', { style: quiet }, location),
        detail && h('pre', { style: {
          ...quiet, ...codeStyle, fontSize: 12, padding: '6px 8px', border: `1px solid ${subtle}`, borderRadius: 6,
          background: `var(--dsw-alias-markdown-code-block, ${layer})`, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', minWidth: 0,
        } }, detail),
        line && !detail ? h('p', { style: quiet }, t('diagnosticNoDetail')) : null,
        h('div', { style: { ...actions, justifyContent: 'space-between' } },
          h('label', { style: { ...quiet, fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 } },
            h('input', { type: 'checkbox', checked: includeSource, onChange: event => setIncludeSource(event.target.checked) }),
            t('includeSource')),
          h(CopyFeedbackButton, {
            label: t('copyDiagnostic'), copiedLabel: t('diagnosticCopiedShort'), announcement: t('diagnosticCopied'),
            copied: copyFeedback.copied, onClick: () => { void copy(); },
          })),
        feedback && note(t(feedback), true))));
}
