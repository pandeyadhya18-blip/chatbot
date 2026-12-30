import { AWADHI_PROMPT } from './awadhi.js';

const chat = document.querySelector('#chat');
const form = document.querySelector('#composer');
const input = document.querySelector('#message');
const send = document.querySelector('#send');
const reset = document.querySelector('#reset');
const suggestions = document.querySelector('#suggestions');
const browserKey = document.querySelector('#browser-key');
const greeting = chat.firstElementChild.cloneNode(true);
let history = [];
let busy = false;

function bubble(role, text) {
  const article = document.createElement('article');
  article.className = `bubble ${role}`;
  const who = document.createElement('span');
  who.className = 'who';
  who.textContent = role === 'user' ? 'तुम' : 'अवधी साथी';
  const p = document.createElement('p');
  p.textContent = text;
  article.append(who, p);
  chat.append(article);
  chat.scrollTop = chat.scrollHeight;
  return article;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const content = input.value.trim();
  if (!content || busy) return;
  if (browserKey && !browserKey.value.trim()) {
    browserKey.focus();
    return;
  }
  busy = true;
  send.disabled = reset.disabled = true;
  suggestions.hidden = true;
  suggestions.style.display = 'none';
  input.value = '';
  bubble('user', content);
  const pending = bubble('assistant', 'जवाब आवत अहै…');
  const next = [...history, { role: 'user', content }].slice(-29);
  try {
    const response = browserKey
      ? await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${browserKey.value.trim()}` },
          body: JSON.stringify({ models: ['z-ai/glm-5.3:free', 'google/gemma-4-31b-it:free'], max_tokens: 800,
            messages: [{ role: 'system', content: AWADHI_PROMPT }, ...next] }), signal: AbortSignal.timeout(60000)
        })
      : await fetch('./api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: next }) });
    const data = await response.json();
    if (!response.ok) throw new Error('जवाब न मिला। कुंजी अउर मॉडल के उपलब्धता जाँचा।');
    const reply = browserKey ? data.choices?.[0]?.message?.content : data.reply;
    if (typeof reply !== 'string' || !reply.trim()) throw new Error('जवाब न मिला। फेर जतन करा।');
    history = [...next, { role: 'assistant', content: reply }].slice(-28);
    pending.querySelector('p').textContent = reply;
  } catch (error) {
    pending.querySelector('p').textContent = 'जवाब लावै मा दिक्कत भई। जुड़ाव अउर कुंजी जाँचा, फेर जतन करा।';
  } finally {
    busy = false;
    send.disabled = reset.disabled = false;
    chat.scrollTop = chat.scrollHeight;
    input.focus();
  }
});

suggestions.addEventListener('click', event => {
  if (event.target.tagName === 'BUTTON' && !busy) {
    input.value = event.target.textContent;
    form.requestSubmit();
  }
});

reset.addEventListener('click', () => {
  if (busy) return;
  history = [];
  chat.replaceChildren(greeting.cloneNode(true), suggestions);
  suggestions.hidden = false;
  suggestions.style.display = '';
  input.value = '';
  input.focus();
});
