import Schema from '@deepseek-ai/schemastery';
import path from 'node:path';
import {
  backendFor, DEFAULT_APPEARANCE, MAX_SOURCE, normalizeAppearance, RenderError, renderDiagram, SAMPLE, serverBase,
} from './renderer.js';

export const inject = ['connection', 'webServer'];

const DEFAULT_PROMPT = 'The dsh-plantuml plugin previews PlantUML code blocks in the current chat. '
  + 'When the user asks to show a PlantUML diagram in chat, put the diagram source directly in your reply in a Markdown code block labeled `plantuml`.';

export const Config = Schema.object({
  promptEnabled: Schema.boolean().default(true).volatile(),
  promptText: Schema.string().default('').volatile(),
  mode: Schema.union(['auto', 'jar', 'server']).default('auto').volatile(),
  jarPath: Schema.string().default('').volatile(),
  serverUrl: Schema.string().default('').volatile(),
  sidebarAutoServerUrl: Schema.string().default('').volatile(),
  toolbarMode: Schema.union(['icons', 'text']).default('icons').volatile(),
  appearance: Schema.object({
    theme: Schema.union(['default', 'light', 'dark']).default(DEFAULT_APPEARANCE.theme),
    drawing: Schema.union(['standard', 'handwritten']).default(DEFAULT_APPEARANCE.drawing),
    background: Schema.string().default(''),
    textColor: Schema.string().default(''),
    arrowColor: Schema.string().default(''),
    font: Schema.string().default(''),
    fontSize: Schema.string().default(''),
  }).default({}).volatile(),
});

const API = '/dsh-plantuml/api';
const MAX_BODY = MAX_SOURCE * 6 + 1024;
const HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

function send(res, status, data, contentType) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, {
    ...HEADERS,
    'content-type': contentType ?? 'application/json; charset=utf-8',
    // The client uses an image element. Constrain document rendering too.
    ...(contentType === 'image/svg+xml' && {
      'content-security-policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:",
    }),
  });
  res.end(contentType ? data : JSON.stringify(data));
}

async function readRequest(req) {
  const type = req.headers['content-type']?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') throw new RenderError('body_type', 415);
  if (Number(req.headers['content-length']) > MAX_BODY) {
    req.resume();
    throw new RenderError('source_limit', 413);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > MAX_BODY) {
      req.resume();
      throw new RenderError('source_limit', 413);
    }
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch { /* Respond with a bounded error below. */ }
  throw new RenderError('body_invalid', 400);
}

function savedFields(config) {
  return {
    mode: config.mode ?? 'auto', jarPath: config.jarPath ?? '', serverUrl: config.serverUrl ?? '',
    sidebarAutoServerUrl: config.sidebarAutoServerUrl ?? '',
    toolbarMode: config.toolbarMode ?? 'icons',
    appearance: { ...DEFAULT_APPEARANCE, ...config.appearance },
    promptEnabled: config.promptEnabled ?? true, promptText: config.promptText ?? '',
  };
}

function validatePrompt(draft) {
  const config = {};
  if (Object.hasOwn(draft, 'promptEnabled')) {
    if (typeof draft.promptEnabled !== 'boolean') throw new RenderError('bad_prompt');
    config.promptEnabled = draft.promptEnabled;
  }
  if (Object.hasOwn(draft, 'promptText')) {
    if (typeof draft.promptText !== 'string') throw new RenderError('bad_prompt');
    config.promptText = !draft.promptText.trim() || draft.promptText === DEFAULT_PROMPT ? '' : draft.promptText;
  }
  return config;
}

function validateToolbarMode(saved, draft) {
  const mode = Object.hasOwn(draft, 'toolbarMode') ? draft.toolbarMode : saved.toolbarMode;
  if (!['icons', 'text'].includes(mode)) throw new RenderError('bad_toolbar_mode');
  return mode;
}

function validateRenderDraft(draft) {
  if (!draft || !['auto', 'jar', 'server'].includes(draft.mode)) throw new RenderError('bad_config');
  const config = { mode: draft.mode, appearance: normalizeAppearance(draft.appearance) };
  if (draft.mode === 'jar') {
    const jarPath = typeof draft.jarPath === 'string' ? draft.jarPath.trim() : '';
    if (!path.isAbsolute(jarPath) || jarPath.length > 4096 || path.extname(jarPath).toLowerCase() !== '.jar' || jarPath.includes('\0')) {
      throw new RenderError('jar_path');
    }
    config.jarPath = jarPath;
  }
  if (draft.mode === 'server') {
    config.serverUrl = serverBase(draft.serverUrl).href;
    // Bind the saved permission to the validated URL displayed when the user enabled the setting.
    if (draft.sidebarAutoServerUrl === draft.serverUrl) config.sidebarAutoServerUrl = config.serverUrl;
  }
  return config;
}

function sameRenderSettings(a, b) {
  if (a.mode !== b.mode || a.jarPath !== b.jarPath || a.serverUrl !== b.serverUrl
    || a.sidebarAutoServerUrl !== (b.sidebarAutoServerUrl ?? '')) return false;
  return Object.keys(DEFAULT_APPEARANCE).every(key => a.appearance[key] === (b.appearance?.[key] ?? DEFAULT_APPEARANCE[key]));
}

function sameSettings(a, b) {
  return sameRenderSettings(a, b)
    && a.promptEnabled === (b.promptEnabled ?? true) && a.promptText === (b.promptText ?? '')
    && a.toolbarMode === (b.toolbarMode ?? a.toolbarMode);
}

