import { name as packageName } from '../../package.json';
import { request } from './api.js';
import { createFence } from './card.js';
import { createDraftStore, FENCE } from './drafts.js';
import { en, zh } from './messages.js';
import { createPreviewQueue } from './preview-queue.js';
import { createSettings } from './settings.js';
import { createMarkdownAction, DOCUMENT_ACTION, MARKDOWN_VIEWER } from './sidebar.js';
import { React } from './ui.js';
import { createViewport } from './viewport.js';

const { useSyncExternalStore } = React;

const NS = 'dsh-plantuml';
const SETTINGS = 'plugins.bundle.config';
// The Host runs up to three renders. Reserve a slot for the settings sample.
const previewQueue = createPreviewQueue(2);

function createToolbarPreferences() {
  let saved = 'icons';
  let mode = saved;
  let revision = 0;
  const listeners = new Set();
  const previews = new Map();
  function publish() {
    let next = saved;
    for (const preview of previews.values()) next = preview;
    if (mode === next) return;
    mode = next;
    for (const listener of listeners) listener();
  }
  function setSaved(next) {
    if (next !== 'icons' && next !== 'text') return;
    revision++;
    saved = next;
    publish();
  }
  return {
    snapshot: () => mode,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setSaved,
    preview(owner, next) {
      previews.set(owner, next);
      publish();
      return () => {
        previews.delete(owner);
        publish();
      };
    },
    async load(signal) {
      const startedAt = revision;
      try {
        const status = await request(null, signal);
        if (!signal.aborted && revision === startedAt) setSaved(status?.config?.toolbarMode ?? 'icons');
      } catch { /* The icon default remains usable when settings are unavailable. */ }
    },
  };
}

export const inject = ['slots', 'locale'];

export function apply(ctx) {
  const listeners = new Set();
  let value = 0;
  const revision = {
    snapshot: () => value,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  function refresh() {
    value++;
    for (const listener of listeners) listener();
  }
  const subscribeLocale = listener => ctx.locale.subscribe(listener);
  const localeSnapshot = () => ctx.locale.getSnapshot();
  const toolbarPreferences = createToolbarPreferences();
  ctx.effect(() => {
    const controller = new AbortController();
    void toolbarPreferences.load(controller.signal);
    return () => controller.abort();
  });
  function useText() {
    useSyncExternalStore(subscribeLocale, localeSnapshot);
    return ctx.locale.bind(NS);
  }

  const viewport = createViewport(useText);
  const Fence = createFence({ ...viewport, useText, revision, toolbarPreferences, drafts: createDraftStore(), previewQueue });
  const Settings = createSettings(useText, refresh, toolbarPreferences);
  ctx.effect(() => ctx.locale.register(NS, 'en', en));
  ctx.effect(() => ctx.locale.register(NS, 'zh', zh));
  for (const key of ['plantuml', 'puml']) {
    ctx.effect(() => ctx.slots.inject(FENCE, () => ctx.slots.register({ name: FENCE, id: `${NS}/fence`, key }, Fence)));
  }
  ctx.effect(() => ctx.slots.inject(DOCUMENT_ACTION, () => ctx.slots.register({
    name: DOCUMENT_ACTION, id: `${NS}/sidebar`, key: MARKDOWN_VIEWER,
  }, createMarkdownAction(Fence, revision))));
  ctx.effect(() => ctx.slots.inject(SETTINGS, () => ctx.slots.register({ name: SETTINGS, key: packageName }, Settings)));
}
