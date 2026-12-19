# Katfish AI

A personal all-purpose chat app with a picker for OpenRouter's currently available free text-model variants. It defaults to OpenRouter's `openrouter/free` router, which selects only free models; the server only accepts that router or catalog entries ending in `:free` that currently advertise zero input and output token pricing. It never configures a paid-model fallback.

## Run locally

1. Install Node.js 20.9 or newer.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env.local`.
4. Create an API key in [OpenRouter](https://openrouter.ai/keys), then set it as `OPENROUTER_API_KEY` in `.env.local`.
5. Start the app with `npm run dev`.

Keep the key in `.env.local` or a hosting secrets manager. Never expose it in browser code or commit it to Git. Chat calls go from the server to OpenRouter's OpenAI-compatible endpoint (`https://openrouter.ai/api/v1/chat/completions`). Free models have low usage limits, may be busy or unavailable, and the catalog changes. OpenRouter says its free-model API quota is limited; see [free-model docs](https://openrouter.ai/docs/guides/routing/routers/free-router) and [rate-limit FAQ](https://openrouter.ai/docs/faq). To stay free, use only the built-in router or models marked `:free`; the app rejects paid model IDs.

## Deploy

For Vercel, add `OPENROUTER_API_KEY` under Project Settings → Environment Variables for Preview and Production, then redeploy.

## Scope

The app provides free-model choices (including open-weight models such as community-hosted Llama, Qwen, and DeepSeek variants when available). These are not copies of Claude or GPT-6.3 Astra. Image generation, voice, web search, and external integrations are not wired in yet.
