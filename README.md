# Katfish AI

A personal all-purpose chat app using the open-weight `openai/gpt-oss-20b` model hosted by Groq. It includes streaming replies, conversation history saved in the browser, and starter prompts for learning, writing, coding, and brainstorming. The app deliberately pins to this single model rather than offering paid-model choices.

## Run it locally

1. Install Node.js 20.9 or newer.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env.local`.
4. Create a Groq API key at [Groq Console](https://console.groq.com/keys), then set it as `GROQ_API_KEY` in `.env.local`.
5. Start the app with `npm run dev` and open the local URL printed by Next.js.

Keep the key in `.env.local` or a hosting secrets manager. Never put it in browser code or commit it to Git. The app calls Groq's OpenAI-compatible endpoint server-side (`https://api.groq.com/openai/v1/chat/completions`). Groq has free-tier quotas and rate limits; check the account's current limits before relying on it. Stay on the Free plan to avoid enabling paid usage. See [Groq model docs](https://console.groq.com/docs/models) and [rate limits](https://console.groq.com/docs/rate-limits).

## Deploy

Deploy as a Next.js app and add `GROQ_API_KEY` to the hosting provider's environment variables. For Vercel, add it under Project Settings → Environment Variables, then redeploy.

## Scope

This is a multi-purpose text assistant. `openai/gpt-oss-20b` is an open-weight model, not GPT-6.3 Astra; model performance and free API availability are different. Image generation, voice, web search, and external integrations are not wired in yet.
