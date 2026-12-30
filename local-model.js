import { existsSync, openSync, closeSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const directory = fileURLToPath(new URL('./.local-ai/', import.meta.url));

export function startLocalModel() {
  if (process.env.LOCAL_MODEL_URL) return { url: process.env.LOCAL_MODEL_URL.replace(/\/$/, ''), stop() {} };
  const executable = join(directory, 'runtime', 'llama-server.exe');
  const model = join(directory, 'qwen3-4b.gguf');
  if (!existsSync(executable) || !existsSync(model)) return { url: null, stop() {} };
  const log = openSync(join(directory, 'llama.log'), 'a');
  const child = spawn(executable, [
    '--model', model, '--alias', 'local-qwen', '--host', '127.0.0.1', '--port', '8089',
    '--threads', '4', '--ctx-size', '8192', '--parallel', '1', '--n-gpu-layers', '0'
  ], { windowsHide: true, stdio: ['ignore', log, log] });
  closeSync(log);
  child.on('error', () => console.error('Local model start nahi ho paya. .local-ai/llama.log dekho.'));
  child.on('exit', code => { if (code) console.error('Local model exit hua. .local-ai/llama.log dekho.'); });
  const stop = () => { if (!child.killed) child.kill(); };
  process.once('exit', stop);
  return { url: 'http://127.0.0.1:8089', stop };
}

export async function waitForLocal(url, signal) {
  const deadline = Date.now() + 150000;
  while (Date.now() < deadline && !signal.aborted) {
    try {
      const response = await fetch(url + '/health', { signal: AbortSignal.any([signal, AbortSignal.timeout(2500)]) });
      if (response.ok) return true;
    } catch { /* The model may still be loading. */ }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  return false;
}
