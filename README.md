# Katfish AI

A personal all-purpose chat app that offers free OpenRouter models and, when configured, a short allowlist of Groq free-tier models. It defaults to OpenRouter's `openrouter/free` router, which selects only free models; the server only accepts that router or catalog entries ending in `:free` that currently advertise zero input and output token pricing. Groq model choices are restricted to GPT-OSS 20B, GPT-OSS 120B, and Qwen 3.8 27B, and shown only when present in the live account catalog. Neither provider gets a paid-model fallback.

## Run locally

1. Install Node.js 20.9 or newer.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env.local`.
4. Create an API key in [OpenRouter](https://openrouter.ai/keys), then set it as `OPENROUTER_API_KEY` in `.env.local`.
5. Optional: create a key for a Groq free-tier account and set `GROQ_API_KEY` in `.env.local` to enable the supported Groq free-tier models.
6. Optional: create a Tavily API key and set `TAVILY_API_KEY` in `.env.local` to enable Search in the composer. Review Tavily's current plan, quota, and billing terms before using it; search has a separate provider quota and may not be free.
7. Start the app with `npm run dev`.

Keep keys in `.env.local` or a hosting secrets manager. Never expose them in browser code or commit them to Git. OpenRouter chat calls go from the server to OpenRouter's OpenAI-compatible endpoint (`https://openrouter.ai/api/v1/chat/completions`). Free models have low usage limits, may be busy or unavailable, and the catalog changes. OpenRouter says its free-model API quota is limited; see [free-model docs](https://openrouter.ai/docs/guides/routing/routers/free-router) and [rate-limit FAQ](https://openrouter.ai/docs/faq). To stay free, use only the built-in router or models marked `:free`; the app rejects paid model IDs.

Groq is optional and requires `GROQ_API_KEY` in the server environment. Katfish exposes only the allowlisted GPT-OSS 20B, GPT-OSS 120B, and Qwen 3.8 27B IDs when the key's live model catalog includes them. Use a key associated with Groq's free tier; its usage limits apply, and exhausted limits can make requests fail. Katfish does not retry through another provider or switch to paid models. The app cannot inspect your Groq billing plan, so don't configure a paid-tier key if avoiding charges.

Cloud features use Supabase Auth email magic links and optional Google OAuth. Google OAuth requires a Google Web OAuth client configured in Supabase Auth: use `https://esoxulsqgtfuxjrtyqvw.supabase.co/auth/v1/callback` as Google's authorized redirect URI, then enable Google and enter its client ID and secret in Supabase Dashboard → Authentication → Sign In / Providers. Keep the OAuth client secret in Supabase, never in browser code or Vercel. Signed-in users' chat history is saved to a private `katfish_chats` table with row-level security and syncs across devices; deleting a chat removes its account copy. Existing browser-only chats can be imported into an account after sign-in. Signed-in users also have an editable/deletable memory note capped at 4,000 characters, retrieved server-side only for that user before chat requests and included as model context. Chat history is for browsing saved conversations; it is not automatically loaded as context in new chats. Custom instructions are saved locally in the browser (not synced to accounts yet) and included with each chat request. Avoid putting secrets or highly sensitive information in chats, memory, or custom instructions. The Supabase publishable key is intentionally public; never expose a Supabase secret/service-role key in the browser.

## Deploy

For Vercel, add `OPENROUTER_API_KEY` under Project Settings → Environment Variables for Preview and Production. Cloud memory also needs `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; use only the publishable key, never a service-role secret. To enable Groq, separately add `GROQ_API_KEY` for a Groq free-tier account and redeploy; don't add a key tied to a paid tier if avoiding charges. To enable web search, add `TAVILY_API_KEY` as a server-only environment variable and redeploy. Search uses a separate provider quota and may incur cost under Tavily's current plan; review its terms before enabling it.

## Free-model discovery sources

- [ClawLabsAI/free-ai-models](https://github.com/ClawLabsAI/free-ai-models) publishes rankings and provider data-use notes. Katfish still verifies any selectable model against OpenRouter's live catalog and requires a zero-priced `:free` endpoint before sending a request.
- [surendranb/free-inference](https://github.com/surendranb/free-inference) catalogs many providers, but their access types and terms differ: some require separate API keys, trial credits, promotional quotas, or payment verification. These are not automatically exposed as chat models; a listing alone does not guarantee ongoing $0 access.
- [xtekky/gpt4free](https://github.com/xtekky/gpt4free) is not used as a production provider. Its community adapters can vary in availability, authenticity, and provider terms, so a listed model is not proof of reliable or authorized free inference.

To honor the no-payment requirement, OpenRouter options are restricted to `openrouter/free` or currently zero-priced `:free` chat models. Groq is limited to three explicitly allowlisted models on a free-tier account. Free endpoints can still have usage limits, be busy, or become unavailable; Katfish does not switch to paid models when that happens. Do not add trial-credit or paid-fallback providers without explicitly changing that requirement.

## Scope

Open-weight community models (including Llama, Qwen, and DeepSeek variants when available) are not Claude or GPT, and must not be described as copies. Image generation and PDF/document uploads are not implemented. Voice input uses browser speech recognition where supported and requires microphone permission; audio may be processed by the browser's speech provider. Read-aloud uses the browser's built-in speech synthesis. Katfish does not save audio. Image question support accepts up to three JPEG, PNG, WebP, or GIF images (2 MB total) and only uses OpenRouter models that the live catalog marks both free and image-capable; the Free Model Router picks an eligible vision model for image requests. Image bytes are sent to the model for that request but are not saved in chat history (only file names/types are retained). Optional web search is available when `TAVILY_API_KEY` is configured; Katfish sends the latest user query to Tavily, passes up to five result excerpts to the selected model, and displays the linked sources below the response. Search results are untrusted input, and search-provider quota or charges are separate from free model inference.
