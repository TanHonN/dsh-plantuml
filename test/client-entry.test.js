import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';

const FENCE = 'conversation.chat.markdown.fence';
const SETTINGS = 'plugins.bundle.config';
const DOCUMENT_ACTION = 'sidebar.right.tab.document.action';
const MARKDOWN_VIEWER = '@deepseek-ai/dsh-client-ui-sidebar-documentpreview/markdown';

const PACKAGE_NAME = '@tanhonn/dsh-plantuml';
const diagram = '@startuml\nAlice -> Bob: Hello\n@enduml';

async function loadClient(react = {}, browser = {}) {
  const client = new URL(import.meta.resolve(`${PACKAGE_NAME}/client`));
  const code = await readFile(client, 'utf8');
  let entry;
  runInNewContext(code, {
    AbortController: globalThis.AbortController,
    URL,
    setTimeout, clearTimeout,
    async fetch() { throw new Error('Network disabled in the Client test'); },
    window: { __ModuleLoader__: { load(value) { entry = value; } } },
    document: { baseURI: 'http://localhost/', createElement: () => ({}) },
    ...browser,
  }, { filename: client.pathname });
  assert.equal(entry.id, PACKAGE_NAME);
  const imports = [];
  const plugin = entry.factory(name => {
    imports.push(name);
    return name === 'react' ? react : {};
  });
  return { plugin, imports };
}

function applyClient(plugin) {
  const registrations = [];
  const locales = [];
  const releases = [];
  let injection;
  plugin.apply({
    effect(run) { releases.push(run()); },
    locale: {
      getSnapshot: () => 'en',
      bind: () => key => key,
      register(namespace, language, messages) {
        assert.equal(namespace, 'dsh-plantuml');
        assert.equal(typeof messages.bad_image, 'string');
        locales.push(language);
        return () => locales.splice(locales.indexOf(language), 1);
      },
    },
    slots: {
      inject(name, register) {
        injection = name;
        try { return register(); } finally { injection = undefined; }
      },
      register({ name, id, key }, component) {
        assert.equal(injection, name);
        const record = { name, id, key, component };
        registrations.push(record);
        return () => registrations.splice(registrations.indexOf(record), 1);
      },
    },
  });
  return { registrations, locales, releases };
}

function elements(tree) {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  return tree && typeof tree === 'object' ? [tree, ...elements(tree.children)] : [];
}

// This fixture runs only the selected registered component, not the browser or its child components.
function componentRenderer() {
  let frame;
  function effect(setup, dependencies) {
    const { hooks, effects } = frame;
    const index = frame.index++;
    const previous = hooks[index];
    if (previous && dependencies?.length === previous.dependencies?.length
      && dependencies?.every((value, i) => Object.is(value, previous.dependencies[i]))) return;
    effects.push(() => {
      previous?.cleanup?.();
      hooks[index] = { dependencies, cleanup: setup() };
    });
  }
  return {
    react: {
      createElement: (type, props, ...children) => ({ type, props, children }),
      useEffect: effect, useLayoutEffect: effect,
      useId: () => 'fixture',
      useRef: current => (frame.hooks[frame.index++] ??= { current }),
      useState(initial) {
        const scope = frame;
        const value = (scope.hooks[scope.index++] ??= { current: initial });
        return [value.current, update => {
          const next = typeof update === 'function' ? update(value.current) : update;
          if (!Object.is(next, value.current)) scope.dirty = true;
          value.current = next;
        }];
      },
      useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
    },
    mount(Component) {
      const scope = { hooks: [] };
      return {
        render(props) {
          let tree;
          do {
            Object.assign(scope, { index: 0, effects: [], dirty: false });
            frame = scope;
            tree = Component(props);
            frame = undefined;
            if (tree.props?.ref) tree.props.ref.current = { closest: () => null };
            for (const commit of scope.effects) commit();
          } while (scope.dirty);
          return tree;
        },
        unmount() { for (const hook of scope.hooks.splice(0)) hook.cleanup?.(); },
      };
    },
  };
}

