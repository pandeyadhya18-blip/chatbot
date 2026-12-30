import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { HINGLISH_PROMPT } from './public/hinglish.js';
import { startLocalModel, waitForLocal } from './local-model.js';
export { HINGLISH_PROMPT };

try { process.loadEnvFile(); } catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/hinglish.js', ['hinglish.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']]
]);

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

export function createServer({ env = process.env, fetchImpl = fetch, localUrl = env.LOCAL_MODEL_URL || null } = {}) {
  return http.createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (req.method === 'GET' && path === '/healthz') return json(res, 200, { ok: true });
    if (req.method === 'GET' && assets.has(path)) {
      const [file, type] = assets.get(path);
      try {
        const body = await readFile(new URL(`./public/${file}`, import.meta.url));
        res.writeHead(200, { 'Content-Type': type });
        return res.end(body);
      } catch { return json(res, 500, { error: 'Page open nahi ho paya.' }); }
    }
    if (path !== '/api/chat' || req.method !== 'POST') {
      return json(res, 404, { error: 'Page nahi mila.' });
    }
    let messages, stream;
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 256000) return json(res, 413, { error: 'Message bahut lamba hai.' });
        chunks.push(chunk);
      }
      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      messages = payload.messages;
      stream = payload.stream === true;
      if (!Array.isArray(messages) || !messages.length || messages.length > 30 ||
          messages.some(m => !m || !['user', 'assistant'].includes(m.role) ||
            typeof m.content !== 'string' || !m.content.trim() || m.content.length > 8000) ||
          messages.at(-1).role !== 'user') throw new Error('invalid');
    } catch { return json(res, 400, { error: 'Message dobara check karke bhejo.' }); }
    const models = [env.OPENROUTER_MODEL || 'z-ai/glm-5.3:free',
      env.OPENROUTER_FALLBACK_MODEL || 'google/gemma-4-31b-it:free'];
    const disconnected = new AbortController();
    res.on('close', () => { if (!res.writableEnded) disconnected.abort(); });
    try {
      const context = [{ role: 'system', content: HINGLISH_PROMPT }, ...messages.map(({ role, content }) => ({ role, content }))];
      let response;
      if (localUrl && await waitForLocal(localUrl, disconnected.signal)) {
        try {
          response = await fetchImpl(localUrl + '/v1/chat/completions', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model: 'local-qwen', max_tokens: 384, temperature: 0.4, repeat_penalty: 1.12, stream, messages: context }),
            signal: AbortSignal.any([disconnected.signal, AbortSignal.timeout(180000)])
          });
        } catch { if (disconnected.signal.aborted) return; }
        if (response && !response.ok) response = undefined;
      }
      if (!response) {
        if (!env.OPENROUTER_API_KEY?.trim()) {
          return json(res, 503, { error: localUrl ? 'Local model abhi available nahi hai. Thodi der baad try karo.' : 'Local model setup karo ya server ki .env mein OpenRouter key set karo.' });
        }
        if (models.some(model => !model.endsWith(':free'))) {
          return json(res, 503, { error: 'Dono OpenRouter models free hone chahiye.' });
        }
        response = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY.trim()}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ models: [...new Set(models)], max_tokens: 1200, stream, messages: context }),
          signal: AbortSignal.any([disconnected.signal, AbortSignal.timeout(120000)])
        });
      }
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          return json(res, 503, { error: 'Server ki OpenRouter key accept nahi hui. App owner ko key update karni hogi.' });
        }
        if (response.status === 429) {
          return json(res, 429, { error: 'Free model ki limit aa gayi hai. Thodi der baad try karo.' });
        }
        return json(res, 502, { error: 'Free model se jawab nahi mila. Thodi der baad try karo.' });
      }
      if (stream) {
        if (!response.body) throw new Error('empty stream');
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache' });
        await pipeline(Readable.fromWeb(response.body), res);
        return;
      }
      const data = await response.json();
      const reply = data.choices?.[0]?.message?.content;
      if (typeof reply !== 'string' || !reply.trim()) throw new Error('empty response');
      return json(res, 200, { reply, model: data.model });
    } catch {
      if (res.headersSent || res.destroyed) return res.destroy();
      return json(res, 502, { error: 'Jawab laane mein dikkat hui. Phir try karo.' });
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const local = startLocalModel();
  const server = createServer({ localUrl: local.url });
  server.listen(port, process.env.HOST || (process.env.RENDER ? '0.0.0.0' : '127.0.0.1'), () => console.log(`Hinglish chatbot is running at http://localhost:${port}`));
  const shutdown = () => { local.stop(); server.close(() => process.exit(0)); };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
