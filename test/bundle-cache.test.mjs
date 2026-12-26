import test from 'node:test';
import assert from 'node:assert/strict';
import { Hash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('warm JS and CSS requests reuse their digest across encodings', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'staffmor-bundles-'));
  const env = { STAFFMOR_HOME: dir, STAFFMOR_UPDATE_TRIAL: '1' };
  for (const [key, value] of Object.entries(env)) {
    const prior = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (prior === undefined) delete process.env[key];
      else process.env[key] = prior;
    });
  }
  let app;
  t.after(async () => {
    try { await app?.close(); } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  const { createStaffmor } = await import('../src/http.mjs');
  app = createStaffmor({ dataDir: dir });
  const base = 'http://127.0.0.1:' + await app.listen(0);
  const html = await (await fetch(base)).text();
  const urls = html.match(/\/bundle\.(?:mjs|css)\?v=[a-f0-9]+/g);
  assert.equal(urls.length, 2);

  for (const path of urls) {
    const url = base + path;
    const plain = await fetch(url, { headers: { 'Accept-Encoding': 'identity' } });
    assert.equal(plain.status, 200);
    assert.match(plain.headers.get('cache-control'), /immutable/);
    const etag = plain.headers.get('etag');
    const bytes = Buffer.from(await plain.arrayBuffer());
    const update = Hash.prototype.update;
    let rehashes = 0;
    const spy = t.mock.method(Hash.prototype, 'update', function (data, ...args) {
      if (Buffer.isBuffer(data) && data.equals(bytes)) rehashes++;
      return update.call(this, data, ...args);
    });
    try {
      await Promise.all(['br', 'gzip', 'br', 'gzip'].map(async encoding => {
        const res = await fetch(url, { headers: { 'Accept-Encoding': encoding } });
        assert.equal(res.headers.get('content-encoding'), encoding);
        assert.equal(res.headers.get('etag'), etag);
        assert.deepEqual(Buffer.from(await res.arrayBuffer()), bytes);
      }));
      const cached = await fetch(url, { headers: { 'If-None-Match': etag } });
      assert.equal(cached.status, 304);
      assert.equal(rehashes, 0, path);
    } finally {
      spy.mock.restore();
    }
  }
});
