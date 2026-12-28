import { request } from './api.js';
import { loadPreview } from './images.js';
import { React, button, fieldStyle, h, layer, note, quiet, statusIcon, subtle } from './ui.js';

const { useEffect, useId, useRef, useState } = React;

const defaultAppearance = {
  theme: 'default', drawing: 'standard', background: '', textColor: '', arrowColor: '', font: '', fontSize: '',
};

function SettingsRow({ label, control, controlId, description, descriptionId, labelId, heading = false, rightAlign = false }) {
  const labelProps = {
    ...(labelId && { id: labelId }),
    ...(controlId && { htmlFor: controlId }),
    style: heading ? { margin: 0, fontWeight: 600 } : { minWidth: 0, fontWeight: 500 },
  };
  return h('div', {
    style: {
      display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.8fr)',
      alignItems: 'center', gap: 16, minWidth: 0,
    },
  }, h('div', { style: { display: 'grid', gap: 4, minWidth: 0 } },
    h(heading ? 'h4' : controlId ? 'label' : 'div', labelProps, label),
    description && h('p', { ...(descriptionId && { id: descriptionId }), style: quiet }, description)),
  h('div', { style: { minWidth: 0, ...(rightAlign && { display: 'flex', justifyContent: 'flex-end' }) } }, control));
}

function effectivePromptText({ config, defaultPrompt }) {
  return config.promptText?.trim() ? config.promptText : (defaultPrompt ?? '');
}

function draftFromStatus(status) {
  return { ...status.config, toolbarMode: status.config.toolbarMode ?? 'icons', promptText: effectivePromptText(status) };
}