test('the published Client registers conversation fences, the Markdown action, and settings in DSH', async () => {
  const { plugin, imports } = await loadClient();
  assert.deepEqual(imports.sort(), ['react', 'react-dom']);
  assert.deepEqual([...plugin.inject], ['slots', 'locale']);

  const { registrations, locales, releases } = applyClient(plugin);
  assert.deepEqual(locales, ['en', 'zh']);
  assert.deepEqual(registrations.map(({ name, id, key }) => [name, id, key]), [
    [FENCE, 'dsh-plantuml/fence', 'plantuml'],
    [FENCE, 'dsh-plantuml/fence', 'puml'],
    [DOCUMENT_ACTION, 'dsh-plantuml/sidebar', MARKDOWN_VIEWER],
    [SETTINGS, undefined, PACKAGE_NAME],
  ]);
  assert.equal(typeof registrations[0].component, 'function');
  assert.equal(registrations[0].component, registrations[1].component);
  for (const release of releases.reverse()) release();
  assert.deepEqual(registrations, []);
  assert.deepEqual(locales, []);
});

test('the published conversation fence renders a placeholder before effects run', async () => {
  const placeholders = [];
  // Execute the registered component's first render without mounting a browser or running React effects.
  const react = {
    createElement(type, props, ...children) {
      if (props?.placeholder) placeholders.push(props.placeholder);
      return { type, props, children };
    },
    useEffect() {},
    useLayoutEffect() {},
    useId: () => 'fixture',
    useRef: current => ({ current }),
    useState: initial => [initial, () => {}],
    useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
  };
  const { plugin } = await loadClient(react, { IntersectionObserver: class {} });
  const { registrations, releases } = applyClient(plugin);
  try {
    for (const key of ['plantuml', 'puml']) {
      const { component: Card } = registrations.find(record => record.name === FENCE && record.key === key);
      for (const [streaming, placeholder] of [[true, 'streaming'], [false, 'waitingPreview']]) {
        const card = Card({ code: diagram, streaming, sessionId: 'fixture' });
        assert.equal(card.type, 'section');
        assert.equal(card.props['aria-label'], 'PlantUML');
        assert.deepEqual(placeholders.splice(0), [placeholder], `${key}, streaming=${streaming}`);
        const edit = elements(card).find(node => node.type === 'button' && node.props['aria-label'] === 'edit');
        assert.ok(edit);
        assert.equal(Boolean(edit.props.disabled), streaming);
      }
    }
  } finally {
    for (const release of releases.reverse()) release();
  }
});

test('the conversation diagram and its scrollable native code stay in the same height budget', async () => {
  const { react, mount } = componentRenderer();
  const { plugin } = await loadClient(react, { IntersectionObserver: class { observe() {} disconnect() {} } });
  const { registrations, releases } = applyClient(plugin);
  const card = mount(registrations.find(record => record.name === FENCE).component);
  const source = `@startuml\n${`Alice -> Bob: ${'long line '.repeat(50)}\n`.repeat(150)}@enduml`;
  const nativeCode = react.createElement('pre', null, source);
  function select(tree, view) {
    elements(tree).find(node => node.type === 'button' && node.props['aria-label'] === view).props.onClick();
  }
  function diagramBody(tree) {
    return tree.children.find(node => elements(node).some(child => child.type?.name === 'DiagramViewport'));
  }
  const props = { code: source, children: nativeCode, streaming: true };
  try {
    const initial = card.render(props);
    const body = diagramBody(initial);
    assert.ok(body?.props.style.height);
    assert.ok(elements(body).some(node => node.props?.fillCard && node.props.placeholder === 'streaming'));
    select(initial, 'source');

    const finished = card.render({ ...props, streaming: false });
    const code = elements(finished).find(node => node.props?.role === 'region' && node.props['aria-label'] === 'source');
    assert.equal(code.props.style.height, body.props.style.height);
    assert.equal(code.props.style.maxWidth, body.props.style.maxWidth);
    assert.equal(code.props.style.overflow, 'auto');
    assert.equal(code.props.tabIndex, 0);
    assert.ok(elements(code).includes(nativeCode));

    select(finished, 'diagram');
    assert.equal(diagramBody(card.render({ ...props, streaming: false })).props.style.height, code.props.style.height);
  } finally {
    card.unmount();
    for (const release of releases.reverse()) release();
  }
});

