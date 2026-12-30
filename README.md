# Hinglish Chat

A chat app that replies in natural Roman Hinglish by default. On Windows it can run Qwen locally without an API key. OpenRouter's free models are an optional fallback.

## Run a local model on Windows

Install Node.js 22 or newer. From the repository folder, run

```powershell
.\scripts\start-local.ps1
```

The setup downloads the Windows CPU build of llama.cpp and a 2.5 GB Qwen3 4B model into `.local-ai`. The first reply may take longer while the model loads. Keep the terminal open and visit [localhost:3000](http://localhost:3000). No OpenRouter key is needed for local inference.

If the model is already installed, `node server.js` starts it directly. You can also set `LOCAL_MODEL_URL` to an already-running llama.cpp server URL.

## Run locally

For OpenRouter-only mode, install Node.js 22 or newer. No package installation is required.

1. Copy `.env.example` to `.env` if you do not already have a local environment file.
2. Set `OPENROUTER_API_KEY` in the local `.env` file.
3. Run `node server.js` and open [localhost:3000](http://localhost:3000).

The server reads the key from its environment or local `.env`. The browser never asks for a key. When a local model is available, it is tried first.

## Host the live chatbot

GitHub Pages serves static files and cannot run the Node.js server. For live replies, deploy the web service using [Render's Blueprint](https://render.com/deploy?repo=https://github.com/pandeyadhya18-blip/chatbot), or run `node server.js` on another Node.js host.

For Render, connect the repository, choose the free service if available, and provide `OPENROUTER_API_KEY` when prompted. Open the resulting `onrender.com` URL. The host needs its own environment variable because a local `.env` file is not included in the repository.

Free hosting may sleep while idle. OpenRouter free models also have availability and rate limits.

## Models

The default primary model is `z-ai/glm-5.3:free` and the fallback is `google/gemma-4-31b-it:free`. Change `OPENROUTER_MODEL` and `OPENROUTER_FALLBACK_MODEL` in the server environment if availability changes. Both IDs must end in `:free`. See [OpenRouter's fallback documentation](https://openrouter.ai/docs/guides/routing/model-fallbacks).

## Features

- Streaming replies, stop generation, and copy response
- Roman Hinglish by default, with explicit language requests supported
- Conversation context during the current page session
- Responsive layout, keyboard controls, and code formatting

## Tests

Run `node --test`. Tests use mock model responses and do not require an API key.
