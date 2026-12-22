import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const FENCE = 'conversation.chat.markdown.fence';
const SETTINGS = 'plugins.bundle.config';
const DOCUMENT_ACTION = 'sidebar.right.tab.document.action';
const MARKDOWN_VIEWER = '@deepseek-ai/dsh-client-ui-sidebar-documentpreview/markdown';

const PACKAGE_NAME = '@tanhonn/dsh-plantuml';

async function loadClient(react = {}, browser = {}) {
  const client = new URL(import.meta.resolve(`${PACKAGE_NAME}/client`));
  const code = await readFile(client, 'utf8');
  let entry;
  runInNewContext(code, {
    AbortController: globalThis.AbortController,
    URL,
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
    createElement(type, props) {
      if (props?.placeholder) placeholders.push(props.placeholder);
      return { type, props };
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
    const code = '@startuml\nAlice -> Bob: Hello\n@enduml';
    for (const key of ['plantuml', 'puml']) {
      const { component: Card } = registrations.find(record => record.name === FENCE && record.key === key);
      for (const [streaming, placeholder] of [[true, 'streaming'], [false, 'waitingPreview']]) {
        const card = Card({ code, streaming, sessionId: 'fixture' });
        assert.equal(card.type, 'section');
        assert.equal(card.props['aria-label'], 'PlantUML');
        assert.deepEqual(placeholders.splice(0), [placeholder], `${key}, streaming=${streaming}`);
      }
    }
  } finally {
    for (const release of releases.reverse()) release();
  }
});
