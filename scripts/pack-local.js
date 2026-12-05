import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const dist = join(root, 'dist');
const { name, version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const canonical = `dsh-plantuml-${version}.tgz`;
const expected = `${name.replace(/^@/, '').replace('/', '-')}-${version}.tgz`;
if (!/^[a-z0-9][a-z0-9._+-]*\.tgz$/i.test(expected) || realpathSync(dist) !== dist) {
  throw new Error('Unexpected local package destination');
}

const packed = execFileSync(process.execPath, [process.env.npm_execpath, 'pack', '--pack-destination', dist], {
  cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
}).trim();
if (packed !== expected) throw new Error(`Unexpected npm pack result: ${packed}`);
if (packed !== canonical) renameSync(join(dist, packed), join(dist, canonical));
console.log(join(dist, canonical));
