// Read-only, one file at a time. Requires only built-in Node modules.
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = name => readFileSync(join(root, name), 'utf8');
const meta = JSON.parse(read('resources.json'));
const digest = async path => {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
};

assert(read('starter_route.html').includes('data-bundle="' + meta.bundle + '"'), 'Entry and resource versions differ.');
if (process.argv[2]) {
  const path = resolve(process.argv[2]);
  assert.equal(statSync(path).size, meta.archiveSize, 'Unexpected archive length.');
  assert.equal(await digest(path), meta.archiveSHA256, 'Archive checksum mismatch.');
  console.log('Verified archive ' + meta.archive);
} else {
  const index = read('asset-index.sha256');
  assert.equal(createHash('sha256').update(index).digest('hex'), meta.indexSHA256, 'Resource index mismatch.');
  const entries = index.trimEnd().split('\n');
  assert.equal(entries.length, meta.fileCount);
  let total = 0;
  for (const row of entries) {
    const match = /^([a-f0-9]{64})  ((?:player_assets|starter_research|starter_web)\/.+)$/.exec(row);
    assert(match && !match[2].includes('\\') && !match[2].split('/').includes('..'), 'Invalid resource path.');
    const [, expected, name] = match;
    const path = join(root, name);
    total += statSync(path).size;
    assert.equal(await digest(path), expected, 'Checksum mismatch for ' + name);
  }
  assert.equal(total, meta.payloadBytes);
  console.log('Verified ' + entries.length + ' resources (' + total + ' bytes).');
}
