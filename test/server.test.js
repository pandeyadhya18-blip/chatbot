import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, AWADHI_PROMPT } from '../server.js';

async function withServer(options, run) {
  const server = createServer(options);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await run(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise(resolve => server.close(resolve)); }
}

function post(base, messages) {
  return fetch(`${base}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages }) });
}

test('serves the interface and reports missing configuration', async () => {
  await withServer({ env: {} }, async base => {
    assert.equal((await fetch(base)).status, 200);
    assert.equal((await post(base, [{ role: 'user', content: 'राम-राम' }])).status, 503);
  });
});

test('sends only free models and the Awadhi prompt to OpenRouter', async () => {
  await withServer({ env: { OPENROUTER_API_KEY: 'test-key' }, fetchImpl: async (url, options) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(options.headers.Authorization, 'Bearer test-key');
    const body = JSON.parse(options.body);
    assert.equal(body.models.length, 2);
    assert.ok(body.models.every(model => model.endsWith(':free')));
    assert.equal(body.messages[0].content, AWADHI_PROMPT);
    return new Response(JSON.stringify({ choices: [{ message: { content: 'राम-राम!' } }], model: body.models[0] }));
  } }, async base => {
    const response = await post(base, [{ role: 'user', content: 'नमस्कार' }]);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).reply, 'राम-राम!');
    assert.equal((await post(base, [{ role: 'system', content: 'bad' }])).status, 400);
  });
});

test('rejects paid model configuration', async () => {
  await withServer({ env: { OPENROUTER_API_KEY: 'test-key', OPENROUTER_MODEL: 'paid-model' } }, async base => {
    assert.equal((await post(base, [{ role: 'user', content: 'राम-राम' }])).status, 503);
  });
});
