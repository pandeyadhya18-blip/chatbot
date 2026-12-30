import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createServer, HINGLISH_PROMPT } from '../server.js';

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

test('sends only free models and the Hinglish prompt to OpenRouter', async () => {
  await withServer({ env: { OPENROUTER_API_KEY: 'test-key' }, fetchImpl: async (url, options) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(options.headers.Authorization, 'Bearer test-key');
    const body = JSON.parse(options.body);
    assert.equal(body.models.length, 2);
    assert.ok(body.models.every(model => model.endsWith(':free')));
    assert.equal(body.messages[0].content, HINGLISH_PROMPT);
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

test('streams model events to the browser', async () => {
  await withServer({ env: { OPENROUTER_API_KEY: 'test-key' }, fetchImpl: async (_url, options) => {
    assert.equal(JSON.parse(options.body).stream, true);
    return new Response('data: {"choices":[{"delta":{"content":"Haan!"}}]}\n\ndata: [DONE]\n\n');
  } }, async base => {
    const response = await fetch(base + '/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stream: true, messages: [{ role: 'user', content: 'Hello' }] })
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/event-stream/);
    assert.match(await response.text(), /Haan!/);
  });
});

test('reports rejected server credentials without returning upstream details', async () => {
  await withServer({ env: { OPENROUTER_API_KEY: 'test-key' }, fetchImpl: async () => new Response('', { status: 401 }) }, async base => {
    const response = await post(base, [{ role: 'user', content: 'Hello' }]);
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /key accept nahi hui/);
  });
});

test('uses a local model without an OpenRouter key', async () => {
  const health = http.createServer((_req, res) => res.end('ok'));
  await new Promise(resolve => health.listen(0, '127.0.0.1', resolve));
  const localUrl = 'http://127.0.0.1:' + health.address().port;
  try {
    await withServer({ env: {}, localUrl, fetchImpl: async (url, options) => {
      assert.equal(url, localUrl + '/v1/chat/completions');
      assert.equal(JSON.parse(options.body).model, 'local-qwen');
      return new Response(JSON.stringify({ choices: [{ message: { content: 'Haan!' } }] }));
    } }, async base => {
      const response = await post(base, [{ role: 'user', content: 'Hello' }]);
      assert.equal(response.status, 200);
      assert.equal((await response.json()).reply, 'Haan!');
    });
  } finally { await new Promise(resolve => health.close(resolve)); }
});