export function createSettings(useText, refresh, toolbarPreferences) {
  function StylePreview({ payload, pauseReason, reload }) {
    const t = useText();
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState(null);
    const current = result?.payload === payload && result?.attempt === attempt ? result : null;
    useEffect(() => {
      if (!payload) return;
      const controller = new AbortController();
      const timer = setTimeout(async () => {
        try {
          const { url } = await loadPreview(JSON.parse(payload), controller.signal, { dataUrl: true });
          if (!controller.signal.aborted) setResult({ payload, attempt, url });
        } catch (error) {
          if (!controller.signal.aborted) {
            setResult(previous => ({ payload, attempt, url: previous?.url, error: error.message }));
          }
        }
      }, 400);
      return () => {
        controller.abort();
        clearTimeout(timer);
      };
    }, [payload, attempt]);
    const error = current?.error;
    const url = payload ? result?.url : null;
    const hint = pauseReason ?? error ?? (current ? null : url ? 'updating' : 'rendering');
    return h('figure', { style: { margin: 0, minWidth: 0, display: 'grid', gap: 8, alignContent: 'start' } },
      h('figcaption', { style: { fontWeight: 600 } }, t('effectPreview')),
      h('div', {
        'aria-busy': Boolean(payload && !current),
        style: {
          minHeight: 150, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center', justifyContent: 'center',
          padding: 12, border: `1px solid ${subtle}`, borderRadius: 8, background: layer,
        },
      }, url && h('img', {
        src: url, alt: t('sampleAlt'), style: { display: 'block', minWidth: 0, maxWidth: '100%', height: 'auto' },
      }), hint && note(t(hint), Boolean(error)), error && url && note(t('lastPreview')),
      error && error !== 'bad_appearance' && button(t(error === 'conflict' ? 'reload' : 'retry'), {
        onClick: error === 'conflict' ? reload : () => setAttempt(value => value + 1),
      })));
  }

  function StyleSettings({ appearance, disabled, update, reset, canReset, payload, pauseReason, reload }) {
    const t = useText();
    const styleInputId = useId();
    const columns = { display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))' };
    const controlStyle = { ...fieldStyle, width: '100%', minWidth: 0, boxSizing: 'border-box' };
    const select = (field, options) => {
      const id = `${styleInputId}-${field}`;
      return h(SettingsRow, {
        key: field, label: t(field), controlId: id,
        control: h('select', { id, style: controlStyle, value: appearance[field], disabled,
          onChange: event => update(field, event.target.value),
        }, options.map(value => h('option', { key: value, value }, t(value)))),
      });
    };
    return h('section', { style: { display: 'grid', gap: 10, borderTop: `1px solid ${subtle}`, paddingTop: 12 } },
      h('div', { style: columns },
        h('div', { style: { display: 'grid', gap: 10, alignContent: 'start', minWidth: 0 } },
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' } },
            h('h4', { style: { margin: 0 } }, t('style')),
            button(t('restore'), { type: 'button', onClick: reset, disabled: disabled || !canReset })),
          select('theme', ['default', 'light', 'dark']),
          select('drawing', ['standard', 'handwritten']),
          h('details', null,
            h('summary', { style: { cursor: 'pointer' } }, t('custom')),
            h('div', { style: { display: 'grid', gap: 8, marginBlockStart: 8 } },
              ['background', 'textColor', 'arrowColor', 'font', 'fontSize'].map(field => {
                const id = `${styleInputId}-${field}`;
                const color = ['background', 'textColor', 'arrowColor'].includes(field);
                return h(SettingsRow, {
                  key: field, label: t(field), controlId: id,
                  control: h('input', {
                    id, type: 'text', value: appearance[field], disabled, style: controlStyle,
                    autoComplete: 'off', spellCheck: false,
                    maxLength: color ? 7 : field === 'fontSize' ? 2 : 48,
                    placeholder: color ? '#RRGGBB' : undefined,
                    inputMode: field === 'fontSize' ? 'numeric' : undefined,
                    onChange: event => update(field, event.target.value),
                  }),
                });
              }), h('p', { style: quiet }, t('styleHint'))))),
        h(StylePreview, { payload, pauseReason, reload })),
      note(t('styleScope')));
  }

  function ToolbarSettings({ mode, disabled, update }) {
    const t = useText();
    const labelId = useId();
    return h('section', { style: { display: 'grid', gap: 8, borderTop: `1px solid ${subtle}`, paddingTop: 12 } },
      h(SettingsRow, {
        heading: true, labelId, label: t('toolbar'), description: t('toolbarHint'),
        control: h('div', {
          role: 'group', 'aria-labelledby': labelId,
          style: { display: 'flex', justifyContent: 'flex-end', gap: 6, flexWrap: 'wrap' },
        }, ['icons', 'text'].map(value => button(t(value), {
          key: value, disabled, 'aria-pressed': mode === value, onClick: () => update('toolbarMode', value),
        }, mode === value))),
      }));
  }

  function PromptSettings({ available, enabled, text, disabled, inputId, update, canRestore, restorePrompt }) {
    const t = useText();
    const textId = `${inputId}-prompt`;
    const enabledId = `${inputId}-prompt-enabled`;
    const hintId = `${inputId}-prompt-hint`;
    const textHintId = `${inputId}-prompt-text-hint`;
    const headingId = `${inputId}-prompt-heading`;
    const enableControl = h('label', {
      htmlFor: enabledId,
      style: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, cursor: disabled ? 'default' : 'pointer' },
    }, t('promptEnabled'), h('input', {
      id: enabledId, type: 'checkbox', checked: enabled, disabled, 'aria-describedby': hintId,
      onChange: event => update('promptEnabled', event.target.checked),
    }));
    return h('section', { style: { display: 'grid', gap: 10, borderTop: `1px solid ${subtle}`, paddingTop: 12 } },
      h(SettingsRow, {
        heading: true, labelId: headingId, label: t('chatPrompt'),
        description: available ? t('promptHint') : undefined,
        descriptionId: available ? hintId : undefined,
        control: available ? enableControl : note(t('promptUnavailable')),
      }),
      available && h(React.Fragment, null,
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' } },
          h('label', { htmlFor: textId, style: { fontWeight: 500 } }, t('promptText')),
          button(t('restorePrompt'), {
            type: 'button', disabled: disabled || !enabled || !canRestore, onClick: restorePrompt,
          })),
        h('textarea', { id: textId, value: text, rows: 3, disabled: disabled || !enabled,
          style: { ...fieldStyle, width: '100%', boxSizing: 'border-box', resize: 'vertical' },
          'aria-describedby': textHintId,
          onChange: event => update('promptText', event.target.value),
        }),
        h('p', { id: textHintId, style: quiet }, t('promptTextHint'))));
  }

  function Settings() {
    const t = useText();
    const inputId = useId();
    const [status, setStatus] = useState(null);
    const [draft, setDraft] = useState(null);
    const [operation, setOperation] = useState('loading');
    const [message, setMessage] = useState(null);
    const [loadCount, setLoadCount] = useState(0);
    const pending = useRef(null);
    const toolbarOwner = useRef(null);
    const toolbarDirty = Boolean(draft && draft.toolbarMode !== (status?.config.toolbarMode ?? 'icons'));
    const toolbarPreview = toolbarDirty ? draft.toolbarMode : null;
    useEffect(() => {
      if (toolbarPreview !== null) return toolbarPreferences.preview(toolbarOwner, toolbarPreview);
    }, [toolbarOwner, toolbarPreview]);
    function applyStatus(next) {
      setStatus(next);
      setDraft(draftFromStatus(next));
      toolbarPreferences.setSaved(next.config.toolbarMode ?? 'icons');
    }
    useEffect(() => {
      const controller = new AbortController();
      void request(null, controller.signal).then(next => {
        if (!controller.signal.aborted) applyStatus(next);
      }, error => {
        if (!controller.signal.aborted) setMessage({ text: error.message, error: true });
      }).finally(() => {
        if (!controller.signal.aborted) setOperation(null);
      });
      return () => { controller.abort(); pending.current?.abort(); };
    }, [loadCount]);
    const reload = () => {
      setOperation('loading');
      setMessage(null);
      setLoadCount(count => count + 1);
    };
    const busy = operation !== null;
    if (!status || !draft) return h('section', null, h('h3', null, t('title')),
      message ? h(React.Fragment, null, note(t(message.text), true), button(t('retry'), { onClick: reload })) : note(t('loading')));

    const activeField = draft.mode === 'jar' ? 'jarPath' : draft.mode === 'server' ? 'serverUrl' : null;
    const backendDirty = status.config.mode !== draft.mode
      || Boolean(activeField && status.config[activeField] !== draft[activeField]);
    const appearance = draft.appearance;
    const styleDirty = Object.keys(defaultAppearance).some(field => appearance[field] !== status.config.appearance[field]);
    const canReset = Object.keys(defaultAppearance).some(field => appearance[field] !== defaultAppearance[field]);
    const sidebarAutoRender = draft.mode === 'server' && Boolean(draft.serverUrl?.trim())
      && draft.sidebarAutoServerUrl === draft.serverUrl;
    const consentDirty = (draft.sidebarAutoServerUrl ?? '') !== (status.config.sidebarAutoServerUrl ?? '');
    const renderDirty = backendDirty || styleDirty || consentDirty;
    const promptAvailable = typeof status.defaultPrompt === 'string';
    const { promptEnabled, promptText, ...renderDraft } = draft;
    // The textarea shows the effective default; only persist fields the user edits.
    const promptChanges = {};
    if (promptAvailable && promptEnabled !== status.config.promptEnabled) promptChanges.promptEnabled = promptEnabled;
    if (promptAvailable && promptText !== effectivePromptText(status)) promptChanges.promptText = promptText;
    const dirty = renderDirty || toolbarDirty || Object.keys(promptChanges).length > 0;
    const pauseReason = operation === 'save' && renderDirty ? 'previewSaving'
      : operation === 'loading' ? 'loading' : backendDirty ? 'previewPaused' : null;
    const previousRender = {
      mode: status.config.mode, jarPath: status.config.jarPath, serverUrl: status.config.serverUrl,
      sidebarAutoServerUrl: status.config.sidebarAutoServerUrl, appearance: status.config.appearance,
    };
    const payload = pauseReason ? null : JSON.stringify({ action: 'preview', previous: previousRender, appearance });
    async function save() {
      if (pending.current) return;
      const controller = new AbortController();
      pending.current = controller;
      setMessage(null);
      setOperation('save');
      try {
        const config = { ...(renderDirty ? renderDraft : previousRender), ...promptChanges, toolbarMode: draft.toolbarMode };
        const next = await request({ action: 'save', config, previous: status.config }, controller.signal);
        if (controller.signal.aborted) return;
        applyStatus(next);
        if (renderDirty) refresh();
        setMessage({ text: 'saved' });
      } catch (error) {
        if (!controller.signal.aborted) setMessage({ text: error.message, error: true });
      } finally {
        pending.current = null;
        if (!controller.signal.aborted) setOperation(null);
      }
    }
    function update(field, value) {
      setDraft(previous => ({
        ...previous, [field]: value,
        ...(field === 'serverUrl' && value !== previous.serverUrl && { sidebarAutoServerUrl: '' }),
      }));
      setMessage(null);
    }
    function updateStyle(field, value) {
      setDraft(previous => ({ ...previous, appearance: { ...previous.appearance, [field]: value } }));
      setMessage(null);
    }
    function resetStyle() {
      setDraft(previous => ({ ...previous, appearance: defaultAppearance }));
      setMessage(null);
    }
    function discard() {
      setDraft(draftFromStatus(status));
      setMessage(null);
    }
    const disabled = busy || !status.writable;
    const controlStyle = { ...fieldStyle, width: '100%', minWidth: 0, boxSizing: 'border-box' };
    const rightControlStyle = { ...controlStyle, maxWidth: 320 };
    const modeId = `${inputId}-mode`;
    const activeFieldId = `${inputId}-value`;
    const saveState = operation === 'save' ? 'saving' : message?.text === 'saved' ? 'saved' : null;
    const savingLabel = saveState === 'saving' ? t('savingButton') : t('savedButton');
    const saveButtonLabel = h('span', {
      style: { display: 'inline-grid', gridTemplateAreas: '"save-state"' },
    },
    h('span', {
      style: { gridArea: 'save-state', visibility: saveState ? 'hidden' : 'visible', whiteSpace: 'nowrap' },
    }, t('save')),
    h('span', {
      style: {
        gridArea: 'save-state', visibility: saveState ? 'visible' : 'hidden',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, whiteSpace: 'nowrap',
      },
    }, statusIcon(saveState === 'saved' ? 'success' : 'loading'),
    h('span', { 'aria-live': 'polite', 'aria-atomic': true }, savingLabel)));
    const saveButtonStyle = {
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap',
      ...(saveState ? { opacity: 0.85, cursor: 'default' } : {}),
      ...(saveState === 'saved' ? {
        background: 'rgba(52, 168, 112, 0.14)',
        borderColor: 'rgba(52, 168, 112, 0.55)',
        color: 'var(--dsw-alias-state-success-primary, #2f9e68)',
      } : {}),
    };
    return h('form', {
      onSubmit: event => { event.preventDefault(); if (!disabled && dirty) void save(); },
      style: { display: 'grid', gap: 12, maxWidth: 960 },
    }, h('h3', { style: { margin: 0 } }, t('title')),
    h(SettingsRow, {
      label: t('mode'), controlId: modeId, description: t('modeHint'), rightAlign: true,
      control: h('select', { id: modeId, style: rightControlStyle, value: draft.mode, disabled,
        onChange: event => update('mode', event.target.value),
      }, ['auto', 'jar', 'server'].map(mode => h('option', { key: mode, value: mode }, t(mode)))),
    }),
    activeField && h(SettingsRow, {
      label: t(activeField), controlId: activeFieldId, rightAlign: true,
      control: h('input', { id: activeFieldId, type: 'text', style: rightControlStyle, disabled,
        value: draft[activeField], spellCheck: false, autoComplete: 'off',
        placeholder: draft.mode === 'server' ? 'http://localhost:8080/plantuml' : undefined,
        onChange: event => update(activeField, event.target.value),
      }),
    }),
    note(t('host')),
    draft.mode === 'server' && h(React.Fragment, null,
      note(t('privacy')),
      h('div', { style: { display: 'grid', gap: 4 } },
        h('label', { style: { display: 'flex', alignItems: 'flex-start', gap: 6 } },
          h('input', { type: 'checkbox', checked: sidebarAutoRender, disabled: disabled || !draft.serverUrl?.trim(),
            'aria-describedby': `${inputId}-sidebar-auto-hint`,
            onChange: event => update('sidebarAutoServerUrl', event.target.checked ? draft.serverUrl : ''),
          }), t('sidebarAutoSend')),
        h('div', { id: `${inputId}-sidebar-auto-hint` }, note(t('sidebarAutoSendHint'))))),
    !backendDirty && status.executable && note(t('command', { path: status.executable })),
    !status.writable && note(t('read_only')),
    h(StyleSettings, { appearance, disabled, update: updateStyle, reset: resetStyle, canReset, payload, pauseReason, reload }),
    h(ToolbarSettings, { mode: draft.toolbarMode, disabled, update }),
    h(PromptSettings, {
      available: promptAvailable, enabled: draft.promptEnabled, text: draft.promptText, disabled, inputId, update,
      canRestore: draft.promptText !== status.defaultPrompt,
      restorePrompt: () => update('promptText', status.defaultPrompt),
    }),
    h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8 } },
      button(saveButtonLabel, {
        type: 'submit', disabled: disabled || !dirty,
        'aria-busy': saveState === 'saving',
        'aria-label': saveState ? t(saveState === 'saved' ? 'saved' : 'saving') : undefined,
        style: saveButtonStyle,
      }),
      button(t('cancel'), { disabled: disabled || !dirty, onClick: discard }),
      message?.text === 'conflict' && button(t('reload'), { onClick: reload, disabled: busy })),
    message && message.text !== 'saved' && note(t(message.text), message.error));
  }

  return Settings;
}
