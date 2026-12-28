import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { apply, Config } from '@tanhonn/dsh-plantuml';
import { DEFAULT_APPEARANCE, encodeSource, SAMPLE } from '../src/host/renderer.js';

const defaultPrompt = 'The dsh-plantuml plugin previews PlantUML code blocks in the current chat. '
  + 'When the user asks to show a PlantUML diagram in chat, put the diagram source directly in your reply in a Markdown code block labeled `plantuml`.';

await test('the Host settings route rejects cross-site and unauthenticated requests, saves, and detects stale settings', { timeout: 5000 }, async () => {
  let route;
  let dispose;
  let section;
  let settings = {};
  let beforeEdit;
  const config = Config(settings);
  const entry = {};
  const editor = {
    async edit(target, change) {
      assert.equal(target, entry);
      beforeEdit?.();
      settings = change(settings);
      Object.assign(config, Config(settings));
    },
  };
  const peer = { principal: { kind: 'owner' }, signal: new AbortController().signal };
  apply({
    fiber: { entry },
    get(key) { return key === 'configEditor' ? editor : undefined; },
    webServer: { register: registered => { route = registered; return () => { route = null; }; } },
    effect(callback) { dispose = callback(); },
    inject(services, callback) {
      assert.deepEqual(services, ['systemPrompt']);
      callback({ systemPrompt: { section: registration => { section = registration; } }, on() {} });
    },
  }, config);
  assert.equal(section.text(), defaultPrompt);
  assert.equal(section.interpolate, false);
  const defaultPromptSettings = { promptEnabled: true, promptText: '' };
  assert.equal(route.path, '/dsh-plantuml/api');
  assert.equal(route.kind, 'exact');
  assert.equal(route.auth, 'required');

  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1"/></svg>';
  const renderedSources = [];
  const brokenSource = 'Alice -> Bob: Hello\ninvalid statement';
  const brokenEncoded = encodeSource(`@startuml\nskinparam BackgroundColor #203040\n${brokenSource}\n@enduml`);
  const server = createServer((req, res) => {
    if (req.url === route.path) {
      if (route.auth === 'required' && req.headers.authorization !== 'test-owner') {
        return res.writeHead(401).end('unauthorized');
      }
      return route.handler(req, res, peer);
    }
    if (req.url === `/plantuml/svg/${brokenEncoded}`) {
      return res.writeHead(400, {
        'x-plantuml-diagram-error': 'Syntax Error? (Assumed diagram type: sequence)',
        'x-plantuml-diagram-error-line': '3',
      }).end();
    }
    if (req.url.startsWith('/plantuml/svg/')) {
      renderedSources.push(req.url.slice('/plantuml/svg/'.length));
      return res.writeHead(200, { 'content-type': 'image/svg+xml' }).end(svg);
    }
    return res.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const url = `http://127.0.0.1:${server.address().port}${route.path}`;
    const authorized = { authorization: 'test-owner' };
    const post = (payload, extraHeaders = {}) => fetch(url, {
      method: 'POST', headers: { ...authorized, 'content-type': 'application/json', ...extraHeaders },
      body: JSON.stringify(payload),
    });
    const unauthenticated = await fetch(url);
    assert.equal(unauthenticated.status, 401);
    assert.equal(await unauthenticated.text(), 'unauthorized');

    const initial = await (await fetch(url, { headers: authorized })).json();
    assert.equal(initial.writable, true);
    assert.equal(initial.defaultPrompt, defaultPrompt);
    assert.deepEqual(initial.config, {
      mode: 'auto', jarPath: '', serverUrl: '', sidebarAutoServerUrl: '', toolbarMode: 'icons', appearance: DEFAULT_APPEARANCE,
      ...defaultPromptSettings,
    });
    const serverUrl = new URL('/plantuml/', url).href;
    const draft = { action: 'save', config: { mode: 'server', serverUrl }, previous: initial.config };
    const crossSite = await post(draft, { 'sec-fetch-site': 'cross-site' });
    assert.equal(crossSite.status, 403);
    assert.deepEqual(settings, {});
    const saved = await post(draft, { 'sec-fetch-site': 'same-origin' });
    assert.equal(saved.status, 200);
    assert.equal(Object.hasOwn(settings, 'promptEnabled'), false);
    assert.equal(Object.hasOwn(settings, 'promptText'), false);
    const next = await saved.json();
    assert.deepEqual(next.config, {
      mode: 'server', jarPath: '', serverUrl, sidebarAutoServerUrl: '', toolbarMode: 'icons', appearance: DEFAULT_APPEARANCE,
      ...defaultPromptSettings,
    });
    const image = await post({ action: 'test', previous: next.config });
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/svg+xml');
    assert.match(image.headers.get('content-security-policy'), /^sandbox;/);
    assert.equal(await image.text(), svg);

    const background = '#203040';
    const preview = { action: 'preview', previous: next.config, appearance: { background } };
    const styled = await post({ ...preview, config: { mode: 'server', serverUrl: `${serverUrl}wrong/` }, source: 'Ignored' });
    assert.equal(styled.status, 200);
    assert.equal(await styled.text(), svg);
    assert.deepEqual((await (await fetch(url, { headers: authorized })).json()).config, next.config);
    const unchanged = await post({ action: 'render', source: SAMPLE });
    assert.equal(unchanged.status, 200);
    assert.equal(await unchanged.text(), svg);
    const malformed = await post({ ...preview, appearance: { background: '#203040\n!theme cyborg' } });
    assert.equal(malformed.status, 422);
    assert.deepEqual(await malformed.json(), { error: 'bad_appearance' });
    const styledSave = await post({ action: 'save', previous: next.config, config: { ...next.config, appearance: { background } } });
    assert.equal(styledSave.status, 200);
    const styledConfig = (await styledSave.json()).config;
    assert.deepEqual(styledConfig.appearance, { ...DEFAULT_APPEARANCE, background });
    const changed = await post({ action: 'render', source: SAMPLE });
    assert.equal(changed.status, 200);
    assert.equal(await changed.text(), svg);
    const staleAppearance = await post(preview);
    assert.equal(staleAppearance.status, 409);
    assert.deepEqual(await staleAppearance.json(), { error: 'conflict' });
    const plain = encodeSource(SAMPLE);
    const themed = encodeSource(SAMPLE.replace('@startuml\n', `@startuml\nskinparam BackgroundColor ${background}\n`));
    assert.deepEqual(renderedSources, [plain, themed, plain, themed]);

    const stale = await post(draft);
    assert.equal(stale.status, 409);
    assert.deepEqual(await stale.json(), { error: 'conflict' });
    const staleTest = await post({ action: 'test', previous: initial.config });
    assert.equal(staleTest.status, 409);
    assert.deepEqual(await staleTest.json(), { error: 'conflict' });
    const invalid = await post({ action: 'save', previous: styledConfig, config: { mode: 'jar', jarPath: 'relative.jar' } });
    assert.equal(invalid.status, 422);
    assert.deepEqual(await invalid.json(), { error: 'jar_path' });

    const empty = await post({ action: 'render', source: '' });
    assert.equal(empty.status, 422);
    assert.deepEqual(await empty.json(), { error: 'empty_source' });
    const broken = await post({ action: 'render', source: brokenSource });
    assert.equal(broken.status, 422);
    assert.deepEqual(await broken.json(), {
      error: 'syntax', diagnostic: { line: 2, detail: 'Syntax Error? (Assumed diagram type: sequence)' },
    });
    const sidebar = { action: 'render-sidebar', source: SAMPLE };
    for (const attempt of [sidebar, { ...sidebar, serverUrl: true }, { ...sidebar, serverUrl: `${serverUrl}old/` }]) {
      const refused = await post(attempt);
      assert.equal(refused.status, 409);
      assert.deepEqual(await refused.json(), { error: 'sidebar_backend_changed' });
    }
    assert.deepEqual(renderedSources, [plain, themed, plain, themed]);
    const approved = await post({ ...sidebar, serverUrl });
    assert.equal(approved.status, 200);
    assert.equal(await approved.text(), svg);
    assert.deepEqual(renderedSources, [plain, themed, plain, themed, themed]);

    const automatic = { ...sidebar, action: 'render-sidebar-auto', serverUrl };
    async function expectNoAutomaticSend(payload) {
      const before = renderedSources.length;
      const rejected = await post(payload);
      assert.equal(rejected.status, 409);
      assert.deepEqual(await rejected.json(), { error: 'sidebar_backend_changed' });
      assert.equal(renderedSources.length, before);
    }
    await expectNoAutomaticSend(automatic);

    const enabledResponse = await post({
      action: 'save', previous: styledConfig, config: { ...styledConfig, sidebarAutoServerUrl: serverUrl },
    });
    assert.equal(enabledResponse.status, 200);
    const enabled = (await enabledResponse.json()).config;
    assert.deepEqual(enabled, { ...styledConfig, sidebarAutoServerUrl: serverUrl });
    assert.equal(settings.sidebarAutoServerUrl, serverUrl);
    const autoImage = await post(automatic);
    assert.equal(autoImage.status, 200);
    assert.equal(await autoImage.text(), svg);
    assert.deepEqual(renderedSources, [plain, themed, plain, themed, themed, themed]);
    await expectNoAutomaticSend({ ...automatic, serverUrl: `${serverUrl}wrong/` });

    const staleConsent = await post({ action: 'save', previous: styledConfig, config: styledConfig });
    assert.equal(staleConsent.status, 409);
    const disabledResponse = await post({ action: 'save', previous: enabled, config: styledConfig });
    assert.equal(disabledResponse.status, 200);
    assert.deepEqual((await disabledResponse.json()).config, styledConfig);
    await expectNoAutomaticSend(automatic);

    const promptText = 'Always use the `plantuml` label for diagrams in chat.';
    const promptOnly = await post({ action: 'save', previous: styledConfig, config: { ...styledConfig, promptText } });
    assert.equal(promptOnly.status, 200);
    const withPrompt = (await promptOnly.json()).config;
    assert.deepEqual(withPrompt, { ...styledConfig, promptText });
    assert.equal(section.text(), promptText);
    const sampleAfterPromptChange = await post({ action: 'preview', previous: styledConfig, appearance: styledConfig.appearance });
    assert.equal(sampleAfterPromptChange.status, 200);
    assert.equal(await sampleAfterPromptChange.text(), svg);

    const renderOnly = { ...enabled };
    delete renderOnly.promptText;
    delete renderOnly.promptEnabled;
    const reenabled = await post({ action: 'save', previous: withPrompt, config: renderOnly });
    assert.equal(reenabled.status, 200);
    const reenabledConfig = (await reenabled.json()).config;
    assert.deepEqual(reenabledConfig, { ...enabled, promptText });
    const replacementUrl = new URL('replacement/', serverUrl).href;
    const replaced = await post({ action: 'save', previous: reenabledConfig, config: { ...enabled, serverUrl: replacementUrl } });
    assert.equal(replaced.status, 200);
    const replacementConfig = (await replaced.json()).config;
    assert.equal(replacementConfig.sidebarAutoServerUrl, '');
    assert.equal(replacementConfig.serverUrl, replacementUrl);
    await expectNoAutomaticSend(automatic);
    await expectNoAutomaticSend({ ...automatic, serverUrl: replacementUrl });

    const reset = await post({ action: 'save', previous: replacementConfig, config: { mode: 'auto' } });
    assert.equal(reset.status, 200);
    assert.deepEqual(await reset.json(), initial);
    const staleApproval = await post({ ...sidebar, serverUrl });
    assert.equal(staleApproval.status, 409);
    assert.deepEqual(await staleApproval.json(), { error: 'sidebar_backend_changed' });

    const custom = '  自定义提示词 {literal}\nUse a `plantuml` block.  ';
    const customSave = await post({ action: 'save', previous: initial.config, config: { ...initial.config, promptText: custom } });
    assert.equal(customSave.status, 200);
    const customConfig = (await customSave.json()).config;
    assert.equal(customConfig.promptText, custom);
    assert.equal(section.text(), custom);
    const stalePrompt = await post({ action: 'save', previous: initial.config, config: initial.config });
    assert.equal(stalePrompt.status, 409);
    const invalidPrompt = await post({ action: 'save', previous: customConfig, config: { ...customConfig, promptEnabled: 'false' } });
    assert.equal(invalidPrompt.status, 422);
    assert.deepEqual(await invalidPrompt.json(), { error: 'bad_prompt' });
    assert.equal(section.text(), custom);

    const turnOff = await post({ action: 'save', previous: customConfig, config: { mode: 'auto', promptEnabled: false } });
    assert.equal(turnOff.status, 200);
    const disabledConfig = (await turnOff.json()).config;
    assert.deepEqual(disabledConfig, { ...customConfig, promptEnabled: false });
    assert.equal(section.text(), '');
    const turnOn = await post({ action: 'save', previous: disabledConfig, config: { ...disabledConfig, promptEnabled: true } });
    assert.equal(turnOn.status, 200);
    assert.deepEqual((await turnOn.json()).config, customConfig);
    assert.equal(section.text(), custom);

    const restore = await post({ action: 'save', previous: customConfig, config: { ...customConfig, promptText: '  \n ' } });
    assert.equal(restore.status, 200);
    assert.deepEqual(await restore.json(), initial);
    assert.equal(section.text(), defaultPrompt);

    settings = { mode: 'server' };
    Object.assign(config, Config(settings));
    const misconfigured = await (await fetch(url, { headers: authorized })).json();
    assert.equal(misconfigured.problem, 'server_url');
    const disabledWithBrokenRenderer = await post({
      action: 'save', previous: misconfigured.config, config: { ...misconfigured.config, promptEnabled: false },
    });
    assert.equal(disabledWithBrokenRenderer.status, 200);
    assert.equal((await disabledWithBrokenRenderer.json()).problem, 'server_url');
    assert.equal(section.text(), '');

    const previous = await (await fetch(url, { headers: authorized })).json();
    // Another writer wins after the HTTP snapshot check but before the editor applies our draft.
    const concurrent = { ...settings, serverUrl, toolbarMode: 'text' };
    beforeEdit = () => {
      beforeEdit = undefined;
      settings = concurrent;
      Object.assign(config, Config(settings));
    };
    const raced = await post({
      action: 'save', previous: previous.config, config: { ...previous.config, promptEnabled: true },
    });
    assert.equal(raced.status, 409);
    assert.deepEqual(await raced.json(), { error: 'conflict' });
    assert.deepEqual(settings, concurrent);
    assert.equal(section.text(), '');
  } finally {
    server.close();
    server.closeAllConnections();
    await once(server, 'close');
    dispose();
  }
  assert.equal(route, null);
});
