import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { parse } from 'yaml';

const name = '@tanhonn/dsh-plantuml';
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const archive = fileURLToPath(new URL(`../dist/dsh-plantuml-${version}.tgz`, import.meta.url));
const installDir = realpathSync(mkdtempSync(join(tmpdir(), 'dsh-plantuml-package-')));
try {
  // Resolve from the temporary install, never from the source checkout.
  execFileSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--no-package-lock', archive], {
    cwd: installDir, stdio: 'inherit',
  });
  const requireInstalled = createRequire(join(installDir, 'package.json'));
  const packageDir = join(installDir, 'node_modules', name);
  function resolveInstalled(specifier, relativePath) {
    const resolved = requireInstalled.resolve(specifier);
    assert.equal(resolved, join(packageDir, relativePath), specifier);
    return resolved;
  }
  const manifest = JSON.parse(readFileSync(resolveInstalled(`${name}/package.json`, 'package.json'), 'utf8'));
  assert.equal(manifest.name, name);
  assert.equal(manifest.version, version);
  assert.equal(manifest.dsh?.bundle?.patch, './config/cordis.patch.yml');
  assert.equal(manifest.dsh?.client?.platform, 'web');
  const patch = parse(readFileSync(join(packageDir, manifest.dsh.bundle.patch), 'utf8'));
  const rows = patch.flatMap(operation => operation.insert ?? []).filter(row => row.id === 'ui-plantuml');
  assert.equal(rows.length, 1, 'Cordis patch must install exactly one PlantUML row');
  assert.equal(rows[0].name, name, 'Cordis patch must load the installed package');

  const host = await import(pathToFileURL(resolveInstalled(name, 'src/host/index.js')));
  assert.equal(typeof host.apply, 'function');
  assert.ok(host.Config, 'Host must export its configuration schema');
  const clientPath = resolveInstalled(`${name}/client`, 'dist/client.js');
  let client;
  runInNewContext(readFileSync(clientPath, 'utf8'), {
    window: { __ModuleLoader__: { load(entry) { client = entry; } } },
    document: { createElement: () => ({}) },
  }, { filename: clientPath, timeout: 5000 });
  assert.equal(client?.id, name, 'Client must register under the installed package name');
  assert.equal(typeof client.factory(() => ({})).apply, 'function');

  assert.match(readFileSync(resolveInstalled(`${name}/icon`, 'assets/icon.svg'), 'utf8'), /<svg\b/);
  for (const locale of ['en', 'zh']) {
    const messages = requireInstalled(`${name}/locale/${locale}.json`);
    assert.ok(messages.meta?.title && messages.meta?.description, `Missing metadata for ${locale}`);
  }
  const screenshots = JSON.parse(readFileSync(new URL('../screenshots.json', import.meta.url), 'utf8'));
  for (const file of ['LICENSE', 'README.md', 'README.en.md', ...screenshots]) {
    assert.ok(statSync(join(packageDir, file)).size > 0, `${file} must ship in the package`);
  }
  console.log(`Verified ${name}@${version}: isolated install, Host and Client entries, Cordis patch, and resources`);
} finally {
  rmSync(installDir, { recursive: true, force: true });
}
