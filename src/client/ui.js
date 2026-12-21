import * as React from 'react';

const { createElement: h } = React;

const subtle = 'var(--dsw-alias-border-l1)';
const layer = 'var(--dsw-alias-bg-layer-1)';
const quiet = { fontSize: 13, color: 'var(--dsw-alias-label-secondary)', margin: 0 };
const buttonStyle = {
  padding: '4px 10px', border: `1px solid ${subtle}`, borderRadius: 6, color: 'inherit', font: 'inherit',
};
const fieldStyle = {
  padding: '6px 8px', maxWidth: '100%', border: `1px solid ${subtle}`, borderRadius: 6,
  background: layer, color: 'inherit', font: 'inherit',
};
function button(label, props = {}, selected = false) {
  return h('button', {
    type: 'button', ...props,
    style: {
      ...buttonStyle, cursor: props.disabled ? 'default' : 'pointer', opacity: props.disabled ? 0.55 : 1,
      background: selected ? 'var(--dsw-alias-bg-layer-2)' : layer,
      borderColor: selected ? 'var(--dsw-alias-border-selected)' : subtle,
      ...props.style,
    },
  }, label);
}
function useCopyFeedback() {
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef(null);
  React.useEffect(() => () => clearTimeout(timer.current), []);

  function reset() {
    clearTimeout(timer.current);
    timer.current = null;
    setCopied(false);
  }

  function announceCopied() {
    clearTimeout(timer.current);
    setCopied(true);
    timer.current = setTimeout(() => {
      timer.current = null;
      setCopied(false);
    }, 1200);
  }

  return { copied, reset, announceCopied };
}
function toolbarIcon(name) {
  const paths = {
    diagram: ['M1.5 2.5h13v11h-13z', 'M10.5 4.5a.7.7 0 1 0 0 .01', 'M3.5 11 6.7 7.7l2 2 2.2-2.4 2.1 3.7'],
    code: ['m6 5-3.5 3L6 11', 'm10 5 3.5 3-3.5 3', 'M9 3.5 7 12.5'],
    edit: ['m2.5 10.8-.5 2.2 2.2-.5 8.5-8.5L11 2.3z', 'm9.8 3.5 2.7 2.7'],
    copy: ['M5.5 5.5h8v9h-8z', 'M10.5 5.5v-3h-8v9h3'],
    export: ['M8 2.5v8', 'm4.8 7.5 3.2 3.2 3.2-3.2', 'M2 11.5v2h12v-2'],
    chevron: ['m5 6.5 3 3 3-3'],
    zoomOut: ['M3 8h10'],
    zoomIn: ['M3 8h10', 'M8 3v10'],
    fit: ['M1.5 2.5h13v11h-13z', 'M6 6h4v4H6z', 'm3.2 4.2 2.3 2.3', 'm12.8 4.2-2.3 2.3', 'm3.2 11.8 2.3-2.3', 'm12.8 11.8-2.3-2.3'],
    fullscreen: ['M5.5 1.5h-4v4', 'M10.5 1.5h4v4', 'M1.5 10.5v4h4', 'M14.5 10.5v4h-4'],
    fullscreenExit: ['M5.5 1.5v4h-4', 'M10.5 1.5v4h4', 'M1.5 10.5h4v4', 'M14.5 10.5h-4v4'],
  }[name] ?? [];
  return h('svg', {
    'aria-hidden': true, focusable: false, width: 16, height: 16, viewBox: '0 0 16 16',
    fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
  }, paths.map((d, index) => h('path', { key: index, d })));
}
const iconButtonStyle = {
  boxSizing: 'border-box', width: 34, minWidth: 34, height: 32, padding: 4,
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 34px',
};
function toolbarButton(mode, label, icon, props = {}, selected = false) {
  if (mode !== 'icons') return button(label, props, selected);
  return button(toolbarIcon(icon), {
    ...props,
    title: props.title ?? label,
    'aria-label': props['aria-label'] ?? label,
    style: { ...iconButtonStyle, ...props.style },
  }, selected);
}
function CopyFeedbackButton({ mode = 'text', label, copiedLabel, announcement, copied, onClick, disabled = false }) {
  const iconOnly = mode === 'icons';
  const buttonLabel = iconOnly
    ? (copied ? statusIcon('success') : toolbarIcon('copy'))
    : h('span', {
      style: { display: 'inline-grid', gridTemplateAreas: '"feedback"' },
    },
    h('span', { style: { gridArea: 'feedback', visibility: copied ? 'hidden' : 'visible' } }, label),
    h('span', {
      style: {
        gridArea: 'feedback', visibility: copied ? 'visible' : 'hidden',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
      },
    }, statusIcon('success'), copiedLabel));
  return h(React.Fragment, null,
    button(buttonLabel, {
      onClick,
      disabled,
      ...(iconOnly && { title: copied ? copiedLabel : label, 'aria-label': copied ? copiedLabel : label }),
      style: {
        ...(iconOnly && iconButtonStyle),
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap',
        background: copied ? 'rgba(52, 168, 112, 0.14)' : layer,
        borderColor: copied ? 'rgba(52, 168, 112, 0.55)' : subtle,
        color: copied ? 'var(--dsw-alias-state-success-primary, #2f9e68)' : 'inherit',
      },
    }),
    h('span', {
      role: 'status', 'aria-live': 'polite', 'aria-atomic': true,
      style: {
        position: 'absolute', width: 1, height: 1, padding: 0, margin: -1,
        overflow: 'hidden', clip: 'rect(0, 0, 0, 0)', whiteSpace: 'nowrap', border: 0,
      },
    }, copied ? announcement : ''));
}
function statusIcon(kind) {
  const path = kind === 'success'
    ? h('path', {
      d: 'M3.25 8.25 6.5 11.5 13 4.75', fill: 'none', stroke: 'currentColor', strokeWidth: 2,
      strokeLinecap: 'round', strokeLinejoin: 'round',
    })
    : h(React.Fragment, null,
      h('circle', { cx: 8, cy: 8, r: 6, fill: 'none', stroke: 'currentColor', strokeOpacity: 0.25, strokeWidth: 2 }),
      h('path', { d: 'M8 2a6 6 0 0 1 6 6', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' }));
  return h('svg', {
    'aria-hidden': true, focusable: false, width: 14, height: 14, viewBox: '0 0 16 16',
  }, path);
}
function note(text, error = false) {
  return h('p', {
    role: error ? 'alert' : 'status',
    style: error ? { ...quiet, color: 'var(--dsw-alias-state-error-primary)' } : quiet,
  }, text);
}

const toolbar = {
  display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, padding: '6px 8px',
  borderBottom: `1px solid ${subtle}`, fontSize: 13, background: 'var(--dsw-alias-bg-layer-2)',
};
const pane = { border: `1px solid ${subtle}`, borderRadius: 8, overflow: 'hidden', minWidth: 0 };
const codeStyle = { fontFamily: 'monospace', fontSize: '0.9em', lineHeight: 1.5, tabSize: 4 };

export { CopyFeedbackButton, React, button, codeStyle, fieldStyle, h, iconButtonStyle, layer, note, pane, quiet, statusIcon, subtle, toolbar, toolbarButton, toolbarIcon, useCopyFeedback };
