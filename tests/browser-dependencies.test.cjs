const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const read = file => readFileSync(join(__dirname, '..', file), 'utf8');
const page = read('index.html');
const serviceWorker = read('sw.js');
const lock = JSON.parse(read('package-lock.json')).packages[''].dependencies;
const manifest = JSON.parse(read('package.json')).dependencies;
assert.deepEqual(lock, manifest);
assert.match(page, /<meta name="robots" content="noindex, nofollow, nosnippet"/);

const scripts = [...page.matchAll(/<script defer src="(https:\/\/[^"]+)"([^>]*)>/g)];
assert.equal(scripts.length, Object.keys(lock).length);
const names = new Set();
for (const [, url, attrs] of scripts) {
  assert.match(attrs, /integrity="sha384-[A-Za-z0-9+/]{64}"/, url);
  assert.match(attrs, /crossorigin="anonymous"/, url);
  assert.ok(serviceWorker.includes("'" + url + "'"), url);

  if (url.startsWith('https://cdn.sheetjs.com/')) {
    const version = url.match(/\/xlsx-([^/]+)\//)?.[1];
    assert.equal(lock.xlsx, `https://cdn.sheetjs.com/xlsx-${version}/xlsx-${version}.tgz`);
    names.add('xlsx');
  } else {
    const match = new URL(url).pathname.match(/^(?:\/npm)?\/((?:@[^/]+\/)?[^/@]+)@([^/]+)(?:\/|$)/);
    assert.ok(match, url);
    const [, name, version] = match;
    assert.equal(lock[name], version, url);
    names.add(name);
  }
}
assert.deepEqual([...names].sort(), Object.keys(lock).sort());
