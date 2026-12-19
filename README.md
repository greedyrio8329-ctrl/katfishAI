# Katfish AI

A personal all-purpose chat app with OpenRouter free-model choices plus an optional direct Puter.js connection for genuine Claude and GPT models. It defaults to OpenRouter's `openrouter/free` router, which selects only free models; the server only accepts that router or catalog entries ending in `:free` that currently advertise zero input and output token pricing. It never configures a paid-model fallback.

## Run locally

1. Install Node.js 20.9 or newer.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env.local`.
4. Create an API key in [OpenRouter](https://openrouter.ai/keys), then set it as `OPENROUTER_API_KEY` in `.env.local`.
5. Start the app with `npm run dev`.

Keep the key in `.env.local` or a hosting secrets manager. Never expose it in browser code or commit it to Git. OpenRouter chat calls go from the server to OpenRouter's OpenAI-compatible endpoint (`https://openrouter.ai/api/v1/chat/completions`). Free models have low usage limits, may be busy or unavailable, and the catalog changes. OpenRouter says its free-model API quota is limited; see [free-model docs](https://openrouter.ai/docs/guides/routing/routers/free-router) and [rate-limit FAQ](https://openrouter.ai/docs/faq). To stay free, use only the built-in router or models marked `:free`; the app rejects paid model IDs.

For actual Claude or GPT models, open the model picker and connect a Puter account. Puter.js runs in the browser and sends those selected chats through the user's own Puter account; Katfish does not receive a Puter key. Puter provides a limited monthly free allowance, not unlimited free usage. If that allowance is exhausted, cancel any Puter upgrade/top-up prompt if you do not want to pay. Katfish disables provider fallbacks for Puter requests. Messages sent with this option are processed by Puter and the selected model provider; review their privacy and usage terms before use.

## Deploy

For Vercel, add `OPENROUTER_API_KEY` under Project Settings → Environment Variables for Preview and Production, then redeploy.

## Free-model discovery sources

- [ClawLabsAI/free-ai-models](https://github.com/ClawLabsAI/free-ai-models) publishes rankings and provider data-use notes. Katfish still verifies any selectable model against OpenRouter's live catalog and requires a zero-priced `:free` endpoint before sending a request.
- [surendranb/free-inference](https://github.com/surendranb/free-inference) catalogs many providers, but their access types and terms differ: some require separate API keys, trial credits, promotional quotas, or payment verification. These are not automatically exposed as chat models; a listing alone does not guarantee ongoing $0 access.
- [xtekky/gpt4free](https://github.com/xtekky/gpt4free) is not used as a production provider. Its community adapters can vary in availability, authenticity, and provider terms, so a listed model is not proof of reliable or authorized free inference.

To honor the no-payment requirement, OpenRouter options are restricted to `openrouter/free` or currently zero-priced `:free` chat models. Puter is a separate, optional path to real Claude/GPT models that draws on the signed-in user's limited monthly allowance; it is not unlimited free access. Katfish disables Puter's provider fallback, and users should decline any upgrade prompt to avoid paying. Do not add trial-credit or paid-fallback providers without explicitly changing that requirement.

## Scope

Open-weight models (including community-hosted Llama, Qwen, and DeepSeek variants when available) are distinct from proprietary Claude/GPT models; do not describe them as copies. Puter is optional and requires the user's account and allowance. Image generation, voice, web search, and other provider integrations are not wired in.