function prepareSettingsEdit(saved, draft) {
  // Users can adjust the prompt and toolbar without a usable renderer.
  const render = sameRenderSettings(saved, draft ?? {}) ? null : validateRenderDraft(draft);
  const prompt = validatePrompt(draft);
  const toolbarMode = validateToolbarMode(saved, draft);
  return current => {
    const updated = { ...current, ...prompt, toolbarMode };
    if (render) {
      delete updated.jarPath;
      delete updated.serverUrl;
      delete updated.sidebarAutoServerUrl;
      Object.assign(updated, render);
    }
    return updated;
  };
}

async function status(config, writable, defaultPrompt) {
  const current = { config: savedFields(config), writable, defaultPrompt };
  try {
    const selected = await backendFor(config);
    return { ...current, executable: selected.executable };
  } catch (error) {
    return { ...current, problem: error instanceof RenderError ? error.code : 'render_failed' };
  }
}

export function apply(ctx, config) {
  const entry = ctx.fiber.entry;
  const editor = ctx.get('configEditor');
  const writable = Boolean(entry && editor);
  let defaultPrompt = null;
  // A Host without the prompt service can still render diagrams and save rendering settings.
  ctx.inject(['systemPrompt'], scope => {
    if (typeof scope.systemPrompt.section !== 'function') return;
    scope.systemPrompt.section({
      name: 'dsh-plantuml:chat-diagrams',
      order: 1000,
      interpolate: false,
      text: () => {
        if (!config.promptEnabled.get()) return '';
        const custom = config.promptText.get();
        return custom.trim() ? custom : DEFAULT_PROMPT;
      },
    });
    defaultPrompt = DEFAULT_PROMPT;
    return () => { defaultPrompt = null; };
  });
  const read = () => ({
    mode: config.mode.get(),
    jarPath: config.jarPath.get(),
    serverUrl: config.serverUrl.get(),
    sidebarAutoServerUrl: config.sidebarAutoServerUrl.get(),
    toolbarMode: config.toolbarMode.get(),
    appearance: config.appearance.get(),
    promptEnabled: config.promptEnabled.get(),
    promptText: config.promptText.get(),
  });
  ctx.effect(() => {
    const lifetime = new AbortController();
    let running = 0;
    let saving = false;
    const unregister = ctx.webServer.register({
      kind: 'exact', path: API, auth: 'required',
      async handler(req, res, peer) {
        if (!peer || peer.principal.kind !== 'owner'
          || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
          req.resume();
          return send(res, 403, { error: 'denied' });
        }
        const disconnect = new AbortController();
        const onClose = () => disconnect.abort();
        res.once('close', onClose);
        const signal = AbortSignal.any([disconnect.signal, lifetime.signal, peer.signal]);
        try {
          if (req.method === 'GET') return send(res, 200, await status(read(), writable, defaultPrompt));
          if (req.method !== 'POST') {
            res.setHeader('allow', 'GET, POST');
            return send(res, 405, { error: 'method' });
          }
          const body = await readRequest(req);
          if (body.action === 'save') {
            if (!writable) throw new RenderError('read_only', 403);
            const saved = savedFields(read());
            if (saving || !sameSettings(saved, body.previous ?? {})) throw new RenderError('conflict', 409);
            const edit = prepareSettingsEdit(saved, body.config);
            saving = true;
            try {
              await editor.edit(entry, current => {
                // The editor can reconcile a newer profile before it calls this function under its write lock.
                if (!sameSettings(savedFields(current), saved)) throw new RenderError('conflict', 409);
                return edit(current);
              });
            } catch (error) {
              if (error instanceof RenderError && error.code === 'conflict') throw error;
              throw new RenderError('save_failed', 409);
            } finally {
              saving = false;
            }
            return send(res, 200, await status(read(), writable, defaultPrompt));
          }
          const automaticSidebar = body.action === 'render-sidebar-auto';
          const sidebar = automaticSidebar || body.action === 'render-sidebar';
          const sample = body.action === 'test' || body.action === 'preview';
          if (!sidebar && !sample && body.action !== 'render') throw new RenderError('body_invalid', 400);
          const current = read();
          if (sidebar) {
            const usesServer = current.mode === 'server';
            const validRequest = usesServer
              ? Boolean(current.serverUrl) && body.serverUrl === current.serverUrl
              : body.serverUrl === undefined;
            const autoGranted = usesServer && current.sidebarAutoServerUrl === current.serverUrl;
            // Check the same settings snapshot that renderDiagram will use before sending source.
            if (!validRequest || (automaticSidebar && !autoGranted)) {
              throw new RenderError('sidebar_backend_changed', 409);
            }
          }
          if (sample && !sameRenderSettings(savedFields(current), body.previous ?? {})) {
            throw new RenderError('conflict', 409);
          }
          // A draft can change the sample's appearance; the renderer always uses the saved backend.
          if (body.action === 'preview') current.appearance = normalizeAppearance(body.appearance);
          if (running >= 3) throw new RenderError('busy', 429);
          running++;
          try {
            const image = await renderDiagram(current, sample ? SAMPLE : body.source, signal);
            return send(res, 200, image.bytes, image.type);
          } finally {
            running--;
          }
        } catch (error) {
          if (error instanceof RenderError) {
            return send(res, error.status, { error: error.code, diagnostic: error.diagnostic });
          }
          return send(res, 500, { error: 'render_failed' });
        } finally {
          res.off('close', onClose);
        }
      },
    });
    return () => {
      lifetime.abort();
      unregister();
    };
  }, 'dsh-plantuml: authenticated render and settings route');
}
