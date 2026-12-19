import { NextResponse } from "next/server";

export const runtime = "nodejs";

const SYSTEM_PROMPT = `You are Katfish, a helpful all-purpose AI assistant. Be clear, warm, practical, and honest. Adapt to the user's task: explain concepts, help write and brainstorm, assist with coding, and reason through everyday questions. Ask a brief clarifying question when needed. Do not claim to have taken actions you have not taken.`;

export async function POST(request) {
  const apiKey = process.env.ARENA_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Add ARENA_API_KEY to your local .env.local file, then restart the app." },
      { status: 503 },
    );
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const { messages, model = "arena-auto" } = payload ?? {};
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 60) {
    return NextResponse.json({ error: "Send between 1 and 60 messages." }, { status: 400 });
  }
  if (typeof model !== "string" || model.length > 200) {
    return NextResponse.json({ error: "Invalid model selection." }, { status: 400 });
  }

  const safeMessages = [];
  for (const message of messages) {
    if (!message || !["user", "assistant"].includes(message.role) || typeof message.content !== "string") {
      return NextResponse.json({ error: "Messages must have a user or assistant role and text content." }, { status: 400 });
    }
    if (message.content.length > 20000) {
      return NextResponse.json({ error: "A message is too long (20,000 characters maximum)." }, { status: 413 });
    }
    safeMessages.push({ role: message.role, content: message.content });
  }

  try {
    const upstream = await fetch("https://api.arena.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...safeMessages],
        stream: true,
      }),
      cache: "no-store",
    });

    if (!upstream.ok) {
      const detail = await upstream.text();
      let message = `Arena API returned an error (${upstream.status}).`;
      try {
        message = JSON.parse(detail)?.error?.message || message;
      } catch {}
      return NextResponse.json({ error: message }, { status: upstream.status });
    }

    return new Response(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch {
    return NextResponse.json({ error: "Could not connect to the Arena API. Check your connection and try again." }, { status: 502 });
  }
}
