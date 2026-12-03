import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const assets = new URL('../dist/assets/', import.meta.url);
const files = await readdir(assets);
// Guard the entry and route chunks against accidentally bundling deferred screens again.
for (const [chunk, maxBytes] of [['index', 70000], ['Home', 5000], ['Admin', 9500]]) {
  const matches = files.filter(name => name.startsWith(chunk + '-') && name.endsWith('.js'));
  assert.equal(matches.length, 1, 'Expected one built JavaScript chunk for ' + chunk);
  const bytes = gzipSync(await readFile(new URL(matches[0], assets))).length;
  assert.ok(bytes <= maxBytes, chunk + ' is ' + bytes + ' gzip bytes, above ' + maxBytes);
  console.log(chunk + ' ' + bytes + ' gzip bytes (budget ' + maxBytes + ')');
}
