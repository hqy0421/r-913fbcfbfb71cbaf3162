import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createWorkshopServer } from '../server.mjs';

test('serves the workbench and its production modules', async (t) => {
  const server = createWorkshopServer();
  t.after(() => new Promise((resolve) => server.close(resolve)));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const page = await fetch(origin);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(await page.text(), /\/src\/editor\/app\.mjs/);
  const script = await fetch(`${origin}/src/editor/app.mjs`);
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type'), /javascript/);
  assert.match(await script.text(), /makeReport/);
  const unavailable = await fetch(`${origin}/src/editor/%2e%2e/server.mjs`);
  assert.equal(unavailable.status, 404);
});
