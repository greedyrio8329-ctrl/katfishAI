# Katfish AI

A personal, all-purpose AI chat app using the Arena API. It includes streaming replies, conversation history saved in the browser, starter prompts for common tasks, and a model picker populated from the models available to your API key.

## Run it locally

1. Install Node.js 20.9 or newer.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env.local`.
4. Create an Arena API key in the [Arena API dashboard](https://platform.arena.ai/dashboard/keys), then set it as `ARENA_API_KEY` in `.env.local`.
5. Start the app with `npm run dev` and open the local URL printed by Next.js.

Keep your key in `.env.local` or a deployment secrets manager. Never put it in browser code or commit it to Git. The app calls the Arena API through its server-side `/api/chat` route, so the key is not sent to the browser. Requests use Arena's OpenAI-compatible endpoint (`https://api.arena.ai/v1/chat/completions`) and `arena-auto` by default. API usage may incur charges according to your Arena workspace.

## Deploy

Deploy as a Next.js app and add `ARENA_API_KEY` to the hosting provider's environment variables. For Vercel, add it under Project Settings → Environment Variables, then redeploy.

## Current scope

Katfish is a multi-purpose text assistant. Model capabilities depend on the model you select and your Arena account. Image generation, voice, web search, and external integrations are not wired in yet; these can be added as separate features once their desired workflows are clear.
