// Rebuild only the runtime. The resource pack stays unchanged.
import { readFileSync, writeFileSync } from 'node:fs';
import { Script } from 'node:vm';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8').replace(/\r\n?/g, '\n');
const files = read('src/runtime-files.txt').trim().split('\n');
if (new Set(files).size !== files.length || !files.every(name => /^[a-zA-Z0-9_-]+\.js$/.test(name))) {
  throw Error('Check src/runtime-files.txt for duplicate or invalid module names.');
}
const code = files.map(name => read('src/' + name)).join('\n');
const bundle = "window.startStarterPreview = function(ROUTE_DATA) {\n'use strict';\n" + code + '\n};\n';
new Script(bundle, {filename: 'runtime.js'});
const target = 'client/runtime.js';
if (process.argv.includes('--check')) {
  if (read(target) !== bundle) throw Error('Runtime is out of date. Run node tools/build.mjs');
  console.log('Source and runtime match (' + files.length + ' modules).');
} else {
  writeFileSync(new URL(target, root), bundle, 'utf8');
  console.log('Built ' + target + ' from ' + files.length + ' modules.');
}
