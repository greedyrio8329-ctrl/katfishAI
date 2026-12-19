import { NextResponse } from "next/server";
import { getFreeTextModels } from "../../../lib/openrouter.js";

export const runtime = "nodejs";

export async function GET() {
  const freeModels = await getFreeTextModels();
  return NextResponse.json({
    models: [
      { id: "openrouter/free", name: "Free Model Router · auto-pick" },
      ...freeModels,
    ],
  });
}