test('syntax diagnostics live inside the preview, and a failing draft keeps the last diagram', async () => {
  const { react, mount } = componentRenderer();
  const timers = new Set();
  const copies = [];
  const detail = 'Syntax Error? (Assumed diagram type: class)';
  let succeeds = false;
  const { plugin } = await loadClient(react, {
    setTimeout: callback => { timers.add(callback); return callback; },
    clearTimeout: callback => timers.delete(callback),
    navigator: { clipboard: { async writeText(text) { copies.push(text); } } },
    Image: class { naturalWidth = 120; naturalHeight = 80; async decode() {} },
    async fetch(_url, { body }) {
      if (!body) return Response.json({ config: { toolbarMode: 'icons' } });
      return succeeds ? new Response('fixture image', { headers: { 'content-type': 'image/png' } })
        : Response.json({ error: 'syntax', diagnostic: { line: 58, detail } }, { status: 422 });
    },
  });
  const { registrations, releases } = applyClient(plugin);
  const card = mount(registrations.find(record => record.name === FENCE).component);
  let diagnostic;
  const props = { code: diagram, streaming: false };
  const previewOf = tree => elements(tree).find(node => node.type?.name === 'DiagramViewport').props;
  async function settleRequest() {
    for (const callback of [...timers]) { timers.delete(callback); callback(); }
    await setImmediate();
    return card.render(props);
  }
  try {
    card.render(props);
    const failed = await settleRequest();
    const preview = previewOf(failed);
    assert.equal(preview.embedded, true);
    assert.equal(preview.preview, null);
    assert.equal(preview.diagnostic.props.diagnostic.line, 58);
    assert.ok(!elements(failed).some(node => node.props?.role === 'alert'));

    const { type, props: diagnosticProps } = preview.diagnostic;
    diagnostic = mount(type);
    const fields = elements(diagnostic.render(diagnosticProps));
    assert.ok(fields.some(node => node.props?.role === 'alert' && node.children.includes('syntaxTitle')));
    const disclosure = fields.find(node => node.type === 'details');
    assert.equal(disclosure.props.open, undefined);
    assert.ok(elements(disclosure).some(node => node.type === 'pre' && node.children.includes(detail)));
    assert.ok(!elements(disclosure).some(node => node.children.includes('diagnosticLine')));
    const copy = nodes => nodes.find(node => node.props?.label === 'copyDiagnostic').props.onClick();
    copy(fields);
    await setImmediate();
    assert.ok(copies[0].includes(detail) && !copies[0].includes(diagram));
    fields.find(node => node.type === 'input').props.onChange({ target: { checked: true } });
    copy(elements(diagnostic.render(diagnosticProps)));
    await setImmediate();
    assert.ok(copies[1].endsWith(diagram));
    diagnostic.unmount();
    diagnostic = null;

    succeeds = true;
    diagnosticProps.onRetry({ currentTarget: { ownerDocument: {} } });
    card.render(props);
    const recovered = await settleRequest();
    const lastImage = previewOf(recovered).preview;
    assert.ok(lastImage?.url);
    assert.equal(previewOf(recovered).diagnostic, false);

    succeeds = false;
    elements(recovered).find(node => node.type === 'textarea').props.onChange({ target: { value: `${diagram}\nbad draft` } });
    card.render(props);
    const draftFailure = previewOf(await settleRequest());
    assert.ok(draftFailure.diagnostic);
    assert.equal(draftFailure.preview, lastImage);
  } finally {
    diagnostic?.unmount();
    card.unmount();
    for (const release of releases.reverse()) release();
  }
});

