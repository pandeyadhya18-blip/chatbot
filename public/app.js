const chat = document.querySelector('#chat');
const form = document.querySelector('#composer');
const input = document.querySelector('#message');
const send = document.querySelector('#send');
const stop = document.querySelector('#stop');
const reset = document.querySelector('#reset');
const suggestions = document.querySelector('#suggestions');
const greeting = chat.firstElementChild.cloneNode(true);
let history = [];
let controller = null;

if (location.hostname.endsWith('.github.io') || location.protocol === 'file:') {
  document.querySelector('#hosting-note').hidden = false;
  input.disabled = send.disabled = true;
}

function bubble(role, text) {
  const article = document.createElement('article');
  article.className = `bubble ${role}`;
  const who = document.createElement('span');
  who.className = 'who';
  who.textContent = role === 'user' ? 'Tum' : 'Hinglish Chat';
  const content = document.createElement('div');
  content.className = 'message-content';
  content.textContent = text;
  article.append(who, content);
  chat.append(article);
  scrollChat();
  return content;
}

function scrollChat() { chat.scrollTop = chat.scrollHeight; }

// Render a small Markdown subset with DOM nodes so model text stays text.
function renderReply(target, text) {
  target.replaceChildren();
  const parts = text.split(/```/);
  parts.forEach((part, index) => {
    if (index % 2) {
      const pre = document.createElement('pre');
      const code = document.createElement('code');
      code.textContent = part.replace(/^[\w+#-]*\n/, '').trimEnd();
      pre.append(code);
      target.append(pre);
    } else {
      const section = document.createElement('span');
      const tokens = part.split(/(\*\*[^*]+\*\*|`[^`]+?`)/g);
      for (const token of tokens) {
        if (token.startsWith('**') && token.endsWith('**')) {
          const strong = document.createElement('strong');
          strong.textContent = token.slice(2, -2);
          section.append(strong);
        } else if (token.startsWith('`') && token.endsWith('`')) {
          const code = document.createElement('code');
          code.textContent = token.slice(1, -1);
          section.append(code);
        } else section.append(document.createTextNode(token));
      }
      target.append(section);
    }
  });
}

function addCopy(target, text) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'copy';
  button.textContent = 'Copy';
  button.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(text); button.textContent = 'Copied'; }
    catch { button.textContent = 'Copy nahi hua'; }
    setTimeout(() => { button.textContent = 'Copy'; }, 1800);
  });
  target.parentElement.append(button);
}

async function readStream(response, target) {
  if (!response.body) throw new Error('Empty response');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let reply = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        const event = JSON.parse(data);
        if (event.error) throw new Error('Model error');
        const chunk = event.choices?.[0]?.delta?.content;
        if (typeof chunk === 'string') {
          reply += chunk;
          target.textContent = reply;
          scrollChat();
        }
      }
      if (done) break;
    }
  } finally { reader.releaseLock(); }
  return reply;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const content = input.value.trim();
  if (!content || controller || input.disabled) return;
  controller = new AbortController();
  send.hidden = true;
  stop.hidden = false;
  reset.disabled = true;
  suggestions.hidden = true;
  suggestions.style.display = 'none';
  input.value = '';
  bubble('user', content);
  const pending = bubble('assistant', 'Soch raha hoon…');
  const next = [...history, { role: 'user', content }].slice(-29);
  try {
    const response = await fetch('./api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: next, stream: true }), signal: controller.signal
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || 'Reply nahi mil paya. Phir try karo.');
    }
    const reply = await readStream(response, pending);
    if (!reply.trim()) throw new Error('Reply nahi mila. Phir try karo.');
    history = [...next, { role: 'assistant', content: reply.slice(0, 8000) }].slice(-28);
    renderReply(pending, reply);
    addCopy(pending, reply);
  } catch (error) {
    if (controller.signal.aborted) {
      pending.textContent = pending.textContent === 'Soch raha hoon…' ? 'Reply stop kar diya.' : pending.textContent + '\n[Reply stop kar diya.]';
    } else {
      pending.textContent = error.message === 'Failed to fetch' ? 'Connection mein dikkat hai. Phir try karo.' : error.message;
    }
  } finally {
    controller = null;
    send.hidden = false;
    stop.hidden = true;
    reset.disabled = false;
    input.focus();
    scrollChat();
  }
});

stop.addEventListener('click', () => controller?.abort());
input.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    form.requestSubmit();
  }
});
suggestions.addEventListener('click', event => {
  if (event.target.tagName === 'BUTTON' && !controller) {
    input.value = event.target.textContent;
    form.requestSubmit();
  }
});
reset.addEventListener('click', () => {
  if (controller) return;
  history = [];
  chat.replaceChildren(greeting.cloneNode(true), suggestions);
  suggestions.hidden = false;
  suggestions.style.display = '';
  input.value = '';
  input.focus();
});
