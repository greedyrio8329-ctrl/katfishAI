import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  const apiKey = process.env.ARENA_API_KEY;
  if (!apiKey) return NextResponse.json({ models: [] });

  try {
    const response = await fetch("https://api.arena.ai/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
    });
    if (!response.ok) return NextResponse.json({ models: [] });
    const data = await response.json();
    const models = Array.isArray(data.data)
      ? data.data.map((model) => ({ id: model.id, name: model.name || model.id })).filter((model) => model.id)
      : [];
    return NextResponse.json({ models });
  } catch {
    return NextResponse.json({ models: [] });
  }
}