test('switching to Code does not restart a selected streaming preview or start one from Code alone', async () => {
  const { react, mount } = componentRenderer();
  const timers = new Set();
  const requests = [];
  const { plugin } = await loadClient(react, {
    setTimeout: callback => { timers.add(callback); return callback; },
    clearTimeout: callback => timers.delete(callback),
    async fetch(_url, { body, signal }) {
      if (!body) return Response.json({ config: { toolbarMode: 'icons' } });
      requests.push({ body: JSON.parse(body), signal });
      await new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    },
  });
  const { registrations, releases } = applyClient(plugin);
  const card = mount(registrations.find(record => record.name === FENCE).component);
  function flushTimers() {
    for (const run of [...timers]) { timers.delete(run); run(); }
  }
  function select(tree, name) {
    elements(tree).find(node => node.type === 'button' && node.props['aria-label'] === name).props.onClick();
  }
  try {
    select(card.render({ code: diagram.slice(0, -1), streaming: true }), 'source');
    const code = card.render({ code: `${diagram}\n`, streaming: true });
    flushTimers();
    assert.equal(requests.length, 0);

    select(code, 'diagram');
    const pending = card.render({ code: `${diagram}\n`, streaming: true });
    flushTimers();
    assert.equal(requests.length, 1);
    assert.deepEqual(requests[0].body, { action: 'render', source: diagram });

    select(pending, 'source');
    card.render({ code: `${diagram}\n`, streaming: true });
    const finished = card.render({ code: diagram, streaming: false });
    assert.equal(requests[0].signal.aborted, false);
    select(finished, 'diagram');
    card.render({ code: diagram, streaming: false });
    flushTimers();
    assert.equal(requests.length, 1);
  } finally {
    card.unmount();
    for (const release of releases.reverse()) release();
  }
  assert.ok(requests[0].signal.aborted);
});

test('closing settings drops the toolbar preview but keeps a saved choice', async () => {
  const { react, mount } = componentRenderer();
  let saved = 'icons';
  let writes = 0;
  const { plugin } = await loadClient(react, {
    IntersectionObserver: class { observe() {} disconnect() {} },
    async fetch(_url, { body }) {
      if (body) {
        const { action, config } = JSON.parse(body);
        assert.equal(action, 'save');
        saved = config.toolbarMode;
        writes++;
      }
      return Response.json({ config: { mode: 'auto', appearance: {}, toolbarMode: saved }, writable: true });
    },
  });
  const { registrations, releases } = applyClient(plugin);
  const card = mount(registrations.find(record => record.name === FENCE).component);
  const Settings = registrations.find(record => record.name === SETTINGS).component;
  let settings = mount(Settings);
  const toolbar = () => elements(card.render({ code: diagram, streaming: true }));
  const hasIcon = () => toolbar().some(node => node.type === 'button' && node.props['aria-label'] === 'diagram');
  async function openSettings() {
    settings.render();
    await setImmediate();
    return settings.render();
  }
  function chooseText(tree) {
    const { type: Row, props } = elements(tree).find(node => node.type?.name === 'ToolbarSettings');
    const section = mount(Row).render(props);
    const { control } = section.children[0].props;
    elements(control).find(node => node.type === 'button' && node.children[0] === 'text').props.onClick();
    return settings.render();
  }
  try {
    assert.equal(hasIcon(), true);
    chooseText(await openSettings());
    assert.equal(hasIcon(), false);
    settings.unmount();
    assert.equal(writes, 0);
    assert.equal(hasIcon(), true);

    settings = mount(Settings);
    const draft = chooseText(await openSettings());
    draft.props.onSubmit({ preventDefault() {} });
    await setImmediate();
    settings.render();
    settings.unmount();
    assert.equal(writes, 1);
    assert.equal(saved, 'text');
    assert.equal(hasIcon(), false);
  } finally {
    settings.unmount();
    card.unmount();
    for (const release of releases.reverse()) release();
  }
});
