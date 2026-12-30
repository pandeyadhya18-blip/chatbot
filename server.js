import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

try { process.loadEnvFile(); } catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

export const AWADHI_PROMPT = `तुम अवधी भाखा के सहायक अहा। हर जवाब सहज, स्वाभाविक अवधी मा द्या।
अयोध्या, सुलतानपुर अउर आसपास बोली जाय वाली अवधी के सहज शब्द अउर वाक्य रचना अपनावा।
देवनागरी लिपि मा लिखा। जदि सवाल रोमन लिपि मा होइ, तबहूँ अवधी मा जवाब द्या।
अंग्रेजी या मानक हिंदी के बेवजह मिलावट न करा। तकनीकी नाम अउर कोड जइसन के तइसन रख सकत अहा।
जवन बात न मालूम होइ, साफ बतावा। मददगार, सम्मानजनक अउर उमिर के माफिक जवाब द्या।`;

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']]
]);

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

export function createServer({ env = process.env, fetchImpl = fetch } = {}) {
  return http.createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (req.method === 'GET' && assets.has(path)) {
      const [file, type] = assets.get(path);
      try {
        const body = await readFile(new URL(`./public/${file}`, import.meta.url));
        res.writeHead(200, { 'Content-Type': type });
        return res.end(body);
      } catch { return json(res, 500, { error: 'पन्ना खुलि न पावा।' }); }
    }
    if (path !== '/api/chat' || req.method !== 'POST') {
      return json(res, 404, { error: 'ई ठिकाना न मिला।' });
    }
    if (!env.OPENROUTER_API_KEY?.trim()) {
      return json(res, 503, { error: 'OpenRouter की कुंजी अबहिन सेट नाहीं अहै। चलावै वाले से .env मा कुंजी भरै का कहा।' });
    }
    let messages;
    try {
      let body = '';
      for await (const chunk of req) {
        body += chunk.toString();
        if (Buffer.byteLength(body) > 64000) return json(res, 413, { error: 'बात बहुत लम्बी अहै।' });
      }
      messages = JSON.parse(body).messages;
      if (!Array.isArray(messages) || !messages.length || messages.length > 30 ||
          messages.some(m => !m || !['user', 'assistant'].includes(m.role) ||
            typeof m.content !== 'string' || !m.content.trim() || m.content.length > 8000) ||
          messages.at(-1).role !== 'user') throw new Error('invalid');
    } catch { return json(res, 400, { error: 'अपनी बात ठीक से लिखिके फेर भेजा।' }); }
    const models = [env.OPENROUTER_MODEL || 'z-ai/glm-5.3:free',
      env.OPENROUTER_FALLBACK_MODEL || 'google/gemma-4-31b-it:free'];
    if (models.some(model => !model.endsWith(':free'))) {
      return json(res, 503, { error: 'दूनौ मॉडल मुफ्त वाले चुना।' });
    }
    try {
      const response = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY.trim()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ models: [...new Set(models)], max_tokens: 800,
          messages: [{ role: 'system', content: AWADHI_PROMPT }, ...messages.map(({ role, content }) => ({ role, content }))] }),
        signal: AbortSignal.timeout(60000)
      });
      if (!response.ok) return json(res, 502, { error: 'मुफ्त मॉडल से जवाब न मिला। थोड़ी देर बाद फेर जतन करा।' });
      const data = await response.json();
      const reply = data.choices?.[0]?.message?.content;
      if (typeof reply !== 'string' || !reply.trim()) throw new Error('empty response');
      return json(res, 200, { reply, model: data.model });
    } catch { return json(res, 502, { error: 'जवाब लावै मा दिक्कत भई। फेर जतन करा।' }); }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  createServer().listen(port, '0.0.0.0', () => console.log(`अवधी चैटबॉट http://localhost:${port} पर चलत अहै।`));
}
